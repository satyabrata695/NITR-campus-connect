-- Step 20: Complete Shop Creation, Lifecycle Management, Shopkeeper Field Boundaries,
-- and Private Administrative Shop Audit Log.
-- Local only until explicitly approved for production deployment.
-- Preserves all 9 prior migrations and existing RLS / FORCE RLS protections.

begin;

-- 1. Add optional nearby_landmark column to public.shops.
alter table public.shops
  add column nearby_landmark text
  check (nearby_landmark is null or length(btrim(nearby_landmark)) <= 160);

-- 2. Private append-only administrative shop audit log (admin-only FORCE RLS).
create table public.shop_admin_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null check (
    event_type in (
      'shop_created',
      'shop_updated',
      'shop_verified',
      'shop_unverified',
      'shop_published',
      'shop_unpublished',
      'shop_archived',
      'shop_restored'
    )
  ),
  actor_id uuid not null references public.profiles(id) on delete restrict,
  shop_id uuid not null references public.shops(id) on delete cascade,
  previous_publication_status public.publication_status,
  new_publication_status public.publication_status,
  previous_verification_status public.verification_status,
  new_verification_status public.verification_status,
  note text check (note is null or length(btrim(note)) <= 500),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index shop_admin_events_shop_idx
  on public.shop_admin_events (shop_id, created_at desc);
create index shop_admin_events_created_idx
  on public.shop_admin_events (created_at desc);
create index shop_admin_events_type_idx
  on public.shop_admin_events (event_type, created_at desc);

alter table public.shop_admin_events enable row level security;
alter table public.shop_admin_events force row level security;

revoke all on public.shop_admin_events from public, anon, authenticated;
grant select on public.shop_admin_events to authenticated;

create policy shop_admin_events_read
  on public.shop_admin_events
  for select
  to authenticated
  using (campus_private.is_admin());

-- 3. Seed canonical campus shop taxonomy categories (taxonomy only — zero fictional shops).
insert into public.shop_categories (name, slug, description, icon_key, sort_order, is_active)
values
  ('Restaurants & Food', 'restaurants-food', 'Full meals, thalis, biryanis, and campus dining outlets.', 'utensils', 1, true),
  ('Cafes & Snacks', 'cafes-snacks', 'Tea, coffee, bakery treats, juices, and quick bites.', 'coffee', 2, true),
  ('Stationery & Bookshops', 'stationery-bookshops', 'Notebooks, lab records, academic supplies, and textbooks.', 'book-open', 3, true),
  ('Printing & Photocopy', 'printing-photocopy', 'Document printing, scanning, binding, and lamination desks.', 'printer', 4, true),
  ('Grocery & Daily Needs', 'grocery-daily-needs', 'Everyday essentials, toiletries, fruits, and hostel provisions.', 'shopping-basket', 5, true),
  ('Clothing & Accessories', 'clothing-accessories', 'Apparel, tailoring, footwear, and everyday campus wear.', 'shirt', 6, true),
  ('Electronics & Repair', 'electronics-repair', 'Gadget accessories, cables, bicycle care, and repair services.', 'wrench', 7, true),
  ('Other Shops & Services', 'other-shops', 'Laundry, salons, couriers, and other campus conveniences.', 'store', 8, true)
on conflict (slug) do nothing;

-- 4. Close un-audited write bypass paths on public.shops and tighten shopkeeper column grants.
--    - Legacy Step 10 admin_set_shop_state bypassed shop_admin_events audit logging.
--    - Direct INSERT on public.shops bypassed shop_admin_events audit logging.
--    - Direct UPDATE on public.shops is narrowed strictly to shopkeeper-permitted business fields
--      (excluding slug, shop_type, catalog_mode, publication_status, verification_status, is_featured).
revoke all on function public.admin_set_shop_state(
  uuid, public.publication_status, public.verification_status
) from public, anon, authenticated, service_role;

