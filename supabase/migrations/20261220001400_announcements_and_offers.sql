-- Step 26: Complete Shop Announcements, Offers and Promotional Management
-- Forward-only migration (local-only until explicitly approved for production).
-- Reuses existing public.shop_announcements, public.announcement_type, public.publication_status,
-- Step 11 private 'campus-images' Storage bucket, Step 22 pricing foundations, and RLS + FORCE RLS.

begin;

-- 1. Extend public.shop_announcements with structured content categories, pinning,
--    optional upcoming visibility, promotional discount fields, private Storage image,
--    server-managed publication metadata, and private admin moderation fields.
alter table public.shop_announcements
  add column category text not null default 'general',
  add column is_pinned boolean not null default false,
  add column show_upcoming_publicly boolean not null default false,
  add column discount_type text,
  add column discount_value numeric(12,2),
  add column promo_badge text,
  add column image_storage_path text,
  add column image_alt_text text,
  add column published_at timestamptz,
  add column updated_by uuid references public.profiles(id) on delete set null,
  add column moderation_note text,
  add column moderated_by uuid references public.profiles(id) on delete set null,
  add column moderated_at timestamptz;

-- Composite unique key to guarantee same-shop foreign keys from shop_announcement_items.
alter table public.shop_announcements
  add constraint shop_announcements_shop_id_id_key unique (shop_id, id);

-- Length & domain constraints (preserve existing data safely).
alter table public.shop_announcements
  add constraint shop_announcements_title_length_check
    check (length(btrim(title)) between 1 and 140),
  add constraint shop_announcements_content_length_check
    check (length(btrim(content)) between 1 and 2000),
  add constraint shop_announcements_category_check check (
    (announcement_type = 'notice' and category in (
      'general',
      'important_notice',
      'temporary_closure',
      'opening_hours_update',
      'new_product',
      'restock'
    ))
    or
    (announcement_type = 'offer' and category in (
      'daily_special',
      'discount_offer',
      'festival_offer'
    ))
  ),
  add constraint shop_announcements_discount_check check (
    (discount_type is null and discount_value is null)
    or (
      announcement_type = 'offer'
      and discount_type = 'percentage'
      and discount_value is not null
      and discount_value > 0
      and discount_value < 100
      and discount_value = round(discount_value, 2)
    )
    or (
      announcement_type = 'offer'
      and discount_type = 'fixed_amount'
      and discount_value is not null
      and discount_value > 0
      and discount_value <= 999999.99
      and discount_value = round(discount_value, 2)
    )
    or (
      announcement_type = 'offer'
      and discount_type = 'special_price'
      and (
        discount_value is null
        or (
          discount_value >= 0
          and discount_value <= 999999.99
          and discount_value = round(discount_value, 2)
        )
      )
    )
  ),
  add constraint shop_announcements_promo_badge_check
    check (promo_badge is null or length(btrim(promo_badge)) <= 48),
  add constraint shop_announcements_moderation_note_check
    check (moderation_note is null or length(btrim(moderation_note)) <= 500),
  add constraint shop_announcements_image_scope_check check (
    (image_storage_path is null and image_alt_text is null)
    or (
      image_storage_path is not null
      and image_alt_text is not null
      and length(btrim(image_alt_text)) between 1 and 240
      and image_storage_path ~ ('^shops/' || shop_id::text || '/announcements/' || id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$')
    )
  );

create index shop_announcements_public_feed_idx
  on public.shop_announcements (publication_status, starts_at desc)
  where publication_status = 'published';

create index shop_announcements_shop_pinned_idx
  on public.shop_announcements (shop_id, is_pinned desc, starts_at desc);

-- 2. Verify private Storage object exists whenever image_storage_path is written.
create function campus_private.assert_announcement_image_object()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if new.image_storage_path is not null then
    if not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'campus-images'
        and o.name = new.image_storage_path
    ) then
      raise exception 'Announcement image object does not exist' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

alter function campus_private.assert_announcement_image_object() owner to postgres;
revoke all on function campus_private.assert_announcement_image_object() from public, anon, authenticated, service_role;

create trigger assert_announcement_image_object
  before insert or update of image_storage_path on public.shop_announcements
  for each row
  execute function campus_private.assert_announcement_image_object();

