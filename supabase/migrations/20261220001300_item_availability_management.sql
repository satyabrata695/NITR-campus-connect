-- Step 25: Complete Item Availability and Sold-Out Management
-- Forward-only migration (local-only until explicitly approved for production).
-- Reuses existing public.catalog_items, public.availability_status enum, RLS + FORCE RLS,
-- and Step 21/22 catalogue protections. Never deletes or alters existing catalogue records.

-- Note: ALTER TYPE ... ADD VALUE must run outside an explicit transaction block so
-- newly added enum values are committed before being referenced below.
alter type public.availability_status add value if not exists 'temporarily_unavailable';
alter type public.availability_status add value if not exists 'unknown';

begin;

-- 1. Add optional public availability message, optional expected restock timestamp,
--    and server-managed confirmation metadata on public.catalog_items.
--    availability_updated_at and availability_updated_by are SELECT-only for clients
--    (never granted for INSERT or UPDATE) so timestamps and actors cannot be forged.
alter table public.catalog_items
  add column availability_message text
    check (availability_message is null or length(btrim(availability_message)) <= 160),
  add column expected_restock_at timestamptz,
  add column availability_updated_at timestamptz,
  add column availability_updated_by uuid references public.profiles(id) on delete set null;

grant insert (availability_message, expected_restock_at)
  on table public.catalog_items to authenticated;

grant update (availability_message, expected_restock_at)
  on table public.catalog_items to authenticated;

-- 2. Extend public.shop_admin_events allowed event types with 'availability_updated'.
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
      'status_updated',
      'availability_updated'
    )
  );

-- 3. Create append-only private item availability history table (20th public table).
create table public.catalog_availability_history (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  catalog_item_id uuid not null references public.catalog_items(id) on delete cascade,
  previous_status public.availability_status,
  new_status public.availability_status not null,
  previous_message text,
  new_message text,
  previous_expected_restock_at timestamptz,
  new_expected_restock_at timestamptz,
  changed_by uuid references public.profiles(id) on delete set null,
  change_source text not null default 'direct'
    check (change_source in ('quick', 'workspace', 'bulk', 'catalog', 'admin', 'direct')),
  created_at timestamptz not null default now()
);

create index catalog_availability_history_shop_created_idx
  on public.catalog_availability_history (shop_id, created_at desc);

create index catalog_availability_history_item_created_idx
  on public.catalog_availability_history (catalog_item_id, created_at desc);

alter table public.catalog_availability_history enable row level security;
alter table public.catalog_availability_history force row level security;

revoke all on table public.catalog_availability_history from public, anon, authenticated;
grant select on table public.catalog_availability_history to authenticated;

create policy catalog_availability_history_read
  on public.catalog_availability_history
  for select
  to authenticated
  using (campus_private.manage_shop(shop_id));

-- 4. BEFORE INSERT OR UPDATE guard trigger on public.catalog_items for availability:
--    - Trims & bounds availability_message (<= 160 chars).
--    - Clears expected_restock_at when marked 'available' or 'unknown' (and message on 'unknown').
--    - Blocks availability writes against archived shops or archived items (23514).
--    - Validates expected_restock_at is in the future (<= 30 days) for authenticated callers.
--    - Stamps server-managed availability_updated_at & availability_updated_by ONLY when
--      availability state/message/restock changes (anti-forgery).
create function campus_private.guard_catalog_item_availability()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_pub_status public.publication_status;
  v_now timestamptz := clock_timestamp();
  v_avail_changed boolean := false;
