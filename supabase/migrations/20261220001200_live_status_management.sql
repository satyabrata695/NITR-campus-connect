-- Step 24: Complete Live Shop Status Management
-- Forward-only migration (local-only until explicitly approved for production).
-- Reuses existing public.shop_live_status and operational_status enum,
-- adds append-only private public.shop_status_history (19th public table),
-- hardens timestamp/actor/expiry/archive guards, and adds atomic RPCs.

begin;

-- 1. Bound optional public status messages on public.shop_live_status.
alter table public.shop_live_status
  add constraint shop_live_status_message_length_check
  check (status_message is null or length(btrim(status_message)) <= 160);

-- 2. Re-assert least-privileged direct column grants on public.shop_live_status
--    so clients can never forge updated_by, updated_at, created_at, or reparent shop_id.
revoke insert, update, delete on table public.shop_live_status from public, anon, authenticated;
grant insert (shop_id, status, status_message, expires_at)
  on table public.shop_live_status to authenticated;
grant update (status, status_message, expires_at)
  on table public.shop_live_status to authenticated;

-- 3. Extend public.shop_admin_events allowed event types with 'status_updated'.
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
      'schedule_updated',
      'status_updated'
    )
  );

-- 4. Create append-only private status history table (19th public table).
create table public.shop_status_history (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  previous_status public.operational_status,
  new_status public.operational_status not null,
  previous_message text,
  new_message text,
  previous_expires_at timestamptz,
  new_expires_at timestamptz,
  changed_by uuid references public.profiles(id) on delete set null,
  change_source text not null default 'direct'
    check (change_source in ('quick', 'workspace', 'admin', 'direct')),
  is_reset_to_auto boolean not null default false,
  created_at timestamptz not null default now()
);

create index shop_status_history_shop_created_idx
  on public.shop_status_history (shop_id, created_at desc);

alter table public.shop_status_history enable row level security;
alter table public.shop_status_history force row level security;

revoke all on table public.shop_status_history from public, anon, authenticated;
grant select on table public.shop_status_history to authenticated;

create policy shop_status_history_read
  on public.shop_status_history
  for select
  to authenticated
  using (campus_private.manage_shop(shop_id));

-- 5. BEFORE INSERT OR UPDATE guard trigger on public.shop_live_status:
--    - Blocks shop_id reparenting on UPDATE.
--    - Blocks mutations on archived or missing shops.
--    - Trims and bounds status_message (<= 160 chars).
--    - Clears status_message & expires_at when returning to automatic schedule ('unknown').
--    - For authenticated callers (auth.uid() is not null):
--      * Unconditionally stamps server-managed updated_at and updated_by (anti-forgery).
--      * Requires an explicit future expires_at capped at 72 hours for active overrides
--        so abandoned overrides never stay active indefinitely.
create function campus_private.guard_shop_live_status_write()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_pub_status public.publication_status;
  v_now timestamptz := clock_timestamp();
begin
  if tg_op = 'UPDATE' and new.shop_id is distinct from old.shop_id then
    raise exception 'Cannot move live status records across shops' using errcode = '23514';
  end if;

  select s.publication_status
  into v_pub_status
  from public.shops s
  where s.id = new.shop_id;

  if not found then
    raise exception 'Shop not found' using errcode = 'P0002';
  end if;

  if v_pub_status = 'archived' then
    raise exception 'Restore archived shop before modifying live status' using errcode = '23514';
  end if;

  new.status_message := nullif(btrim(coalesce(new.status_message, '')), '');
  if new.status_message is not null and length(new.status_message) > 160 then
    raise exception 'Status message must be 160 characters or fewer' using errcode = '22023';
  end if;

  if new.status = 'unknown' then
    new.status_message := null;
    new.expires_at := null;
  end if;

  if auth.uid() is not null then
    new.updated_by := auth.uid();
    new.updated_at := v_now;

    if new.status <> 'unknown' then
      if new.expires_at is null then
        raise exception 'Manual status overrides require an expiry time (up to 72 hours)'
          using errcode = '23514';
      end if;

      if new.expires_at <= v_now then
        raise exception 'Manual status override expiry must be in the future'
          using errcode = '23514';
      end if;

      if new.expires_at > v_now + interval '72 hours' + interval '1 minute' then
        raise exception 'Manual status overrides cannot exceed 72 hours'
          using errcode = '23514';
      end if;
    end if;
  end if;

  return new;
end;
$$;

alter function campus_private.guard_shop_live_status_write() owner to postgres;
revoke all on function campus_private.guard_shop_live_status_write() from public, anon, authenticated, service_role;

create trigger shop_live_status_01_guard_write
  before insert or update on public.shop_live_status
  for each row
  execute function campus_private.guard_shop_live_status_write();

