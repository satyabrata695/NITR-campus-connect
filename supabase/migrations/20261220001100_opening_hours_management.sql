-- Step 23: Complete Shop Opening Hours and Special Schedule Management
-- Forward-only migration (local-only until explicitly approved for production).
-- Reuses existing public.shop_business_hours, public.shop_hours_exceptions,
-- campus_private.weekly_span, GiST exclusion constraints, and RLS/FORCE RLS.
-- Never deletes existing schedule records during migration.

begin;

-- 1. Server-managed schedule update timestamp on public.shops.
--    Because public.shops grants only explicit columns to authenticated,
--    schedule_updated_at is SELECT-only for anon/authenticated (unforgeable).
alter table public.shops
  add column schedule_updated_at timestamptz;

-- 2. Extend public.shop_admin_events allowed event types with 'schedule_updated'.
alter table public.shop_admin_events
  drop constraint if exists shop_admin_events_event_type_check;

alter table public.shop_admin_events
  add constraint shop_admin_events_event_type_check check (
    event_type in (
      'shop_created',
      'shop_updated',
      'shop_verified',
      'shop_unverified',
      'shop_published',
      'shop_unpublished',
      'shop_archived',
      'shop_restored',
      'catalog_updated',
      'schedule_updated'
    )
  );

-- 3. Bound optional public notes/reasons cleanly without altering existing rows.
alter table public.shop_business_hours
  add constraint shop_business_hours_note_length_check
  check (note is null or length(btrim(note)) <= 160);

alter table public.shop_hours_exceptions
  add constraint shop_hours_exceptions_reason_length_check
  check (reason is null or length(btrim(reason)) <= 200);

-- 4. Narrow direct UPDATE column grants on schedule tables to exclude shop_id
--    so cross-shop row reparenting is blocked at the grant layer as well as trigger layer.
revoke update on public.shop_business_hours from authenticated;
grant update (day_of_week, is_closed, opens_at, closes_at, closes_next_day, sort_order, note)
  on public.shop_business_hours to authenticated;

revoke update on public.shop_hours_exceptions from authenticated;
grant update (exception_date, is_closed, opens_at, closes_at, closes_next_day, sort_order, reason)
  on public.shop_hours_exceptions to authenticated;

-- 5. Database-level write guard on shop_business_hours and shop_hours_exceptions:
--    - Prevents shop_id mutation on UPDATE.
--    - Blocks schedule writes against archived shops (even for active admins).
create function campus_private.guard_shop_schedule_write()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_shop_id uuid;
  v_pub_status public.publication_status;
begin
  if tg_op = 'UPDATE' and new.shop_id is distinct from old.shop_id then
    raise exception 'Cannot move schedule records across shops' using errcode = '23514';
  end if;

  v_shop_id := case when tg_op = 'DELETE' then old.shop_id else new.shop_id end;

  select s.publication_status
  into v_pub_status
  from public.shops s
  where s.id = v_shop_id;

  -- If parent shop is being cascade-deleted by service_role/owner maintenance, allow DELETE.
  if not found then
    if tg_op = 'DELETE' then
      return old;
    end if;
    raise exception 'Shop not found' using errcode = 'P0002';
  end if;

  if v_pub_status = 'archived' then
    raise exception 'Restore archived shop before modifying opening hours' using errcode = '23514';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

alter function campus_private.guard_shop_schedule_write() owner to postgres;
revoke all on function campus_private.guard_shop_schedule_write() from public, anon, authenticated, service_role;

create trigger shop_business_hours_guard_write
  before insert or update or delete on public.shop_business_hours
  for each row
  execute function campus_private.guard_shop_schedule_write();

create trigger shop_hours_exceptions_guard_write
  before insert or update or delete on public.shop_hours_exceptions
  for each row
  execute function campus_private.guard_shop_schedule_write();