begin
  new.availability_message := nullif(btrim(coalesce(new.availability_message, '')), '');
  if new.availability_message is not null and length(new.availability_message) > 160 then
    raise exception 'Availability message must be 160 characters or fewer' using errcode = '22023';
  end if;

  if new.availability_status = 'available' then
    new.expected_restock_at := null;
  elsif new.availability_status = 'unknown' then
    new.expected_restock_at := null;
    new.availability_message := null;
  end if;

  if tg_op = 'INSERT' then
    v_avail_changed := (new.availability_status <> 'unknown' or new.availability_message is not null or new.expected_restock_at is not null);
  else
    v_avail_changed := (
      new.availability_status is distinct from old.availability_status
      or new.availability_message is distinct from old.availability_message
      or new.expected_restock_at is distinct from old.expected_restock_at
    );
  end if;

  if v_avail_changed then
    select s.publication_status
    into v_pub_status
    from public.shops s
    where s.id = new.shop_id;

    if not found then
      raise exception 'Shop not found' using errcode = 'P0002';
    end if;

    if v_pub_status = 'archived' then
      raise exception 'Restore archived shop before modifying item availability' using errcode = '23514';
    end if;

    if tg_op = 'UPDATE' and old.is_archived is true and new.is_archived is true then
      raise exception 'Restore archived item before updating its availability' using errcode = '23514';
    end if;

    if auth.uid() is not null and new.expected_restock_at is not null then
      if not isfinite(new.expected_restock_at) or new.expected_restock_at <= v_now then
        raise exception 'Expected restock date and time must be in the future' using errcode = '23514';
      end if;
      if new.expected_restock_at > v_now + interval '30 days' then
        raise exception 'Expected restock date must be within 30 days' using errcode = '23514';
      end if;
    end if;

    if auth.uid() is not null then
      new.availability_updated_at := v_now;
      new.availability_updated_by := auth.uid();
    end if;
  elsif tg_op = 'UPDATE' then
    -- Preserve existing server-managed availability confirmation metadata on non-availability edits
    new.availability_updated_at := old.availability_updated_at;
    new.availability_updated_by := old.availability_updated_by;
  else
    new.availability_updated_at := null;
    new.availability_updated_by := null;
  end if;

  return new;
end;
$$;

alter function campus_private.guard_catalog_item_availability() owner to postgres;
revoke all on function campus_private.guard_catalog_item_availability() from public, anon, authenticated, service_role;

create trigger catalog_items_02_guard_availability
  before insert or update on public.catalog_items
  for each row
  execute function campus_private.guard_catalog_item_availability();

-- 5. AFTER INSERT OR UPDATE trigger on public.catalog_items:
--    Atomically appends every authenticated availability change (RPC, bulk, catalogue editor,
--    or direct PostgREST) to public.catalog_availability_history.
create function campus_private.record_catalog_availability_history()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_actor uuid := auth.uid();
  v_raw_source text := nullif(btrim(coalesce(current_setting('campus.availability_change_source', true), '')), '');
  v_source text;
begin
  if v_actor is null then
    return null;
  end if;

  if tg_op = 'INSERT' then
    if new.availability_status = 'unknown'
       and new.availability_message is null
       and new.expected_restock_at is null then
      return null;
    end if;

    v_source := case
      when v_raw_source in ('quick', 'workspace', 'bulk', 'catalog', 'admin', 'direct') then v_raw_source
      else 'catalog'
    end;

    insert into public.catalog_availability_history (
      shop_id,
      catalog_item_id,
      previous_status,
      new_status,
      previous_message,
      new_message,
      previous_expected_restock_at,
      new_expected_restock_at,
      changed_by,
      change_source
    )
    values (
      new.shop_id,
      new.id,
      null,
      new.availability_status,
      null,
      new.availability_message,
      null,
      new.expected_restock_at,
      v_actor,
      v_source
    );

    return null;
  end if;

  if new.availability_status is not distinct from old.availability_status
     and new.availability_message is not distinct from old.availability_message
     and new.expected_restock_at is not distinct from old.expected_restock_at then
    return null;
  end if;

  v_source := case
    when v_raw_source in ('quick', 'workspace', 'bulk', 'catalog', 'admin', 'direct') then v_raw_source
    else 'direct'
  end;

  insert into public.catalog_availability_history (
    shop_id,
    catalog_item_id,
    previous_status,
    new_status,
    previous_message,
    new_message,
    previous_expected_restock_at,
    new_expected_restock_at,
    changed_by,
    change_source
  )
  values (
    new.shop_id,
    new.id,
    old.availability_status,
    new.availability_status,
    old.availability_message,
    new.availability_message,
    old.expected_restock_at,
    new.expected_restock_at,
    v_actor,
    v_source
  );

  return null;