-- 3. Create 21st public table: public.shop_announcement_items linking announcements & offers
--    strictly to same-shop catalogue items with optional per-item special promotional price.
create table public.shop_announcement_items (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  announcement_id uuid not null,
  catalog_item_id uuid not null,
  promo_price numeric(12,2) check (
    promo_price is null
    or (promo_price >= 0 and promo_price <= 999999.99 and promo_price = round(promo_price, 2))
  ),
  created_at timestamptz not null default now(),
  unique (announcement_id, catalog_item_id),
  constraint shop_announcement_items_announcement_same_shop_fk
    foreign key (shop_id, announcement_id)
    references public.shop_announcements (shop_id, id)
    on delete cascade,
  constraint shop_announcement_items_item_same_shop_fk
    foreign key (shop_id, catalog_item_id)
    references public.catalog_items (shop_id, id)
    on delete cascade
);

create index shop_announcement_items_announcement_idx
  on public.shop_announcement_items (announcement_id);

create index shop_announcement_items_shop_item_idx
  on public.shop_announcement_items (shop_id, catalog_item_id);

alter table public.shop_announcement_items enable row level security;
alter table public.shop_announcement_items force row level security;

revoke all on table public.shop_announcement_items from public, anon, authenticated;
grant select on table public.shop_announcement_items to anon, authenticated;
grant select, insert, update, delete on table public.shop_announcement_items to service_role;

create policy shop_announcement_items_read
  on public.shop_announcement_items
  for select
  to anon, authenticated
  using (
    campus_private.manage_shop(shop_id)
    or (
      campus_private.public_shop(shop_id)
      and exists (
        select 1
        from public.shop_announcements a
        where a.id = public.shop_announcement_items.announcement_id
          and a.shop_id = public.shop_announcement_items.shop_id
          and a.publication_status = 'published'
          and (a.expires_at is null or a.expires_at > now())
          and (a.starts_at <= now() or a.show_upcoming_publicly is true)
      )
      and exists (
        select 1
        from public.catalog_items i
        join public.catalog_categories c
          on c.id = i.catalog_category_id and c.shop_id = i.shop_id
        where i.id = public.shop_announcement_items.catalog_item_id
          and i.shop_id = public.shop_announcement_items.shop_id
          and i.is_active is true
          and i.is_archived is false
          and c.is_active is true
      )
    )
  );

-- 4. Close direct client write & legacy un-audited RPC bypasses on public.shop_announcements,
--    enforce column-level privacy for anon (moderation notes & actor UUIDs never readable by anon),
--    and update RLS read policy to support publicly-announced upcoming promotions cleanly.
revoke all on table public.shop_announcements from public, anon, authenticated;

grant select (
  id,
  shop_id,
  title,
  content,
  announcement_type,
  category,
  publication_status,
  is_pinned,
  show_upcoming_publicly,
  discount_type,
  discount_value,
  promo_badge,
  image_storage_path,
  image_alt_text,
  starts_at,
  expires_at,
  published_at,
  created_at,
  updated_at
) on table public.shop_announcements to anon;

grant select on table public.shop_announcements to authenticated;

drop policy if exists shop_announcements_read on public.shop_announcements;
drop policy if exists shop_announcements_insert on public.shop_announcements;
drop policy if exists shop_announcements_update on public.shop_announcements;
drop policy if exists shop_announcements_delete on public.shop_announcements;

create policy shop_announcements_read
  on public.shop_announcements
  for select
  to anon, authenticated
  using (
    campus_private.manage_shop(shop_id)
    or (
      publication_status = 'published'
      and (expires_at is null or expires_at > now())
      and (starts_at <= now() or show_upcoming_publicly is true)
      and campus_private.public_shop(shop_id)
    )
  );

-- Revoke legacy Step 10 un-audited RPC so all transitions pass through Step 26 audited RPCs.
revoke all on function public.admin_set_announcement_state(uuid, public.publication_status)
  from public, anon, authenticated;

-- 5. Extend public.shop_admin_events allowed event types with announcement events.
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
      'availability_updated',
      'announcement_updated',
      'announcement_moderated'
    )
  );

-- 6. Extend Step 11 private Storage read policy helper to authorize scoped announcement images
--    strictly for authorized shop managers/admins or publicly visible non-expired announcements.
create or replace function campus_private.can_read_image(target_bucket text, target_path text)
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
declare
  target_shop uuid;
  target_user uuid;
  target_announcement uuid;
