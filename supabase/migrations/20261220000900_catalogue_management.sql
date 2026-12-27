-- Step 21: Complete Menu, Product and Service Catalogue Management
-- Preserves all 10 prior migrations, RLS + FORCE RLS protections, and Step 11 private media.
-- Enforces administrator catalogue auditing atomically at the database level via AFTER triggers
-- so neither Server Actions nor direct PostgREST writes can bypass audit logging.

-- Note: ALTER TYPE ... ADD VALUE runs safely outside explicit transaction blocks.
alter type public.dietary_type add value if not exists 'vegan';

begin;

-- 1. Distinguish Active (is_active=true, is_archived=false), Draft (is_active=false, is_archived=false),
--    and Archived (is_active=false, is_archived=true) while keeping existing Step 10/11/12
--    `is_active = true` public visibility & Storage read policies 100% intact.
alter table public.catalog_items
  add column is_archived boolean not null default false;

alter table public.catalog_items
  add constraint catalog_items_active_not_archived_check
  check (not (is_active and is_archived));

-- Narrow UPDATE column grants on catalog_categories and catalog_items so shop_id cannot be
-- mutated across shops, and grant INSERT/UPDATE on is_archived cleanly.
revoke update on public.catalog_categories from authenticated;
grant update (name, description, sort_order, is_active)
  on public.catalog_categories to authenticated;

grant insert (is_archived) on public.catalog_items to authenticated;
revoke update on public.catalog_items from authenticated;
grant update (
  catalog_category_id,
  name,
  description,
  item_type,
  price,
  original_price,
  currency,
  unit,
  availability_status,
  dietary_type,
  is_featured,
  is_active,
  is_archived,
  sort_order
) on public.catalog_items to authenticated;

-- 2. Disallow unrestricted permanent deletion of catalogue categories and items via client APIs.
--    Archiving (is_active=false / is_archived=true) preserves historical integrity.
drop policy if exists catalog_categories_delete on public.catalog_categories;
revoke delete on public.catalog_categories from authenticated;

drop policy if exists catalog_items_delete on public.catalog_items;
revoke delete on public.catalog_items from authenticated;

-- 3. Database-level guards:
--    a) Prevent archiving a category that still contains active catalogue items & guard shop_id immutability.
--    b) Guard catalog_items.shop_id immutability.
create function campus_private.prevent_archive_category_with_active_items()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if new.shop_id is distinct from old.shop_id then
    raise exception 'Cannot move catalogue categories across shops'
      using errcode = '23514';
  end if;

  if old.is_active is true and new.is_active is false then
    if exists (
      select 1
      from public.catalog_items i
      where i.shop_id = new.shop_id
        and i.catalog_category_id = new.id
        and i.is_active is true
    ) then
      raise exception 'Archive or move active catalogue items before archiving this category'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

alter function campus_private.prevent_archive_category_with_active_items() owner to postgres;
revoke all on function campus_private.prevent_archive_category_with_active_items() from public, anon, authenticated, service_role;

create trigger catalog_categories_prevent_archive_with_active_items
  before update of is_active, shop_id on public.catalog_categories
  for each row
  execute function campus_private.prevent_archive_category_with_active_items();

create function campus_private.prevent_catalog_item_shop_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if new.shop_id is distinct from old.shop_id then
    raise exception 'Cannot move catalogue items across shops'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

alter function campus_private.prevent_catalog_item_shop_change() owner to postgres;
revoke all on function campus_private.prevent_catalog_item_shop_change() from public, anon, authenticated, service_role;

create trigger catalog_items_prevent_shop_change
  before update of shop_id on public.catalog_items
  for each row
  execute function campus_private.prevent_catalog_item_shop_change();

-- 4. Extend shop_admin_events and enforce atomic, unbypassable DB-level audit logging
--    for every administrator mutation on catalog_categories, catalog_items, and item shop_media.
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
      'catalog_updated'
    )
  );