end;
$$;

alter function campus_private.record_catalog_availability_history() owner to postgres;
revoke all on function campus_private.record_catalog_availability_history() from public, anon, authenticated, service_role;

create trigger catalog_items_record_availability_history
  after insert or update on public.catalog_items
  for each row
  execute function campus_private.record_catalog_availability_history();

-- 6. Upgrade existing Step 21 admin audit trigger function cleanly so availability-focused
--    admin changes record event_type = 'availability_updated' (zero double-logging and
--    zero bypass paths for direct PostgREST availability updates!).
create or replace function campus_private.audit_admin_catalog_item()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_action text;
  v_event_type text := 'catalog_updated';
  v_note text;
  v_avail_only boolean := false;
  v_source text := nullif(btrim(coalesce(current_setting('campus.availability_change_source', true), '')), '');
begin
  if not campus_private.is_admin() then
    return null;
  end if;

  if tg_op = 'INSERT' then
    v_action := 'item_created';
    v_note := left('Added catalogue item "' || new.name || '"', 500);
  elsif old.is_archived is false and new.is_archived is true then
    v_action := 'item_archived';
    v_note := left('Archived catalogue item "' || new.name || '"', 500);
  elsif old.is_archived is true and new.is_archived is false then
    v_action := 'item_restored';
    v_note := left('Restored catalogue item "' || new.name || '" to draft', 500);
  else
    v_avail_only := (
      (
        new.availability_status is distinct from old.availability_status
        or new.availability_message is distinct from old.availability_message
        or new.expected_restock_at is distinct from old.expected_restock_at
      )
      and new.catalog_category_id is not distinct from old.catalog_category_id
      and new.name is not distinct from old.name
      and new.description is not distinct from old.description
      and new.item_type is not distinct from old.item_type
      and new.price is not distinct from old.price
      and new.original_price is not distinct from old.original_price
      and new.unit is not distinct from old.unit
      and new.dietary_type is not distinct from old.dietary_type
      and new.is_featured is not distinct from old.is_featured
      and new.is_active is not distinct from old.is_active
      and new.sort_order is not distinct from old.sort_order
    );

    if v_avail_only or v_source in ('quick', 'workspace', 'bulk', 'admin') then
      v_event_type := 'availability_updated';
      v_action := 'item_availability_updated';
      v_note := left(
        'Updated availability of "' || new.name || '" to ' || new.availability_status::text ||
        case when new.availability_message is not null then ': ' || new.availability_message else '' end,
        500
      );
    else
      v_action := 'item_updated';
      v_note := left('Updated catalogue item "' || new.name || '"', 500);
    end if;
  end if;

  insert into public.shop_admin_events (
    event_type,
    actor_id,
    shop_id,
    note,
    metadata
  )
  values (
    v_event_type,
    auth.uid(),
    new.shop_id,
    v_note,
    jsonb_build_object(
      'table', 'catalog_items',
      'op', tg_op,
      'action', v_action,
      'itemId', new.id,
      'categoryId', new.catalog_category_id,
      'isActive', new.is_active,
      'isArchived', new.is_archived,
      'availabilityStatus', new.availability_status,
      'expectedRestockAt', new.expected_restock_at,
      'source', coalesce(v_source, 'direct')
    )
  );

  return null;
end;
$$;