begin
  if target_bucket <> 'campus-images' then return false; end if;

  if target_path ~ '^users/[0-9a-f-]{36}/avatar/[0-9a-f-]{36}\.webp$' then
    target_user := split_part(target_path, '/', 2)::uuid;
    return target_user = auth.uid() and campus_private.active_role() is not null
      and exists (select 1 from public.profiles p where p.id = target_user and p.avatar_storage_path = target_path);
  end if;

  if target_path ~ '^shops/[0-9a-f-]{36}/announcements/[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$' then
    target_shop := split_part(target_path, '/', 2)::uuid;
    target_announcement := split_part(target_path, '/', 4)::uuid;
    if campus_private.manage_shop(target_shop) then return true; end if;
    return campus_private.public_shop(target_shop) and exists (
      select 1 from public.shop_announcements a
      where a.id = target_announcement
        and a.shop_id = target_shop
        and a.image_storage_path = target_path
        and a.publication_status = 'published'
        and (a.expires_at is null or a.expires_at > now())
        and (a.starts_at <= now() or a.show_upcoming_publicly is true)
    );
  end if;

  if target_path !~ '^shops/[0-9a-f-]{36}/(cover|gallery|menus|items)/' then return false; end if;
  target_shop := split_part(target_path, '/', 2)::uuid;
  if campus_private.manage_shop(target_shop) then return true; end if;
  return campus_private.public_shop(target_shop) and exists (
    select 1 from public.shop_media m
    where m.shop_id = target_shop and m.storage_bucket = target_bucket and m.storage_path = target_path
      and (
        m.catalog_item_id is null or exists (
          select 1 from public.catalog_items i
          join public.catalog_categories c on c.id = i.catalog_category_id and c.shop_id = i.shop_id
          where i.id = m.catalog_item_id and i.shop_id = target_shop and i.is_active and c.is_active
        )
      )
  );
exception when invalid_text_representation then return false;
end;
$$;