create function campus_private.audit_admin_catalog_category()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_action text;
  v_note text;
begin
  if not campus_private.is_admin() then
    return null;
  end if;

  if tg_op = 'INSERT' then
    v_action := 'category_created';
    v_note := left('Created catalogue category "' || new.name || '"', 500);
  elsif old.is_active is true and new.is_active is false then
    v_action := 'category_archived';
    v_note := left('Archived catalogue category "' || new.name || '"', 500);
  elsif old.is_active is false and new.is_active is true then
    v_action := 'category_restored';
    v_note := left('Restored catalogue category "' || new.name || '"', 500);
  else
    v_action := 'category_updated';
    v_note := left('Updated catalogue category "' || new.name || '"', 500);
  end if;

  insert into public.shop_admin_events (
    event_type,
    actor_id,
    shop_id,
    note,
    metadata
  )
  values (
    'catalog_updated',
    auth.uid(),
    new.shop_id,
    v_note,
    jsonb_build_object(
      'table', 'catalog_categories',
      'op', tg_op,
      'action', v_action,
      'categoryId', new.id,
      'isActive', new.is_active
    )
  );

  return null;
end;
$$;

alter function campus_private.audit_admin_catalog_category() owner to postgres;
revoke all on function campus_private.audit_admin_catalog_category() from public, anon, authenticated, service_role;

create trigger catalog_categories_audit_admin_mutation
  after insert or update on public.catalog_categories
  for each row
  execute function campus_private.audit_admin_catalog_category();

create function campus_private.audit_admin_catalog_item()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_action text;
  v_note text;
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
    v_action := 'item_updated';
    v_note := left('Updated catalogue item "' || new.name || '"', 500);
  end if;

  insert into public.shop_admin_events (
    event_type,
    actor_id,
    shop_id,
    note,
    metadata
  )
  values (
    'catalog_updated',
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
      'isArchived', new.is_archived
    )
  );

  return null;
end;
$$;

alter function campus_private.audit_admin_catalog_item() owner to postgres;
revoke all on function campus_private.audit_admin_catalog_item() from public, anon, authenticated, service_role;

create trigger catalog_items_audit_admin_mutation
  after insert or update on public.catalog_items
  for each row
  execute function campus_private.audit_admin_catalog_item();

create function campus_private.audit_admin_catalog_item_media()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_item_id uuid;
  v_shop_id uuid;
  v_media_id uuid;
  v_action text;
  v_note text;
begin
  if not campus_private.is_admin() then
    return null;
  end if;

  if tg_op = 'DELETE' then
    v_item_id := old.catalog_item_id;
    v_shop_id := old.shop_id;
    v_media_id := old.id;
    v_action := 'item_photo_deleted';
    v_note := 'Removed catalogue item photograph';
  else
    v_item_id := new.catalog_item_id;
    v_shop_id := new.shop_id;
    v_media_id := new.id;
    if tg_op = 'INSERT' then
      v_action := 'item_photo_uploaded';
      v_note := 'Uploaded catalogue item photograph';
    else
      v_action := 'item_photo_updated';
      v_note := 'Updated catalogue item photograph';
    end if;
  end if;

  if v_item_id is null then
    return null;
  end if;

  insert into public.shop_admin_events (
    event_type,
    actor_id,
    shop_id,
    note,
    metadata
  )
  values (
    'catalog_updated',
    auth.uid(),
    v_shop_id,
    v_note,
    jsonb_build_object(
      'table', 'shop_media',
      'op', tg_op,
      'action', v_action,
      'mediaId', v_media_id,
      'itemId', v_item_id
    )
  );

  return null;
end;
$$;

alter function campus_private.audit_admin_catalog_item_media() owner to postgres;
revoke all on function campus_private.audit_admin_catalog_item_media() from public, anon, authenticated, service_role;

create trigger shop_media_item_audit_admin_mutation
  after insert or update or delete on public.shop_media
  for each row
  execute function campus_private.audit_admin_catalog_item_media();

commit;