-- 6. Atomic AFTER trigger on schedule tables:
--    - Stamps server-managed public.shops.schedule_updated_at on every real mutation.
--    - Records active administrator direct PostgREST mutations in public.shop_admin_events
--      when not already summarized by one of the Step 23 atomic RPCs.
create function campus_private.after_shop_schedule_mutation()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_shop_id uuid;
  v_handled text := coalesce(current_setting('campus.schedule_audit_handled', true), '');
  v_actor uuid := auth.uid();
  v_note text;
begin
  v_shop_id := case when tg_op = 'DELETE' then old.shop_id else new.shop_id end;

  if v_handled <> '1' then
    update public.shops
    set schedule_updated_at = clock_timestamp()
    where id = v_shop_id;

    if v_actor is not null and campus_private.is_admin() then
      v_note := case
        when tg_table_name = 'shop_business_hours' then
          'Modified weekly opening hours (' || lower(tg_op) || ')'
        else
          'Modified special opening-hours exception (' || lower(tg_op) || ')'
      end;

      insert into public.shop_admin_events (
        event_type,
        actor_id,
        shop_id,
        note,
        metadata
      )
      values (
        'schedule_updated',
        v_actor,
        v_shop_id,
        v_note,
        jsonb_build_object(
          'table', tg_table_name,
          'op', tg_op,
          'source', 'direct'
        )
      );
    end if;
  end if;

  return null;
end;
$$;

alter function campus_private.after_shop_schedule_mutation() owner to postgres;
revoke all on function campus_private.after_shop_schedule_mutation() from public, anon, authenticated, service_role;

create trigger shop_business_hours_after_mutation
  after insert or update or delete on public.shop_business_hours
  for each row
  execute function campus_private.after_shop_schedule_mutation();

create trigger shop_hours_exceptions_after_mutation
  after insert or update or delete on public.shop_hours_exceptions
  for each row
  execute function campus_private.after_shop_schedule_mutation();