-- 7. Atomic single-item availability RPC with optimistic concurrency guard & row locking.
create function public.update_catalog_item_availability(
  target_shop uuid,
  target_item uuid,
  new_status public.availability_status,
  new_message text default null,
  new_expected_restock_at timestamptz default null,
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
  v_pub_status public.publication_status;
  v_item record;
  v_now timestamptz := clock_timestamp();
  v_clean_message text := nullif(btrim(coalesce(new_message, '')), '');
  v_clean_source text := coalesce(nullif(btrim(coalesce(change_source, '')), ''), 'workspace');
  v_restock timestamptz := new_expected_restock_at;
  v_updated public.catalog_items%rowtype;
begin
  if not campus_private.manage_shop(target_shop) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  select s.publication_status
  into v_pub_status
  from public.shops s
  where s.id = target_shop;

  if not found then
    raise exception 'Shop not found' using errcode = 'P0002';
  end if;

  if v_pub_status = 'archived' then
    raise exception 'Restore archived shop before modifying item availability' using errcode = '23514';
  end if;

  if new_status is null then
    raise exception 'Select a valid item availability state' using errcode = '22023';
  end if;

  if v_clean_message is not null and length(v_clean_message) > 160 then
    raise exception 'Availability message must be 160 characters or fewer' using errcode = '22023';
  end if;

  if new_status = 'available' then
    v_restock := null;
  elsif new_status = 'unknown' then
    v_restock := null;
    v_clean_message := null;
  elsif v_restock is not null then
    if not isfinite(v_restock) or v_restock <= v_now then
      raise exception 'Expected restock date and time must be in the future' using errcode = '23514';
    end if;
    if v_restock > v_now + interval '30 days' then
      raise exception 'Expected restock date must be within 30 days' using errcode = '23514';
    end if;
  end if;

  if v_clean_source not in ('quick', 'workspace', 'catalog', 'admin') then
    v_clean_source := 'workspace';
  end if;

  if campus_private.is_admin() and v_clean_source not in ('quick', 'catalog') then
    v_clean_source := 'admin';
  end if;

  select i.id, i.name, i.is_archived, i.updated_at
  into v_item
  from public.catalog_items i
  where i.id = target_item
    and i.shop_id = target_shop
  for update;

  if not found then
    raise exception 'Catalogue item not found in this shop' using errcode = '42501';
  end if;

  if v_item.is_archived then
    raise exception 'Restore archived item before updating its availability' using errcode = '23514';
  end if;

  if check_concurrency and expected_updated_at is not null
     and date_trunc('milliseconds', v_item.updated_at) <> date_trunc('milliseconds', expected_updated_at) then
    raise exception 'Availability conflict: "%" was modified by another session. Refresh and try again.', v_item.name
      using errcode = '40001';
  end if;

  perform set_config('campus.availability_change_source', v_clean_source, true);

  update public.catalog_items
  set
    availability_status = new_status,
    availability_message = v_clean_message,
    expected_restock_at = v_restock
  where id = target_item
    and shop_id = target_shop
  returning * into v_updated;

  perform set_config('campus.availability_change_source', '', true);

  return jsonb_build_object(
    'id', v_updated.id,
    'availabilityStatus', v_updated.availability_status,
    'availabilityMessage', v_updated.availability_message,
    'expectedRestockAt', v_updated.expected_restock_at,
    'updatedAt', v_updated.updated_at,
    'availabilityUpdatedAt', v_updated.availability_updated_at
  );
end;
$$;

alter function public.update_catalog_item_availability(uuid, uuid, public.availability_status, text, timestamptz, text, timestamptz, boolean) owner to postgres;
revoke all on function public.update_catalog_item_availability(uuid, uuid, public.availability_status, text, timestamptz, text, timestamptz, boolean) from public, anon, authenticated, service_role;
grant execute on function public.update_catalog_item_availability(uuid, uuid, public.availability_status, text, timestamptz, text, timestamptz, boolean) to authenticated;

-- 8. Atomic bulk item availability update RPC with deterministic row locking,
--    cross-shop rejection, optimistic concurrency protection, and full rollback on any error.
create function public.bulk_update_catalog_availability(
  target_shop uuid,
  target_items jsonb,
  new_status public.availability_status,
  new_message text default null,
  new_expected_restock_at timestamptz default null,
  change_source text default 'bulk'
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_pub_status public.publication_status;
  v_now timestamptz := clock_timestamp();
  v_clean_message text := nullif(btrim(coalesce(new_message, '')), '');
  v_clean_source text := coalesce(nullif(btrim(coalesce(change_source, '')), ''), 'bulk');
  v_restock timestamptz := new_expected_restock_at;
  v_requested_count integer;
  v_locked_count integer;
  v_rec record;
  v_updated_count integer := 0;
begin
  if not campus_private.manage_shop(target_shop) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  select s.publication_status
  into v_pub_status
  from public.shops s
  where s.id = target_shop;

  if not found then
    raise exception 'Shop not found' using errcode = 'P0002';
  end if;

  if v_pub_status = 'archived' then
    raise exception 'Restore archived shop before modifying item availability' using errcode = '23514';
  end if;

  if new_status is null then
    raise exception 'Select a valid item availability state' using errcode = '22023';
  end if;

  if v_clean_message is not null and length(v_clean_message) > 160 then
    raise exception 'Availability message must be 160 characters or fewer' using errcode = '22023';
  end if;

  if new_status = 'available' then
    v_restock := null;
  elsif new_status = 'unknown' then
    v_restock := null;
    v_clean_message := null;
  elsif v_restock is not null then
    if not isfinite(v_restock) or v_restock <= v_now then
      raise exception 'Expected restock date and time must be in the future' using errcode = '23514';
    end if;
    if v_restock > v_now + interval '30 days' then
      raise exception 'Expected restock date must be within 30 days' using errcode = '23514';
    end if;
  end if;

  if target_items is null or jsonb_typeof(target_items) <> 'array' then
    raise exception 'Select at least one catalogue item' using errcode = '22023';
  end if;

  select count(distinct (elem->>'item_id')::uuid)
  into v_requested_count
  from jsonb_array_elements(target_items) elem
  where elem ? 'item_id';

  if v_requested_count < 1 or v_requested_count > 200 then
    raise exception 'Bulk availability updates support between 1 and 200 items at a time' using errcode = '22023';
  end if;

  -- Lock all target rows in deterministic ID order to prevent deadlocks & verify shop ownership.
  select count(*)
  into v_locked_count
  from (
    select i.id
    from public.catalog_items i
    where i.shop_id = target_shop
      and i.id in (
        select distinct (elem->>'item_id')::uuid
        from jsonb_array_elements(target_items) elem
      )
    order by i.id
    for update
  ) locked;

  if v_locked_count <> v_requested_count then
    raise exception 'One or more selected items do not belong to this shop' using errcode = '42501';
  end if;

  if v_clean_source not in ('bulk', 'admin') then
    v_clean_source := 'bulk';
  end if;

  if campus_private.is_admin() then
    v_clean_source := 'admin';
  end if;

  perform set_config('campus.availability_change_source', v_clean_source, true);

  for v_rec in
    with req as (
      select distinct on ((elem->>'item_id')::uuid)
        (elem->>'item_id')::uuid as item_id,
        nullif(elem->>'expected_updated_at', '')::timestamptz as expected_updated_at
      from jsonb_array_elements(target_items) elem
      order by (elem->>'item_id')::uuid
    )
    select
      i.id,
      i.name,
      i.is_archived,
      i.updated_at,
      req.expected_updated_at
    from public.catalog_items i
    join req on req.item_id = i.id
    where i.shop_id = target_shop
    order by i.id
  loop
    if v_rec.is_archived then
      raise exception 'Cannot bulk-update archived item "%". Deselect or restore it first.', v_rec.name
        using errcode = '23514';
    end if;

    if v_rec.expected_updated_at is not null
       and date_trunc('milliseconds', v_rec.updated_at) <> date_trunc('milliseconds', v_rec.expected_updated_at) then
      raise exception 'Availability conflict: "%" was modified by another session. Refresh and retry.', v_rec.name
        using errcode = '40001';
    end if;

    update public.catalog_items
    set
      availability_status = new_status,
      availability_message = v_clean_message,
      expected_restock_at = v_restock
    where id = v_rec.id
      and shop_id = target_shop;

    v_updated_count := v_updated_count + 1;
  end loop;

  perform set_config('campus.availability_change_source', '', true);

  return jsonb_build_object(
    'updatedCount', v_updated_count,
    'availabilityStatus', new_status
  );
end;
$$;

alter function public.bulk_update_catalog_availability(uuid, jsonb, public.availability_status, text, timestamptz, text) owner to postgres;
revoke all on function public.bulk_update_catalog_availability(uuid, jsonb, public.availability_status, text, timestamptz, text) from public, anon, authenticated, service_role;
grant execute on function public.bulk_update_catalog_availability(uuid, jsonb, public.availability_status, text, timestamptz, text) to authenticated;

commit;