drop policy if exists shops_insert on public.shops;
revoke insert on public.shops from authenticated;
revoke update on public.shops from authenticated;

grant update (
  name,
  short_description,
  description,
  campus_zone_id,
  location_description,
  nearby_landmark,
  contact_phone,
  contact_email,
  contact_note,
  price_range
) on public.shops to authenticated;

-- 5. Internal slug generator helper with collision handling.
create function campus_private.resolve_unique_shop_slug(
  desired_slug text,
  fallback_name text,
  exclude_shop_id uuid default null
)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  base_slug text;
  candidate text;
  suffix integer := 2;
begin
  base_slug := lower(coalesce(nullif(btrim(desired_slug), ''), btrim(fallback_name), 'shop'));
  base_slug := regexp_replace(base_slug, '[^a-z0-9]+', '-', 'g');
  base_slug := regexp_replace(base_slug, '(^-+|-+$)', '', 'g');
  base_slug := left(base_slug, 72);
  base_slug := regexp_replace(base_slug, '-+$', '', 'g');

  if base_slug = '' or base_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    base_slug := 'campus-shop';
  end if;

  candidate := base_slug;
  while exists (
    select 1
    from public.shops s
    where s.slug = candidate
      and (exclude_shop_id is null or s.id <> exclude_shop_id)
  ) loop
    candidate := left(base_slug, 64) || '-' || suffix::text;
    suffix := suffix + 1;
    if suffix > 500 then
      candidate := left(base_slug, 54) || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
      exit;
    end if;
  end loop;

  return candidate;
end;
$$;

alter function campus_private.resolve_unique_shop_slug(text, text, uuid) owner to postgres;
revoke all on function campus_private.resolve_unique_shop_slug(text, text, uuid) from public, anon, authenticated, service_role;