-- 7. Internal helper to validate promotional offer pricing & prevent overlapping published
--    promotional discounts on the same catalogue item within the same shop.
create function campus_private.assert_valid_announcement_promotions(
  p_shop_id uuid,
  p_announcement_id uuid,
  p_announcement_type public.announcement_type,
  p_publication_status public.publication_status,
  p_discount_type text,
  p_discount_value numeric,
  p_starts_at timestamptz,
  p_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_rec record;
  v_base_price numeric(12,2);
  v_promo_price numeric(12,2);
  v_conflict record;
begin
  if p_announcement_type <> 'offer' or p_discount_type is null then
    return;
  end if;

  -- Validate exact computed promotional price for every linked catalogue item.
  for v_rec in
    select
      ai.catalog_item_id,
      ai.promo_price,
      ci.name,
      ci.price,
      ci.original_price,
      ci.is_archived
    from public.shop_announcement_items ai
    join public.catalog_items ci
      on ci.id = ai.catalog_item_id and ci.shop_id = ai.shop_id
    where ai.announcement_id = p_announcement_id
      and ai.shop_id = p_shop_id
  loop
    if v_rec.is_archived then
      raise exception 'Cannot link archived item "%" to a promotional offer', v_rec.name
        using errcode = '23514';
    end if;

    v_base_price := coalesce(v_rec.original_price, v_rec.price);
    if v_base_price is null or v_base_price <= 0 then
      raise exception 'Item "%" must have a confirmed regular price greater than ₹0 before applying a promotional discount', v_rec.name
        using errcode = '23514';
    end if;

    if p_discount_type = 'percentage' then
      v_promo_price := round(v_base_price * (1 - p_discount_value / 100.0), 2);
    elsif p_discount_type = 'fixed_amount' then
      v_promo_price := round(v_base_price - p_discount_value, 2);
    elsif p_discount_type = 'special_price' then
      v_promo_price := coalesce(v_rec.promo_price, p_discount_value);
      if v_promo_price is null then
        raise exception 'Enter a promotional price for "%"', v_rec.name
          using errcode = '23514';
      end if;
    end if;

    if v_promo_price < 0 or v_promo_price >= v_base_price then
      raise exception 'Promotional price for "%" (₹%) must be at least ₹0 and strictly lower than its regular price (₹%)',
        v_rec.name, v_promo_price, v_base_price
        using errcode = '23514';
    end if;
  end loop;

  -- Reject overlapping published promotional offers on any shared catalogue item.
  if p_publication_status = 'published' then
    select
      other.title as other_title,
      ci.name as item_name
    into v_conflict
    from public.shop_announcement_items mine
    join public.shop_announcement_items theirs
      on theirs.shop_id = mine.shop_id
     and theirs.catalog_item_id = mine.catalog_item_id
     and theirs.announcement_id <> mine.announcement_id
    join public.shop_announcements other
      on other.id = theirs.announcement_id
     and other.shop_id = theirs.shop_id
    join public.catalog_items ci
      on ci.id = mine.catalog_item_id
     and ci.shop_id = mine.shop_id
    where mine.announcement_id = p_announcement_id
      and mine.shop_id = p_shop_id
      and other.publication_status = 'published'
      and other.announcement_type = 'offer'
      and other.discount_type is not null
      and tstzrange(p_starts_at, coalesce(p_expires_at, 'infinity'::timestamptz), '[)')
          && tstzrange(other.starts_at, coalesce(other.expires_at, 'infinity'::timestamptz), '[)')
    limit 1;

    if found then
      raise exception 'Overlapping promotional offer conflict: "%" already has an active or scheduled offer ("%") during this period.',
        v_conflict.item_name, v_conflict.other_title
        using errcode = '23P01';
    end if;
  end if;
end;
$$;

alter function campus_private.assert_valid_announcement_promotions(uuid, uuid, public.announcement_type, public.publication_status, text, numeric, timestamptz, timestamptz) owner to postgres;
revoke all on function campus_private.assert_valid_announcement_promotions(uuid, uuid, public.announcement_type, public.publication_status, text, numeric, timestamptz, timestamptz) from public, anon, authenticated, service_role;

-- 8. Transactional RPC: create or update an announcement/offer and its linked items atomically.
create function public.save_shop_announcement(
  target_shop uuid,
  announcement_id uuid default null,
  p_title text default null,
  p_content text default null,
  p_announcement_type public.announcement_type default 'notice',
  p_category text default 'general',
  p_publication_status public.publication_status default 'draft',
  p_is_pinned boolean default false,
  p_show_upcoming_publicly boolean default false,
  p_starts_at timestamptz default null,
  p_expires_at timestamptz default null,
  p_discount_type text default null,
  p_discount_value numeric default null,
  p_promo_badge text default null,
  p_linked_items jsonb default '[]'::jsonb,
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
  v_existing public.shop_announcements%rowtype;
  v_now timestamptz := clock_timestamp();
  v_clean_title text := nullif(btrim(coalesce(p_title, '')), '');
  v_clean_content text := nullif(btrim(coalesce(p_content, '')), '');
  v_clean_badge text := nullif(btrim(coalesce(p_promo_badge, '')), '');
  v_clean_discount_type text := nullif(btrim(coalesce(p_discount_type, '')), '');
  v_discount_value numeric(12,2) := p_discount_value;
  v_starts_at timestamptz := coalesce(p_starts_at, v_now);
  v_expires_at timestamptz := p_expires_at;
  v_row public.shop_announcements%rowtype;
  v_item_count integer := 0;
  v_valid_item_count integer := 0;
  v_elem jsonb;
  v_item_id uuid;
  v_item_promo numeric(12,2);
  v_is_create boolean := (announcement_id is null);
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
    raise exception 'Restore archived shop before managing announcements or offers' using errcode = '23514';
  end if;

  if v_clean_title is null or length(v_clean_title) > 140 then
    raise exception 'Announcement title is required and must be 140 characters or fewer' using errcode = '22023';
  end if;

  if v_clean_content is null or length(v_clean_content) > 2000 then
    raise exception 'Description is required and must be 2000 characters or fewer' using errcode = '22023';
  end if;

  if p_publication_status not in ('draft', 'published') then
    raise exception 'Use transition_shop_announcement to archive announcements' using errcode = '22023';
  end if;

  if v_expires_at is not null and v_expires_at <= v_starts_at then
    raise exception 'Expiry date and time must be later than the start time' using errcode = '23514';
  end if;

  if p_announcement_type = 'notice' then
    v_clean_discount_type := null;
    v_discount_value := null;
    v_clean_badge := null;
  elsif v_clean_discount_type is null then
    v_discount_value := null;
  end if;

  if p_linked_items is null or jsonb_typeof(p_linked_items) <> 'array' then
    raise exception 'Linked catalogue items must be an array' using errcode = '22023';
  end if;

  select count(distinct (elem->>'item_id')::uuid)
  into v_item_count
  from jsonb_array_elements(p_linked_items) elem
  where elem ? 'item_id';

  if v_item_count > 50 then
    raise exception 'Link up to 50 catalogue items per announcement or offer' using errcode = '22023';
  end if;

  if v_item_count > 0 then
    select count(*)
    into v_valid_item_count
    from public.catalog_items ci
    where ci.shop_id = target_shop
      and ci.is_archived is false
      and ci.id in (
        select distinct (elem->>'item_id')::uuid
        from jsonb_array_elements(p_linked_items) elem
        where elem ? 'item_id'
      );

    if v_valid_item_count <> v_item_count then
      raise exception 'One or more selected catalogue items do not belong to this shop or are archived'
        using errcode = '42501';
    end if;
  end if;

  if v_is_create then
    insert into public.shop_announcements (
      shop_id,
      title,
      content,
      announcement_type,
      category,
      publication_status,
      is_pinned,
      show_upcoming_publicly,
      discount_type,
      discount_value,
      promo_badge,
      starts_at,
      expires_at,
      published_at,
      created_by,
      updated_by
    )
    values (
      target_shop,
      v_clean_title,
      v_clean_content,
      p_announcement_type,
      p_category,
      p_publication_status,
      coalesce(p_is_pinned, false),
      coalesce(p_show_upcoming_publicly, false),
      v_clean_discount_type,
      v_discount_value,
      v_clean_badge,
      v_starts_at,
      v_expires_at,
      case when p_publication_status = 'published' then v_now else null end,
      auth.uid(),
      auth.uid()
    )
    returning * into v_row;
  else
    select *
    into v_existing
    from public.shop_announcements a
    where a.id = announcement_id
      and a.shop_id = target_shop
    for update;

    if not found then
      raise exception 'Announcement not found in this shop' using errcode = '42501';
    end if;

    if v_existing.publication_status = 'archived' then
      raise exception 'Restore archived announcement before editing it' using errcode = '23514';
    end if;

    if check_concurrency and expected_updated_at is not null
       and date_trunc('milliseconds', v_existing.updated_at) <> date_trunc('milliseconds', expected_updated_at) then
      raise exception 'Conflict: "%" was modified by another session. Refresh and try again.', v_existing.title
        using errcode = '40001';
    end if;

    update public.shop_announcements
    set
      title = v_clean_title,
      content = v_clean_content,
      announcement_type = p_announcement_type,
      category = p_category,
      publication_status = p_publication_status,
      is_pinned = coalesce(p_is_pinned, false),
      show_upcoming_publicly = coalesce(p_show_upcoming_publicly, false),
      discount_type = v_clean_discount_type,
      discount_value = v_discount_value,
      promo_badge = v_clean_badge,
      starts_at = v_starts_at,
      expires_at = v_expires_at,
      published_at = case
        when p_publication_status = 'published' and v_existing.published_at is null then v_now
        else v_existing.published_at
      end,
      updated_by = auth.uid()
    where id = announcement_id
      and shop_id = target_shop
    returning * into v_row;

    delete from public.shop_announcement_items
    where announcement_id = v_row.id
      and shop_id = target_shop;
  end if;

  for v_elem in
    select distinct on ((elem->>'item_id')::uuid) elem
    from jsonb_array_elements(p_linked_items) elem
    where elem ? 'item_id'
    order by (elem->>'item_id')::uuid
  loop
    v_item_id := (v_elem->>'item_id')::uuid;
    v_item_promo := nullif(btrim(coalesce(v_elem->>'promo_price', '')), '')::numeric(12,2);
    if v_row.announcement_type <> 'offer' or v_row.discount_type <> 'special_price' then
      v_item_promo := null;
    end if;

    insert into public.shop_announcement_items (
      shop_id,
      announcement_id,
      catalog_item_id,
      promo_price
    )
    values (
      target_shop,
      v_row.id,
      v_item_id,
      v_item_promo
    );
  end loop;

  perform campus_private.assert_valid_announcement_promotions(
    target_shop,
    v_row.id,
    v_row.announcement_type,
    v_row.publication_status,
    v_row.discount_type,
    v_row.discount_value,
    v_row.starts_at,
    v_row.expires_at
  );

  if auth.uid() is not null and campus_private.is_admin() then
    insert into public.shop_admin_events (
      event_type,
      actor_id,
      shop_id,
      note,
      metadata
    )
    values (
      'announcement_updated',
      auth.uid(),
      target_shop,
      left(
        (case when v_is_create then 'Created ' else 'Updated ' end) ||
        v_row.announcement_type::text || ' "' || v_row.title || '"',
        500
      ),
      jsonb_build_object(
        'announcementId', v_row.id,
        'action', case when v_is_create then 'created' else 'updated' end,
        'announcementType', v_row.announcement_type,
        'category', v_row.category,
        'publicationStatus', v_row.publication_status,
        'linkedItemCount', v_item_count
      )
    );
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'publicationStatus', v_row.publication_status,
    'updatedAt', v_row.updated_at,
    'publishedAt', v_row.published_at
  );
end;
$$;

alter function public.save_shop_announcement(uuid, uuid, text, text, public.announcement_type, text, public.publication_status, boolean, boolean, timestamptz, timestamptz, text, numeric, text, jsonb, timestamptz, boolean) owner to postgres;
revoke all on function public.save_shop_announcement(uuid, uuid, text, text, public.announcement_type, text, public.publication_status, boolean, boolean, timestamptz, timestamptz, text, numeric, text, jsonb, timestamptz, boolean) from public, anon, authenticated, service_role;
grant execute on function public.save_shop_announcement(uuid, uuid, text, text, public.announcement_type, text, public.publication_status, boolean, boolean, timestamptz, timestamptz, text, numeric, text, jsonb, timestamptz, boolean) to authenticated;

-- 9. Transactional RPC: publish, unpublish, cancel_early, extend_expiry, archive, restore,
--    toggle_pin, and admin-only moderation transitions with atomic audit logging.
create function public.transition_shop_announcement(
  target_shop uuid,
  announcement_id uuid,
  transition_action text,
  new_expires_at timestamptz default null,
  moderation_note text default null,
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
  v_existing public.shop_announcements%rowtype;
  v_row public.shop_announcements%rowtype;
  v_now timestamptz := clock_timestamp();
  v_clean_mod_note text := nullif(btrim(coalesce(moderation_note, '')), '');
  v_is_admin boolean := campus_private.is_admin();
  v_event_type text := 'announcement_updated';
  v_audit_note text;
begin
  if not campus_private.manage_shop(target_shop) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  select s.id, s.publication_status
  into v_shop
  from public.shops s
  where s.id = target_shop
  for update;

  if not found then
    raise exception 'Shop not found' using errcode = 'P0002';
  end if;

  if v_shop.publication_status = 'archived' then
    raise exception 'Restore archived shop before managing announcements or offers' using errcode = '23514';
  end if;

  select *
  into v_existing
  from public.shop_announcements a
  where a.id = announcement_id
    and a.shop_id = target_shop
  for update;

  if not found then
    raise exception 'Announcement not found in this shop' using errcode = '42501';
  end if;

  if check_concurrency and expected_updated_at is not null
     and date_trunc('milliseconds', v_existing.updated_at) <> date_trunc('milliseconds', expected_updated_at) then
    raise exception 'Conflict: "%" was modified by another session. Refresh and try again.', v_existing.title
      using errcode = '40001';
  end if;

  if transition_action in ('moderate_unpublish', 'moderate_archive') then
    if not v_is_admin then
      raise exception 'Administrator privileges are required for moderation actions' using errcode = '42501';
    end if;
    if v_clean_mod_note is null or length(v_clean_mod_note) > 500 then
      raise exception 'A moderation reason (up to 500 characters) is required' using errcode = '22023';
    end if;
    v_event_type := 'announcement_moderated';
  end if;

  if transition_action = 'publish' then
    if v_existing.publication_status = 'archived' then
      raise exception 'Restore archived announcement to draft before publishing' using errcode = '23514';
    end if;
    update public.shop_announcements
    set
      publication_status = 'published',
      published_at = coalesce(published_at, v_now),
      updated_by = auth.uid()
    where id = announcement_id and shop_id = target_shop
    returning * into v_row;

    perform campus_private.assert_valid_announcement_promotions(
      target_shop, v_row.id, v_row.announcement_type, v_row.publication_status,
      v_row.discount_type, v_row.discount_value, v_row.starts_at, v_row.expires_at
    );
    v_audit_note := 'Published ' || v_row.announcement_type::text || ' "' || v_row.title || '"';

  elsif transition_action = 'unpublish' then
    if v_existing.publication_status = 'archived' then
      raise exception 'Announcement is archived' using errcode = '23514';
    end if;
    update public.shop_announcements
    set
      publication_status = 'draft',
      is_pinned = false,
      updated_by = auth.uid()
    where id = announcement_id and shop_id = target_shop
    returning * into v_row;
    v_audit_note := 'Unpublished ' || v_row.announcement_type::text || ' "' || v_row.title || '"';

  elsif transition_action = 'cancel_early' then
    if v_existing.publication_status <> 'published' then
      raise exception 'Only published announcements or offers can be cancelled early' using errcode = '23514';
    end if;
    if v_existing.starts_at > v_now then
      -- Scheduled future announcement: return cleanly to draft so it never goes live.
      update public.shop_announcements
      set
        publication_status = 'draft',
        is_pinned = false,
        updated_by = auth.uid()
      where id = announcement_id and shop_id = target_shop
      returning * into v_row;
    else
      -- Active published announcement: expire immediately so history remains visible as expired.
      update public.shop_announcements
      set
        expires_at = greatest(v_now, v_existing.starts_at + interval '1 second'),
        is_pinned = false,
        updated_by = auth.uid()
      where id = announcement_id and shop_id = target_shop
      returning * into v_row;
    end if;
    v_audit_note := 'Ended ' || v_row.announcement_type::text || ' early: "' || v_row.title || '"';

  elsif transition_action = 'extend_expiry' then
    if v_existing.publication_status = 'archived' then
      raise exception 'Restore archived announcement before extending validity' using errcode = '23514';
    end if;
    if new_expires_at is null or not isfinite(new_expires_at) then
      raise exception 'Provide a valid new expiry date and time' using errcode = '22023';
    end if;
    if new_expires_at <= greatest(v_now, v_existing.starts_at) then
      raise exception 'Extended expiry must be in the future and after the start time' using errcode = '23514';
    end if;
    update public.shop_announcements
    set
      expires_at = new_expires_at,
      updated_by = auth.uid()
    where id = announcement_id and shop_id = target_shop
    returning * into v_row;

    perform campus_private.assert_valid_announcement_promotions(
      target_shop, v_row.id, v_row.announcement_type, v_row.publication_status,
      v_row.discount_type, v_row.discount_value, v_row.starts_at, v_row.expires_at
    );
    v_audit_note := 'Extended validity of "' || v_row.title || '"';

  elsif transition_action = 'archive' then
    update public.shop_announcements
    set
      publication_status = 'archived',
      is_pinned = false,
      updated_by = auth.uid()
    where id = announcement_id and shop_id = target_shop
    returning * into v_row;
    v_audit_note := 'Archived ' || v_row.announcement_type::text || ' "' || v_row.title || '"';

  elsif transition_action = 'restore' then
    if v_existing.publication_status <> 'archived' then
      raise exception 'Only archived announcements can be restored' using errcode = '23514';
    end if;
    update public.shop_announcements
    set
      publication_status = 'draft',
      is_pinned = false,
      updated_by = auth.uid()
    where id = announcement_id and shop_id = target_shop
    returning * into v_row;
    v_audit_note := 'Restored archived ' || v_row.announcement_type::text || ' "' || v_row.title || '" to draft';

  elsif transition_action = 'toggle_pin' then
    if v_existing.publication_status = 'archived' then
      raise exception 'Cannot pin an archived announcement' using errcode = '23514';
    end if;
    update public.shop_announcements
    set
      is_pinned = not v_existing.is_pinned,
      updated_by = auth.uid()
    where id = announcement_id and shop_id = target_shop
    returning * into v_row;
    v_audit_note := (case when v_row.is_pinned then 'Pinned "' else 'Unpinned "' end) || v_row.title || '"';

  elsif transition_action = 'moderate_unpublish' then
    update public.shop_announcements
    set
      publication_status = 'draft',
      is_pinned = false,
      moderation_note = v_clean_mod_note,
      moderated_by = auth.uid(),
      moderated_at = v_now,
      updated_by = auth.uid()
    where id = announcement_id and shop_id = target_shop
    returning * into v_row;
    v_audit_note := 'Moderated & unpublished "' || v_row.title || '": ' || v_clean_mod_note;

  elsif transition_action = 'moderate_archive' then
    update public.shop_announcements
    set
      publication_status = 'archived',
      is_pinned = false,
      moderation_note = v_clean_mod_note,
      moderated_by = auth.uid(),
      moderated_at = v_now,
      updated_by = auth.uid()
    where id = announcement_id and shop_id = target_shop
    returning * into v_row;
    v_audit_note := 'Moderated & archived "' || v_row.title || '": ' || v_clean_mod_note;

  else
    raise exception 'Unsupported announcement transition action' using errcode = '22023';
  end if;

  if auth.uid() is not null and v_is_admin then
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
      target_shop,
      left(v_audit_note, 500),
      jsonb_build_object(
        'announcementId', v_row.id,
        'action', transition_action,
        'publicationStatus', v_row.publication_status,
        'expiresAt', v_row.expires_at,
        'isPinned', v_row.is_pinned
      )
    );
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'publicationStatus', v_row.publication_status,
    'isPinned', v_row.is_pinned,
    'expiresAt', v_row.expires_at,
    'updatedAt', v_row.updated_at
  );