-- 6. AFTER INSERT OR UPDATE trigger on public.shop_live_status:
--    - Atomically appends every real change (including direct PostgREST writes) to
--      public.shop_status_history.
--    - Atomically records active administrator status changes in public.shop_admin_events.
create function campus_private.after_shop_live_status_mutation()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_source text := coalesce(nullif(current_setting('campus.status_change_source', true), ''), 'direct');
  v_actor uuid := coalesce(auth.uid(), new.updated_by);
  v_is_reset boolean := (new.status = 'unknown');
  v_changed boolean := false;
  v_note text;
begin
  if tg_op = 'INSERT' then
    v_changed := true;
  elsif new.status is distinct from old.status
     or new.status_message is distinct from old.status_message
     or new.expires_at is distinct from old.expires_at then
    v_changed := true;
  end if;

  if not v_changed then
    return null;
  end if;

  if v_source not in ('quick', 'workspace', 'admin', 'direct') then
    v_source := 'direct';
  end if;

  insert into public.shop_status_history (
    shop_id,
    previous_status,
    new_status,
    previous_message,
    new_message,
    previous_expires_at,
    new_expires_at,
    changed_by,
    change_source,
    is_reset_to_auto
  )
  values (
    new.shop_id,
    case when tg_op = 'UPDATE' then old.status else null end,
    new.status,
    case when tg_op = 'UPDATE' then old.status_message else null end,
    new.status_message,
    case when tg_op = 'UPDATE' then old.expires_at else null end,
    new.expires_at,
    v_actor,
    v_source,
    v_is_reset
  );

  if auth.uid() is not null and campus_private.is_admin() then
    v_note := case
      when v_is_reset then 'Cleared manual override (returned to automatic opening hours)'
      when new.status = 'open' then 'Set live status to Open now'
      when new.status = 'closed' then 'Set live status to Closed'
      when new.status = 'temporarily_closed' then 'Set live status to Temporarily unavailable'
      when new.status = 'busy' then 'Set live status to Busy'
      else 'Updated live status'
    end;

    insert into public.shop_admin_events (
      event_type,
      actor_id,
      shop_id,
      note,
      metadata
    )
    values (
      'status_updated',
      auth.uid(),
      new.shop_id,
      left(
        v_note || case when new.status_message is not null then ': ' || new.status_message else '' end,
        500
      ),
      jsonb_build_object(
        'previousStatus', case when tg_op = 'UPDATE' then old.status else null end,
        'newStatus', new.status,
        'expiresAt', new.expires_at,
        'isResetToAuto', v_is_reset,
        'source', v_source
      )
    );
  end if;

  return null;
end;
$$;

alter function campus_private.after_shop_live_status_mutation() owner to postgres;
revoke all on function campus_private.after_shop_live_status_mutation() from public, anon, authenticated, service_role;

create trigger shop_live_status_after_mutation
  after insert or update on public.shop_live_status
  for each row
  execute function campus_private.after_shop_live_status_mutation();