-- 7. Atomic weekly schedule replacement RPC with row locking, optimistic concurrency,
--    GiST overlap enforcement (including midnight & Saturday->Sunday wraparound),
--    server-managed schedule_updated_at, and atomic administrator audit logging.
create function public.replace_shop_weekly_hours(
  target_shop uuid,
  entries jsonb,
  expected_schedule_updated_at timestamptz default null,
  check_concurrency boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_shop record;
  v_count integer;
  v_elem jsonb;
  v_dow integer;
  v_is_closed boolean;
  v_opens time without time zone;
  v_closes time without time zone;
  v_next_day boolean;
  v_sort integer;
  v_note text;
  v_inserted integer := 0;
  v_now timestamptz;
begin
  if not campus_private.manage_shop(target_shop) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  select s.id, s.name, s.publication_status, s.schedule_updated_at
  into v_shop
  from public.shops s
  where s.id = target_shop
  for update;

  if not found then
    raise exception 'Shop not found' using errcode = 'P0002';
  end if;

  if v_shop.publication_status = 'archived' then
    raise exception 'Restore archived shop before modifying opening hours' using errcode = '23514';
  end if;

  if check_concurrency then
    if (v_shop.schedule_updated_at is null) <> (expected_schedule_updated_at is null)
       or (
         v_shop.schedule_updated_at is not null
         and date_trunc('milliseconds', v_shop.schedule_updated_at)
             <> date_trunc('milliseconds', expected_schedule_updated_at)
       ) then
      raise exception 'Schedule conflict: another session updated opening hours for "%". Refresh and try again.',
        v_shop.name
        using errcode = '40001';
    end if;
  end if;

  if entries is null or jsonb_typeof(entries) <> 'array' then
    raise exception 'Weekly schedule payload must be a JSON array' using errcode = '22023';
  end if;

  v_count := jsonb_array_length(entries);
  if v_count > 56 then
    raise exception 'Weekly schedule supports at most 56 entries across all seven days' using errcode = '22023';
  end if;

  perform set_config('campus.schedule_audit_handled', '1', true);

  delete from public.shop_business_hours
  where shop_id = target_shop;

  for v_elem in select value from jsonb_array_elements(entries)
  loop
    v_dow := (v_elem->>'day_of_week')::integer;
    if v_dow is null or v_dow < 0 or v_dow > 6 then
      raise exception 'Day of week must be between 0 (Sunday) and 6 (Saturday)' using errcode = '22023';
    end if;

    v_is_closed := coalesce((v_elem->>'is_closed')::boolean, false);
    v_next_day := coalesce((v_elem->>'closes_next_day')::boolean, false);
    v_sort := coalesce((v_elem->>'sort_order')::integer, 0);
    v_note := nullif(btrim(coalesce(v_elem->>'note', '')), '');

    if v_sort < 0 then
      raise exception 'Session sort order must be non-negative' using errcode = '22023';
    end if;

    if v_note is not null and length(v_note) > 160 then
      raise exception 'Session note must be 160 characters or fewer' using errcode = '22023';
    end if;

    if v_is_closed then
      v_opens := null;
      v_closes := null;
      v_next_day := false;
    else
      v_opens := nullif(btrim(coalesce(v_elem->>'opens_at', '')), '')::time without time zone;
      v_closes := nullif(btrim(coalesce(v_elem->>'closes_at', '')), '')::time without time zone;
      if v_opens is null or v_closes is null then
        raise exception 'Opening and closing times are required for open sessions' using errcode = '23514';
      end if;
    end if;

    insert into public.shop_business_hours (
      shop_id,
      day_of_week,
      is_closed,
      opens_at,
      closes_at,
      closes_next_day,
      sort_order,
      note
    )
    values (
      target_shop,
      v_dow::smallint,
      v_is_closed,
      v_opens,
      v_closes,
      v_next_day,
      v_sort,
      v_note
    );

    v_inserted := v_inserted + 1;
  end loop;

  v_now := clock_timestamp();
  update public.shops
  set schedule_updated_at = v_now
  where id = target_shop;

  if auth.uid() is not null and campus_private.is_admin() then
    insert into public.shop_admin_events (
      event_type,
      actor_id,
      shop_id,
      note,
      metadata
    )
    values (
      'schedule_updated',
      auth.uid(),
      target_shop,
      'Updated weekly opening hours (' || v_inserted || ' schedule rows)',
      jsonb_build_object(
        'action', 'weekly_schedule_replaced',
        'rowCount', v_inserted
      )
    );
  end if;

  perform set_config('campus.schedule_audit_handled', '', true);

  return jsonb_build_object(
    'updatedCount', v_inserted,
    'scheduleUpdatedAt', v_now
  );
end;
$$;

alter function public.replace_shop_weekly_hours(uuid, jsonb, timestamptz, boolean) owner to postgres;
revoke all on function public.replace_shop_weekly_hours(uuid, jsonb, timestamptz, boolean) from public, anon, authenticated, service_role;
grant execute on function public.replace_shop_weekly_hours(uuid, jsonb, timestamptz, boolean) to authenticated;

-- 8. Atomic single-day or multi-day special hours / holiday exception upsert RPC.
--    Enforces conflict rules (fails with 23P01 when replace_existing=false and dates overlap,
--    and always enforces GiST overlap exclusion with adjacent overnight carryover).
create function public.upsert_shop_hours_exception_range(
  target_shop uuid,
  start_date date,
  end_date date,
  sessions jsonb default '[]'::jsonb,
  is_closed boolean default false,
  reason text default null,
  replace_existing boolean default false,
  expected_schedule_updated_at timestamptz default null,
  check_concurrency boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_shop record;
  v_span integer;
  v_clean_reason text := nullif(btrim(coalesce(reason, '')), '');
  v_day date;
  v_elem jsonb;
  v_opens time without time zone;
  v_closes time without time zone;
  v_next_day boolean;
  v_sort integer;
  v_inserted integer := 0;
  v_date_count integer := 0;
  v_now timestamptz;
begin
  if not campus_private.manage_shop(target_shop) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  select s.id, s.name, s.publication_status, s.schedule_updated_at
  into v_shop
  from public.shops s
  where s.id = target_shop
  for update;

  if not found then
    raise exception 'Shop not found' using errcode = 'P0002';
  end if;

  if v_shop.publication_status = 'archived' then
    raise exception 'Restore archived shop before modifying special schedules' using errcode = '23514';
  end if;

  if check_concurrency then
    if (v_shop.schedule_updated_at is null) <> (expected_schedule_updated_at is null)
       or (
         v_shop.schedule_updated_at is not null
         and date_trunc('milliseconds', v_shop.schedule_updated_at)
             <> date_trunc('milliseconds', expected_schedule_updated_at)
       ) then
      raise exception 'Schedule conflict: another session updated opening hours for "%". Refresh and try again.',
        v_shop.name
        using errcode = '40001';
    end if;
  end if;

  if start_date is null or end_date is null or not isfinite(start_date) or not isfinite(end_date) then
    raise exception 'Valid start and end dates are required' using errcode = '22023';
  end if;

  if end_date < start_date then
    raise exception 'End date must be on or after start date' using errcode = '23514';
  end if;

  v_span := (end_date - start_date) + 1;
  if v_span > 60 then
    raise exception 'Special schedule ranges can cover at most 60 consecutive days' using errcode = '22023';
  end if;

  if v_clean_reason is not null and length(v_clean_reason) > 200 then
    raise exception 'Explanation must be 200 characters or fewer' using errcode = '22023';
  end if;

  if not is_closed then
    if sessions is null or jsonb_typeof(sessions) <> 'array' or jsonb_array_length(sessions) < 1 then
      raise exception 'Add at least one operating session or mark the dates as closed' using errcode = '23514';
    end if;
    if jsonb_array_length(sessions) > 8 then
      raise exception 'Special schedules support at most 8 sessions per day' using errcode = '22023';
    end if;
  end if;

  if not replace_existing then
    if exists (
      select 1
      from public.shop_hours_exceptions e
      where e.shop_id = target_shop
        and e.exception_date between start_date and end_date
    ) then
      raise exception 'A special schedule already exists on one or more selected dates. Enable overwrite or choose different dates.'
        using errcode = '23P01';
    end if;
  end if;

  perform set_config('campus.schedule_audit_handled', '1', true);

  if replace_existing then
    delete from public.shop_hours_exceptions
    where shop_id = target_shop
      and exception_date between start_date and end_date;
  end if;

  for v_day in
    select gs::date
    from generate_series(start_date::timestamp, end_date::timestamp, interval '1 day') as gs
  loop
    v_date_count := v_date_count + 1;

    if is_closed then
      insert into public.shop_hours_exceptions (
        shop_id,
        exception_date,
        is_closed,
        opens_at,
        closes_at,
        closes_next_day,
        sort_order,
        reason
      )
      values (
        target_shop,
        v_day,
        true,
        null,
        null,
        false,
        0,
        v_clean_reason
      );
      v_inserted := v_inserted + 1;
    else
      v_sort := 0;
      for v_elem in select value from jsonb_array_elements(sessions)
      loop
        v_opens := nullif(btrim(coalesce(v_elem->>'opens_at', '')), '')::time without time zone;
        v_closes := nullif(btrim(coalesce(v_elem->>'closes_at', '')), '')::time without time zone;
        v_next_day := coalesce((v_elem->>'closes_next_day')::boolean, false);

        if v_opens is null or v_closes is null then
          raise exception 'Opening and closing times are required for special-hour sessions' using errcode = '23514';
        end if;

        insert into public.shop_hours_exceptions (
          shop_id,
          exception_date,
          is_closed,
          opens_at,
          closes_at,
          closes_next_day,
          sort_order,
          reason
        )
        values (
          target_shop,
          v_day,
          false,
          v_opens,
          v_closes,
          v_next_day,
          v_sort,
          v_clean_reason
        );
        v_sort := v_sort + 1;
        v_inserted := v_inserted + 1;
      end loop;
    end if;
  end loop;

  v_now := clock_timestamp();
  update public.shops
  set schedule_updated_at = v_now
  where id = target_shop;

  if auth.uid() is not null and campus_private.is_admin() then
    insert into public.shop_admin_events (
      event_type,
      actor_id,
      shop_id,
      note,
      metadata
    )
    values (
      'schedule_updated',
      auth.uid(),
      target_shop,
      left(
        'Saved special schedule (' || start_date::text ||
        case when end_date > start_date then ' to ' || end_date::text else '' end ||
        case when is_closed then ', closed' else ', special hours' end || ')',
        500
      ),
      jsonb_build_object(
        'action', 'exception_range_saved',
        'startDate', start_date,
        'endDate', end_date,
        'isClosed', is_closed,
        'rowCount', v_inserted
      )
    );
  end if;

  perform set_config('campus.schedule_audit_handled', '', true);

  return jsonb_build_object(
    'dateCount', v_date_count,
    'insertedCount', v_inserted,
    'scheduleUpdatedAt', v_now
  );
end;
$$;

alter function public.upsert_shop_hours_exception_range(uuid, date, date, jsonb, boolean, text, boolean, timestamptz, boolean) owner to postgres;
revoke all on function public.upsert_shop_hours_exception_range(uuid, date, date, jsonb, boolean, text, boolean, timestamptz, boolean) from public, anon, authenticated, service_role;
grant execute on function public.upsert_shop_hours_exception_range(uuid, date, date, jsonb, boolean, text, boolean, timestamptz, boolean) to authenticated;

-- 9. Atomic exception deletion RPC for a specific date.
create function public.delete_shop_hours_exception_date(
  target_shop uuid,
  target_date date,
  expected_schedule_updated_at timestamptz default null,
  check_concurrency boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_shop record;
  v_deleted integer := 0;
  v_now timestamptz;
begin
  if not campus_private.manage_shop(target_shop) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  select s.id, s.name, s.publication_status, s.schedule_updated_at
  into v_shop
  from public.shops s
  where s.id = target_shop
  for update;

  if not found then
    raise exception 'Shop not found' using errcode = 'P0002';
  end if;

  if v_shop.publication_status = 'archived' then
    raise exception 'Restore archived shop before modifying special schedules' using errcode = '23514';
  end if;

  if check_concurrency then
    if (v_shop.schedule_updated_at is null) <> (expected_schedule_updated_at is null)
       or (
         v_shop.schedule_updated_at is not null
         and date_trunc('milliseconds', v_shop.schedule_updated_at)
             <> date_trunc('milliseconds', expected_schedule_updated_at)
       ) then
      raise exception 'Schedule conflict: another session updated opening hours for "%". Refresh and try again.',
        v_shop.name
        using errcode = '40001';
    end if;
  end if;

  perform set_config('campus.schedule_audit_handled', '1', true);

  delete from public.shop_hours_exceptions
  where shop_id = target_shop
    and exception_date = target_date;

  get diagnostics v_deleted = row_count;

  v_now := clock_timestamp();
  update public.shops
  set schedule_updated_at = v_now
  where id = target_shop;

  if auth.uid() is not null and campus_private.is_admin() then
    insert into public.shop_admin_events (
      event_type,
      actor_id,
      shop_id,
      note,
      metadata
    )
    values (
      'schedule_updated',
      auth.uid(),
      target_shop,
      'Removed special schedule for ' || target_date::text,
      jsonb_build_object(
        'action', 'exception_date_deleted',
        'targetDate', target_date,
        'deletedCount', v_deleted
      )
    );
  end if;

  perform set_config('campus.schedule_audit_handled', '', true);

  return jsonb_build_object(
    'deletedCount', v_deleted,
    'scheduleUpdatedAt', v_now
  );
end;
$$;

alter function public.delete_shop_hours_exception_date(uuid, date, timestamptz, boolean) owner to postgres;
revoke all on function public.delete_shop_hours_exception_date(uuid, date, timestamptz, boolean) from public, anon, authenticated, service_role;
grant execute on function public.delete_shop_hours_exception_date(uuid, date, timestamptz, boolean) to authenticated;

commit;