end;
$$;

alter function public.transition_shop_announcement(uuid, uuid, text, timestamptz, text, timestamptz, boolean) owner to postgres;
revoke all on function public.transition_shop_announcement(uuid, uuid, text, timestamptz, text, timestamptz, boolean) from public, anon, authenticated, service_role;
grant execute on function public.transition_shop_announcement(uuid, uuid, text, timestamptz, text, timestamptz, boolean) to authenticated;

-- 10. Transactional RPC: attach, replace, or remove a private Storage announcement image.
create function public.set_shop_announcement_image(
  target_shop uuid,
  announcement_id uuid,
  new_storage_path text default null,
  new_alt_text text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_shop record;
  v_existing public.shop_announcements%rowtype;
  v_row public.shop_announcements%rowtype;
  v_clean_path text := nullif(btrim(coalesce(new_storage_path, '')), '');
  v_clean_alt text := nullif(btrim(coalesce(new_alt_text, '')), '');
begin
  if not campus_private.manage_shop(target_shop) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  select s.id, s.publication_status
  into v_shop
  from public.shops s
  where s.id = target_shop
  for update;

  if not found then
    raise exception 'Shop not found' using errcode = 'P0002';
  end if;

  if v_shop.publication_status = 'archived' then
    raise exception 'Restore archived shop before managing announcement photographs' using errcode = '23514';
  end if;

  select *
  into v_existing
  from public.shop_announcements a
  where a.id = announcement_id
    and a.shop_id = target_shop
  for update;

  if not found then
    raise exception 'Announcement not found in this shop' using errcode = '42501';
  end if;

  if v_existing.publication_status = 'archived' then
    raise exception 'Restore archived announcement before changing its photograph' using errcode = '23514';
  end if;

  update public.shop_announcements
  set
    image_storage_path = v_clean_path,
    image_alt_text = case when v_clean_path is null then null else v_clean_alt end,
    updated_by = auth.uid()
  where id = announcement_id
    and shop_id = target_shop
  returning * into v_row;

  if auth.uid() is not null and campus_private.is_admin() then
    insert into public.shop_admin_events (
      event_type,
      actor_id,
      shop_id,
      note,
      metadata
    )
    values (
      'announcement_updated',
      auth.uid(),
      target_shop,
      left(
        (case when v_clean_path is null then 'Removed photograph from "' else 'Updated photograph for "' end) ||
        v_row.title || '"',
        500
      ),
      jsonb_build_object(
        'announcementId', v_row.id,
        'action', case when v_clean_path is null then 'image_removed' else 'image_updated' end
      )
    );
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'previousStoragePath', v_existing.image_storage_path,
    'storagePath', v_row.image_storage_path,
    'updatedAt', v_row.updated_at
  );
end;
$$;

alter function public.set_shop_announcement_image(uuid, uuid, text, text) owner to postgres;
revoke all on function public.set_shop_announcement_image(uuid, uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.set_shop_announcement_image(uuid, uuid, text, text) to authenticated;

commit;