-- 7. Atomic RPC: set manual live status override with expiry, message, optimistic
--    concurrency check, and row locking.
create function public.set_shop_live_status(
  target_shop uuid,
  new_status public.operational_status,
  new_message text default null,
  new_expires_at timestamptz default null,
  change_source text default 'workspace',
  expected_updated_at timestamptz default null,
  check_concurrency boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_shop record;
  v_existing record;
  v_now timestamptz := clock_timestamp();
  v_clean_message text := nullif(btrim(coalesce(new_message, '')), '');
  v_clean_source text := coalesce(nullif(btrim(coalesce(change_source, '')), ''), 'workspace');
  v_row public.shop_live_status%rowtype;
begin
  if not campus_private.manage_shop(target_shop) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  select s.id, s.name, s.publication_status
  into v_shop
  from public.shops s
  where s.id = target_shop
  for update;

  if not found then
    raise exception 'Shop not found' using errcode = 'P0002';
  end if;

  if v_shop.publication_status = 'archived' then
    raise exception 'Restore archived shop before modifying live status' using errcode = '23514';
  end if;

  if new_status is null or new_status = 'unknown' then
    raise exception 'Use clear_shop_live_status to return to automatic opening hours' using errcode = '22023';
  end if;

  if v_clean_message is not null and length(v_clean_message) > 160 then
    raise exception 'Status message must be 160 characters or fewer' using errcode = '22023';
  end if;

  if new_expires_at is null or not isfinite(new_expires_at) then
    raise exception 'A valid future expiry date and time is required (up to 72 hours)' using errcode = '23514';
  end if;

  if new_expires_at < v_now + interval '5 minutes' then
    raise exception 'Override duration must be at least 5 minutes in the future' using errcode = '23514';
  end if;

  if new_expires_at > v_now + interval '72 hours' + interval '1 minute' then
    raise exception 'Manual status overrides cannot exceed 72 hours' using errcode = '23514';
  end if;

  if v_clean_source not in ('quick', 'workspace', 'admin') then
    v_clean_source := 'workspace';
  end if;

  if campus_private.is_admin() and v_clean_source <> 'quick' then
    v_clean_source := 'admin';
  end if;

  select ls.updated_at
  into v_existing
  from public.shop_live_status ls
  where ls.shop_id = target_shop
  for update;

  if check_concurrency then
    if (v_existing.updated_at is null) <> (expected_updated_at is null)
       or (
         v_existing.updated_at is not null
         and date_trunc('milliseconds', v_existing.updated_at)
             <> date_trunc('milliseconds', expected_updated_at)
       ) then
      raise exception 'Status conflict: another session updated live status for "%". Refresh and try again.',
        v_shop.name
        using errcode = '40001';
    end if;
  end if;

  perform set_config('campus.status_change_source', v_clean_source, true);

  insert into public.shop_live_status (
    shop_id,
    status,
    status_message,
    expires_at
  )
  values (
    target_shop,
    new_status,
    v_clean_message,
    new_expires_at
  )
  on conflict (shop_id) do update
  set
    status = excluded.status,
    status_message = excluded.status_message,
    expires_at = excluded.expires_at
  returning * into v_row;

  perform set_config('campus.status_change_source', '', true);

  return jsonb_build_object(
    'shopId', v_row.shop_id,
    'status', v_row.status,
    'statusMessage', v_row.status_message,
    'updatedAt', v_row.updated_at,
    'expiresAt', v_row.expires_at
  );
end;
$$;

alter function public.set_shop_live_status(uuid, public.operational_status, text, timestamptz, text, timestamptz, boolean) owner to postgres;
revoke all on function public.set_shop_live_status(uuid, public.operational_status, text, timestamptz, text, timestamptz, boolean) from public, anon, authenticated, service_role;
grant execute on function public.set_shop_live_status(uuid, public.operational_status, text, timestamptz, text, timestamptz, boolean) to authenticated;

-- 8. Atomic RPC: clear active manual override and return to automatic opening hours.
create function public.clear_shop_live_status(
  target_shop uuid,
  change_source text default 'workspace',
  expected_updated_at timestamptz default null,
  check_concurrency boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_shop record;
  v_existing record;
  v_clean_source text := coalesce(nullif(btrim(coalesce(change_source, '')), ''), 'workspace');
  v_row public.shop_live_status%rowtype;
begin
  if not campus_private.manage_shop(target_shop) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  select s.id, s.name, s.publication_status
  into v_shop
  from public.shops s
  where s.id = target_shop
  for update;

  if not found then
    raise exception 'Shop not found' using errcode = 'P0002';
  end if;

  if v_shop.publication_status = 'archived' then
    raise exception 'Restore archived shop before modifying live status' using errcode = '23514';
  end if;

  if v_clean_source not in ('quick', 'workspace', 'admin') then
    v_clean_source := 'workspace';
  end if;

  if campus_private.is_admin() and v_clean_source <> 'quick' then
    v_clean_source := 'admin';
  end if;

  select ls.updated_at
  into v_existing
  from public.shop_live_status ls
  where ls.shop_id = target_shop
  for update;

  if check_concurrency then
    if (v_existing.updated_at is null) <> (expected_updated_at is null)
       or (
         v_existing.updated_at is not null
         and date_trunc('milliseconds', v_existing.updated_at)
             <> date_trunc('milliseconds', expected_updated_at)
       ) then
      raise exception 'Status conflict: another session updated live status for "%". Refresh and try again.',
        v_shop.name
        using errcode = '40001';
    end if;
  end if;

  perform set_config('campus.status_change_source', v_clean_source, true);

  insert into public.shop_live_status (
    shop_id,
    status,
    status_message,
    expires_at
  )
  values (
    target_shop,
    'unknown',
    null,
    null
  )
  on conflict (shop_id) do update
  set
    status = 'unknown',
    status_message = null,
    expires_at = null
  returning * into v_row;

  perform set_config('campus.status_change_source', '', true);

  return jsonb_build_object(
    'shopId', v_row.shop_id,
    'status', v_row.status,
    'statusMessage', v_row.status_message,
    'updatedAt', v_row.updated_at,
    'expiresAt', v_row.expires_at
  );
end;
$$;

alter function public.clear_shop_live_status(uuid, text, timestamptz, boolean) owner to postgres;
revoke all on function public.clear_shop_live_status(uuid, text, timestamptz, boolean) from public, anon, authenticated, service_role;
grant execute on function public.clear_shop_live_status(uuid, text, timestamptz, boolean) to authenticated;

commit;