-- 6. Transactional audited RPC: admin_create_shop.
--    Creates a shop in draft + unverified state by default, with automatic unique slug generation,
--    optional category assignments, and mandatory shop_admin_events audit logging.
create function public.admin_create_shop(
  p_name text,
  p_shop_type public.shop_type,
  p_catalog_mode public.catalog_mode default 'menu',
  p_slug text default null,
  p_short_description text default null,
  p_description text default null,
  p_campus_zone_id uuid default null,
  p_location_description text default null,
  p_nearby_landmark text default null,
  p_contact_phone text default null,
  p_contact_email text default null,
  p_contact_note text default null,
  p_price_range public.price_range default null,
  p_is_featured boolean default false,
  p_category_ids uuid[] default '{}',
  p_initial_verification public.verification_status default 'unverified',
  p_initial_publication public.publication_status default 'draft',
  p_audit_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  clean_name text := nullif(btrim(coalesce(p_name, '')), '');
  clean_short text := nullif(btrim(coalesce(p_short_description, '')), '');
  clean_desc text := nullif(btrim(coalesce(p_description, '')), '');
  clean_loc text := nullif(btrim(coalesce(p_location_description, '')), '');
  clean_landmark text := nullif(btrim(coalesce(p_nearby_landmark, '')), '');
  clean_phone text := nullif(btrim(coalesce(p_contact_phone, '')), '');
  clean_email text := nullif(lower(btrim(coalesce(p_contact_email, ''))), '');
  clean_contact_note text := nullif(btrim(coalesce(p_contact_note, '')), '');
  clean_audit_note text := nullif(btrim(coalesce(p_audit_note, '')), '');
  resolved_slug text;
  final_pub public.publication_status := coalesce(p_initial_publication, 'draft');
  final_ver public.verification_status := coalesce(p_initial_verification, 'unverified');
  final_featured boolean := coalesce(p_is_featured, false);
  new_shop_id uuid;
  cat_id uuid;
  is_first boolean := true;
begin
  if not campus_private.is_admin() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  if clean_name is null or length(clean_name) > 120 then
    raise exception 'Shop name must be between 1 and 120 characters' using errcode = '22023';
  end if;
  if clean_short is not null and length(clean_short) > 220 then
    raise exception 'Short description exceeds 220 characters' using errcode = '22023';
  end if;
  if clean_desc is not null and length(clean_desc) > 2500 then
    raise exception 'Detailed description exceeds 2500 characters' using errcode = '22023';
  end if;
  if clean_loc is not null and length(clean_loc) > 240 then
    raise exception 'Location description exceeds 240 characters' using errcode = '22023';
  end if;
  if clean_landmark is not null and length(clean_landmark) > 160 then
    raise exception 'Nearby landmark exceeds 160 characters' using errcode = '22023';
  end if;
  if clean_phone is not null and length(clean_phone) > 32 then
    raise exception 'Contact phone exceeds 32 characters' using errcode = '22023';
  end if;
  if clean_email is not null and (length(clean_email) > 160 or clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'Contact email is invalid' using errcode = '22023';
  end if;
  if clean_contact_note is not null and length(clean_contact_note) > 240 then
    raise exception 'Contact note exceeds 240 characters' using errcode = '22023';
  end if;
  if clean_audit_note is not null and length(clean_audit_note) > 500 then
    raise exception 'Audit note exceeds 500 characters' using errcode = '22023';
  end if;

  if final_pub = 'archived' then
    raise exception 'New shops cannot be created directly as archived' using errcode = '22023';
  end if;
  if final_pub = 'published' and final_ver <> 'verified' then
    raise exception 'A shop must be verified before it can be published' using errcode = '22023';
  end if;

  if p_campus_zone_id is not null and not exists (
    select 1 from public.campus_zones z where z.id = p_campus_zone_id
  ) then
    raise exception 'Selected campus zone does not exist' using errcode = '22023';
  end if;

  resolved_slug := campus_private.resolve_unique_shop_slug(p_slug, clean_name, null);

  insert into public.shops (
    name,
    slug,
    short_description,
    description,
    shop_type,
    catalog_mode,
    campus_zone_id,
    location_description,
    nearby_landmark,
    contact_phone,
    contact_email,
    contact_note,
    price_range,
    publication_status,
    verification_status,
    is_featured
  )
  values (
    clean_name,
    resolved_slug,
    clean_short,
    clean_desc,
    p_shop_type,
    coalesce(p_catalog_mode, 'menu'),
    p_campus_zone_id,
    clean_loc,
    clean_landmark,
    clean_phone,
    clean_email,
    clean_contact_note,
    p_price_range,
    final_pub,
    final_ver,
    final_featured
  )
  returning id into new_shop_id;

  if p_category_ids is not null and array_length(p_category_ids, 1) > 0 then
    foreach cat_id in array p_category_ids loop
      if exists (select 1 from public.shop_categories c where c.id = cat_id and c.is_active) then
        insert into public.shop_category_assignments (shop_id, category_id, is_primary)
        values (new_shop_id, cat_id, is_first)
        on conflict (shop_id, category_id) do nothing;
        is_first := false;
      end if;
    end loop;
  end if;

  insert into public.shop_admin_events (
    event_type,
    actor_id,
    shop_id,
    new_publication_status,
    new_verification_status,
    note,
    metadata
  )
  values (
    'shop_created',
    auth.uid(),
    new_shop_id,
    final_pub,
    final_ver,
    clean_audit_note,
    jsonb_build_object('slug', resolved_slug, 'name', clean_name, 'is_featured', final_featured)
  );

  if final_ver = 'verified' then
    insert into public.shop_admin_events (
      event_type, actor_id, shop_id,
      previous_verification_status, new_verification_status, note
    )
    values ('shop_verified', auth.uid(), new_shop_id, 'unverified', 'verified', clean_audit_note);
  end if;

  if final_pub = 'published' then
    insert into public.shop_admin_events (
      event_type, actor_id, shop_id,
      previous_publication_status, new_publication_status, note
    )
    values ('shop_published', auth.uid(), new_shop_id, 'draft', 'published', clean_audit_note);
  end if;

  return jsonb_build_object(
    'shop_id', new_shop_id,
    'slug', resolved_slug,
    'publication_status', final_pub,
    'verification_status', final_ver
  );
end;
$$;

alter function public.admin_create_shop(
  text, public.shop_type, public.catalog_mode, text, text, text, uuid, text, text,
  text, text, text, public.price_range, boolean, uuid[], public.verification_status,
  public.publication_status, text
) owner to postgres;
revoke all on function public.admin_create_shop(
  text, public.shop_type, public.catalog_mode, text, text, text, uuid, text, text,
  text, text, text, public.price_range, boolean, uuid[], public.verification_status,
  public.publication_status, text
) from public, anon, authenticated, service_role;
grant execute on function public.admin_create_shop(
  text, public.shop_type, public.catalog_mode, text, text, text, uuid, text, text,
  text, text, text, public.price_range, boolean, uuid[], public.verification_status,
  public.publication_status, text
) to authenticated;

-- 7. Transactional audited RPC: admin_update_shop.
--    Updates admin-editable shop fields and category assignments atomically and logs 'shop_updated'.
create function public.admin_update_shop(
  p_shop_id uuid,
  p_name text,
  p_slug text,
  p_shop_type public.shop_type,
  p_catalog_mode public.catalog_mode,
  p_short_description text default null,
  p_description text default null,
  p_campus_zone_id uuid default null,
  p_location_description text default null,
  p_nearby_landmark text default null,
  p_contact_phone text default null,
  p_contact_email text default null,
  p_contact_note text default null,
  p_price_range public.price_range default null,
  p_is_featured boolean default false,
  p_category_ids uuid[] default null,
  p_audit_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  existing public.shops%rowtype;
  clean_name text := nullif(btrim(coalesce(p_name, '')), '');
  clean_slug text := lower(nullif(btrim(coalesce(p_slug, '')), ''));
  clean_short text := nullif(btrim(coalesce(p_short_description, '')), '');
  clean_desc text := nullif(btrim(coalesce(p_description, '')), '');
  clean_loc text := nullif(btrim(coalesce(p_location_description, '')), '');
  clean_landmark text := nullif(btrim(coalesce(p_nearby_landmark, '')), '');
  clean_phone text := nullif(btrim(coalesce(p_contact_phone, '')), '');
  clean_email text := nullif(lower(btrim(coalesce(p_contact_email, ''))), '');
  clean_contact_note text := nullif(btrim(coalesce(p_contact_note, '')), '');
  clean_audit_note text := nullif(btrim(coalesce(p_audit_note, '')), '');
  final_featured boolean;
  cat_id uuid;
  is_first boolean := true;
begin
  if not campus_private.is_admin() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  select * into existing
  from public.shops
  where id = p_shop_id
  for update;

  if not found then
    raise exception 'Shop not found' using errcode = 'P0002';
  end if;

  if clean_name is null or length(clean_name) > 120 then
    raise exception 'Shop name must be between 1 and 120 characters' using errcode = '22023';
  end if;
  if clean_slug is null or clean_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(clean_slug) > 80 then
    raise exception 'Slug must use lowercase letters, numbers, and hyphens only' using errcode = '22023';
  end if;
  if exists (select 1 from public.shops s where s.slug = clean_slug and s.id <> p_shop_id) then
    raise exception 'Another shop already uses this URL slug' using errcode = '23505';
  end if;
  if clean_short is not null and length(clean_short) > 220 then
    raise exception 'Short description exceeds 220 characters' using errcode = '22023';
  end if;
  if clean_desc is not null and length(clean_desc) > 2500 then
    raise exception 'Detailed description exceeds 2500 characters' using errcode = '22023';
  end if;
  if clean_loc is not null and length(clean_loc) > 240 then
    raise exception 'Location description exceeds 240 characters' using errcode = '22023';
  end if;
  if clean_landmark is not null and length(clean_landmark) > 160 then
    raise exception 'Nearby landmark exceeds 160 characters' using errcode = '22023';
  end if;
  if clean_phone is not null and length(clean_phone) > 32 then
    raise exception 'Contact phone exceeds 32 characters' using errcode = '22023';
  end if;
  if clean_email is not null and (length(clean_email) > 160 or clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'Contact email is invalid' using errcode = '22023';
  end if;
  if clean_contact_note is not null and length(clean_contact_note) > 240 then
    raise exception 'Contact note exceeds 240 characters' using errcode = '22023';
  end if;
  if clean_audit_note is not null and length(clean_audit_note) > 500 then
    raise exception 'Audit note exceeds 500 characters' using errcode = '22023';
  end if;

  if p_campus_zone_id is not null and not exists (
    select 1 from public.campus_zones z where z.id = p_campus_zone_id
  ) then
    raise exception 'Selected campus zone does not exist' using errcode = '22023';
  end if;

  final_featured := case
    when existing.publication_status = 'archived' then false
    else coalesce(p_is_featured, false)
  end;

  update public.shops
  set
    name = clean_name,
    slug = clean_slug,
    shop_type = p_shop_type,
    catalog_mode = p_catalog_mode,
    short_description = clean_short,
    description = clean_desc,
    campus_zone_id = p_campus_zone_id,
    location_description = clean_loc,
    nearby_landmark = clean_landmark,
    contact_phone = clean_phone,
    contact_email = clean_email,
    contact_note = clean_contact_note,
    price_range = p_price_range,
    is_featured = final_featured
  where id = p_shop_id;

  if p_category_ids is not null then
    delete from public.shop_category_assignments where shop_id = p_shop_id;
    foreach cat_id in array p_category_ids loop
      if exists (select 1 from public.shop_categories c where c.id = cat_id and c.is_active) then
        insert into public.shop_category_assignments (shop_id, category_id, is_primary)
        values (p_shop_id, cat_id, is_first)
        on conflict (shop_id, category_id) do nothing;
        is_first := false;
      end if;
    end loop;
  end if;

  insert into public.shop_admin_events (
    event_type,
    actor_id,
    shop_id,
    previous_publication_status,
    new_publication_status,
    previous_verification_status,
    new_verification_status,
    note,
    metadata
  )
  values (
    'shop_updated',
    auth.uid(),
    p_shop_id,
    existing.publication_status,
    existing.publication_status,
    existing.verification_status,
    existing.verification_status,
    clean_audit_note,
    jsonb_build_object(
      'previous_slug', existing.slug,
      'new_slug', clean_slug,
      'is_featured', final_featured
    )
  );

  return jsonb_build_object(
    'shop_id', p_shop_id,
    'slug', clean_slug,
    'is_featured', final_featured
  );
end;
$$;

alter function public.admin_update_shop(
  uuid, text, text, public.shop_type, public.catalog_mode, text, text, uuid, text,
  text, text, text, text, public.price_range, boolean, uuid[], text
) owner to postgres;
revoke all on function public.admin_update_shop(
  uuid, text, text, public.shop_type, public.catalog_mode, text, text, uuid, text,
  text, text, text, text, public.price_range, boolean, uuid[], text
) from public, anon, authenticated, service_role;
grant execute on function public.admin_update_shop(
  uuid, text, text, public.shop_type, public.catalog_mode, text, text, uuid, text,
  text, text, text, text, public.price_range, boolean, uuid[], text
) to authenticated;

-- 8. Transactional audited RPC: admin_transition_shop_lifecycle.
--    Controls verify, unverify, publish, unpublish, archive, and restore with strict
--    state transitions, row-level locking, historical preservation, and audit logging.
create function public.admin_transition_shop_lifecycle(
  target_shop uuid,
  lifecycle_action text,
  action_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  existing public.shops%rowtype;
  next_pub public.publication_status;
  next_ver public.verification_status;
  next_featured boolean;
  ev_type text;
  clean_note text := nullif(btrim(coalesce(action_note, '')), '');
begin
  if not campus_private.is_admin() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  if clean_note is not null and length(clean_note) > 500 then
    raise exception 'Action note exceeds 500 characters' using errcode = '22023';
  end if;

  select * into existing
  from public.shops
  where id = target_shop
  for update;

  if not found then
    raise exception 'Shop not found' using errcode = 'P0002';
  end if;

  next_pub := existing.publication_status;
  next_ver := existing.verification_status;
  next_featured := existing.is_featured;

  case lifecycle_action
    when 'verify' then
      if existing.publication_status = 'archived' then
        raise exception 'Restore an archived shop before verifying it' using errcode = '42501';
      end if;
      if existing.verification_status = 'verified' then
        raise exception 'Shop is already verified' using errcode = '42501';
      end if;
      next_ver := 'verified';
      ev_type := 'shop_verified';

    when 'unverify' then
      if existing.publication_status = 'archived' then
        raise exception 'Restore an archived shop before modifying verification' using errcode = '42501';
      end if;
      if existing.verification_status = 'unverified' then
        raise exception 'Shop is already unverified' using errcode = '42501';
      end if;
      next_ver := 'unverified';
      if existing.publication_status = 'published' then
        next_pub := 'draft';
      end if;
      ev_type := 'shop_unverified';

    when 'publish' then
      if existing.publication_status = 'archived' then
        raise exception 'Restore an archived shop to draft before publishing' using errcode = '42501';
      end if;
      if existing.verification_status <> 'verified' then
        raise exception 'Verify the shop before publishing it publicly' using errcode = '42501';
      end if;
      if existing.publication_status = 'published' then
        raise exception 'Shop is already published' using errcode = '42501';
      end if;
      next_pub := 'published';
      ev_type := 'shop_published';

    when 'unpublish' then
      if existing.publication_status <> 'published' then
        raise exception 'Only published shops can be unpublished' using errcode = '42501';
      end if;
      next_pub := 'draft';
      ev_type := 'shop_unpublished';

    when 'archive' then
      if existing.publication_status = 'archived' then
        raise exception 'Shop is already archived' using errcode = '42501';
      end if;
      next_pub := 'archived';
      next_featured := false;
      ev_type := 'shop_archived';

    when 'restore' then
      if existing.publication_status <> 'archived' then
        raise exception 'Only archived shops can be restored' using errcode = '42501';
      end if;
      next_pub := 'draft';
      ev_type := 'shop_restored';

    else
      raise exception 'Unsupported lifecycle action' using errcode = '22023';
  end case;

  update public.shops
  set
    publication_status = next_pub,
    verification_status = next_ver,
    is_featured = next_featured
  where id = target_shop;

  insert into public.shop_admin_events (
    event_type,
    actor_id,
    shop_id,
    previous_publication_status,
    new_publication_status,
    previous_verification_status,
    new_verification_status,
    note
  )
  values (
    ev_type,
    auth.uid(),
    target_shop,
    existing.publication_status,
    next_pub,
    existing.verification_status,
    next_ver,
    clean_note
  );

  return jsonb_build_object(
    'shop_id', target_shop,
    'event_type', ev_type,
    'publication_status', next_pub,
    'verification_status', next_ver,
    'is_featured', next_featured
  );
end;
$$;

alter function public.admin_transition_shop_lifecycle(uuid, text, text) owner to postgres;
revoke all on function public.admin_transition_shop_lifecycle(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.admin_transition_shop_lifecycle(uuid, text, text) to authenticated;

commit;
