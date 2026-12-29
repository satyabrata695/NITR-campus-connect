-- Step 27: Complete Supabase Realtime Integration (Scoped Invalidation Broadcasts)
-- Forward-only migration (local-only until explicitly approved for production).
--
-- Architecture:
--   * Uses database-triggered Broadcast via realtime.send(..., private => true) instead
--     of exposing raw table rows through postgres_changes.
--   * Emits minimal, sanitized invalidation envelopes ONLY ({eventId, seq, domain, shopId, emittedAt})
--     with transaction-scoped deduplication so bulk updates emit a single signal per topic/domain.
--   * Enforces read-only Realtime Authorization via RLS SELECT policies on realtime.messages.
--   * Grants ZERO INSERT policies on realtime.messages to anon/authenticated so clients cannot
--     forge or spoof broadcast invalidation events.

begin;

-- 1. Monotonic sequence for deterministic event ordering and out-of-order rejection.
create sequence if not exists campus_private.realtime_event_seq;
alter sequence campus_private.realtime_event_seq owner to postgres;
revoke all on sequence campus_private.realtime_event_seq from public, anon, authenticated, service_role;

-- 2. Private channel authorization policies on realtime.messages (SELECT-only; no client INSERT).
--    (realtime.messages is owned by supabase_realtime_admin and already has RLS enabled.)

drop policy if exists campus_rt_public_read on realtime.messages;
drop policy if exists campus_rt_manage_shop_read on realtime.messages;
drop policy if exists campus_rt_manage_user_read on realtime.messages;
drop policy if exists campus_rt_manage_admin_read on realtime.messages;

-- Public visitors (anon + authenticated) may subscribe read-only to:
--   * 'public:campus' (homepage, directory, public announcements feed)
--   * 'public:shop:<uuid>' ONLY when that shop is currently published + verified.
create policy campus_rt_public_read
  on realtime.messages
  for select
  to anon, authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (
      realtime.topic() = 'public:campus'
      or (
        realtime.topic() ~ '^public:shop:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and campus_private.public_shop(split_part(realtime.topic(), ':', 3)::uuid)
      )
    )
  );

-- Authorized shop managers/editors and active admins may subscribe read-only to 'manage:shop:<uuid>'.
create policy campus_rt_manage_shop_read
  on realtime.messages
  for select
  to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and realtime.topic() ~ '^manage:shop:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and campus_private.manage_shop(split_part(realtime.topic(), ':', 3)::uuid)
  );

-- Active authenticated users may subscribe read-only to their own permission-revocation topic 'manage:user:<uid>'.
create policy campus_rt_manage_user_read
  on realtime.messages
  for select
  to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and realtime.topic() = 'manage:user:' || (select auth.uid())::text
    and campus_private.active_role() is not null
  );

-- Active administrators may subscribe read-only to 'manage:admin'.
create policy campus_rt_manage_admin_read
  on realtime.messages
  for select
  to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and realtime.topic() = 'manage:admin'
    and campus_private.is_admin()
  );

-- 3. Core sanitized broadcast emitter with transaction-scoped deduplication.
--    Never includes row data, storage paths, signed URLs, moderation notes, or user identities.
create or replace function campus_private.emit_realtime_invalidation(
  p_topic text,
  p_domain text,
  p_shop_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_dedupe_key text := 'campus.rt_' || md5(p_topic || '|' || p_domain);
  v_seq bigint;
  v_payload jsonb;
begin
  -- Emit at most once per (topic, domain) within the same database transaction
  -- (prevents bursts during bulk price/availability updates and cascading deletes).
  if current_setting(v_dedupe_key, true) = '1' then
    return;
  end if;
  perform set_config(v_dedupe_key, '1', true);

  v_seq := nextval('campus_private.realtime_event_seq');
  v_payload := jsonb_build_object(
    'eventId', gen_random_uuid(),
    'seq', v_seq,
    'domain', p_domain,
    'shopId', p_shop_id,
    'emittedAt', to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );

  perform realtime.send(
    payload => v_payload,
    event => 'invalidate',
    topic => p_topic,
    private => true
  );
end;
$$;

alter function campus_private.emit_realtime_invalidation(text, text, uuid) owner to postgres;
revoke all on function campus_private.emit_realtime_invalidation(text, text, uuid) from public, anon, authenticated, service_role;

-- Helper: emit management invalidation and (when allowed) public invalidations for a shop.
create or replace function campus_private.emit_shop_invalidation(
  p_shop_id uuid,
  p_domain text,
  p_include_public boolean,
  p_include_campus boolean default true,
  p_include_admin boolean default false
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if p_shop_id is null then
    return;
  end if;

  perform campus_private.emit_realtime_invalidation(
    'manage:shop:' || p_shop_id::text,
    p_domain,
    p_shop_id
  );

  if p_include_admin then
    perform campus_private.emit_realtime_invalidation(
      'manage:admin',
      p_domain,
      p_shop_id
    );
  end if;

  if p_include_public then
    perform campus_private.emit_realtime_invalidation(
      'public:shop:' || p_shop_id::text,
      p_domain,
      p_shop_id
    );
    if p_include_campus then
      perform campus_private.emit_realtime_invalidation(
        'public:campus',
        p_domain,
        p_shop_id
      );
    end if;
  end if;
end;
$$;

alter function campus_private.emit_shop_invalidation(uuid, text, boolean, boolean, boolean) owner to postgres;
revoke all on function campus_private.emit_shop_invalidation(uuid, text, boolean, boolean, boolean) from public, anon, authenticated, service_role;

-- 4. Table triggers emitting scoped invalidations only when authorized visibility rules allow.

-- 4a. public.shops (shop lifecycle, featured, details, verification, publication, archive)
create or replace function campus_private.rt_notify_shops()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_shop_id uuid := coalesce(new.id, old.id);
  v_old_public boolean := (
    tg_op in ('UPDATE', 'DELETE')
    and old.publication_status = 'published'
    and old.verification_status = 'verified'
  );
  v_new_public boolean := (
    tg_op in ('INSERT', 'UPDATE')
    and new.publication_status = 'published'
    and new.verification_status = 'verified'
  );
begin
  perform campus_private.emit_shop_invalidation(
    v_shop_id,
    'shop_lifecycle',
    v_old_public or v_new_public,
    true,
    true
  );
  return null;
end;
$$;

alter function campus_private.rt_notify_shops() owner to postgres;
revoke all on function campus_private.rt_notify_shops() from public, anon, authenticated, service_role;

create trigger rt_notify_shops
  after insert or update or delete on public.shops
  for each row
  execute function campus_private.rt_notify_shops();

-- 4b. public.shop_category_assignments
create or replace function campus_private.rt_notify_shop_categories()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_shop_id uuid := coalesce(new.shop_id, old.shop_id);
begin
  perform campus_private.emit_shop_invalidation(
    v_shop_id,
    'shop_lifecycle',
    campus_private.public_shop(v_shop_id),
    true,
    false
  );
  return null;
end;
$$;

alter function campus_private.rt_notify_shop_categories() owner to postgres;
revoke all on function campus_private.rt_notify_shop_categories() from public, anon, authenticated, service_role;

create trigger rt_notify_shop_categories
  after insert or update or delete on public.shop_category_assignments
  for each row
  execute function campus_private.rt_notify_shop_categories();

-- 4c. public.shop_live_status
create or replace function campus_private.rt_notify_live_status()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_shop_id uuid := coalesce(new.shop_id, old.shop_id);
begin
  perform campus_private.emit_shop_invalidation(
    v_shop_id,
    'live_status',
    campus_private.public_shop(v_shop_id),
    true,
    true
  );
  return null;
end;
$$;

alter function campus_private.rt_notify_live_status() owner to postgres;
revoke all on function campus_private.rt_notify_live_status() from public, anon, authenticated, service_role;

create trigger rt_notify_live_status
  after insert or update or delete on public.shop_live_status
  for each row
  execute function campus_private.rt_notify_live_status();

-- 4d. public.shop_business_hours & public.shop_hours_exceptions
create or replace function campus_private.rt_notify_hours()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_shop_id uuid := coalesce(new.shop_id, old.shop_id);
begin
  perform campus_private.emit_shop_invalidation(
    v_shop_id,
    'hours',
    campus_private.public_shop(v_shop_id),
    true,
    false
  );
  return null;
end;
$$;

alter function campus_private.rt_notify_hours() owner to postgres;
revoke all on function campus_private.rt_notify_hours() from public, anon, authenticated, service_role;

create trigger rt_notify_business_hours
  after insert or update or delete on public.shop_business_hours
  for each row
  execute function campus_private.rt_notify_hours();

create trigger rt_notify_hours_exceptions
  after insert or update or delete on public.shop_hours_exceptions
  for each row
  execute function campus_private.rt_notify_hours();

-- 4e. public.catalog_categories (draft/inactive categories never emit to public topics)
create or replace function campus_private.rt_notify_catalog_categories()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_shop_id uuid := coalesce(new.shop_id, old.shop_id);
  v_touches_public boolean := (
    (tg_op in ('UPDATE', 'DELETE') and old.is_active is true)
    or (tg_op in ('INSERT', 'UPDATE') and new.is_active is true)
  );
begin
  perform campus_private.emit_shop_invalidation(
    v_shop_id,
    'catalog',
    v_touches_public and campus_private.public_shop(v_shop_id),
    false,
    false
  );
  return null;
end;
$$;

alter function campus_private.rt_notify_catalog_categories() owner to postgres;
revoke all on function campus_private.rt_notify_catalog_categories() from public, anon, authenticated, service_role;

create trigger rt_notify_catalog_categories
  after insert or update or delete on public.catalog_categories
  for each row
  execute function campus_private.rt_notify_catalog_categories();

-- 4f. public.catalog_items (distinguishes pricing / availability / catalog; draft/archived edits stay private)
create or replace function campus_private.rt_notify_catalog_items()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_shop_id uuid := coalesce(new.shop_id, old.shop_id);
  v_old_visible boolean := (
    tg_op in ('UPDATE', 'DELETE')
    and old.is_active is true
    and old.is_archived is false
  );
  v_new_visible boolean := (
    tg_op in ('INSERT', 'UPDATE')
    and new.is_active is true
    and new.is_archived is false
  );
  v_public boolean := (v_old_visible or v_new_visible) and campus_private.public_shop(v_shop_id);
  v_domain text := 'catalog';
  v_include_campus boolean := false;
begin
  if tg_op = 'UPDATE' then
    if (new.price is distinct from old.price)
       or (new.original_price is distinct from old.original_price)
       or (new.unit is distinct from old.unit) then
      v_domain := 'pricing';
      v_include_campus := true; -- starting price on directory cards can change
    elsif (new.availability_status is distinct from old.availability_status)
       or (new.availability_message is distinct from old.availability_message)
       or (new.expected_restock_at is distinct from old.expected_restock_at) then
      v_domain := 'availability';
      v_include_campus := true; -- linked items on /announcements can change availability
    end if;
  else
    v_include_campus := true; -- starting price / offerings preview may change on insert/delete
  end if;

  perform campus_private.emit_shop_invalidation(
    v_shop_id,
    v_domain,
    v_public,
    v_include_campus,
    false
  );
  return null;
end;
$$;

alter function campus_private.rt_notify_catalog_items() owner to postgres;
revoke all on function campus_private.rt_notify_catalog_items() from public, anon, authenticated, service_role;

create trigger rt_notify_catalog_items
  after insert or update or delete on public.catalog_items
  for each row
  execute function campus_private.rt_notify_catalog_items();

-- 4g. public.shop_media (never broadcasts storage paths or signed URLs)
create or replace function campus_private.rt_notify_shop_media()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_shop_id uuid := coalesce(new.shop_id, old.shop_id);
  v_cover_touched boolean := (
    (tg_op in ('UPDATE', 'DELETE') and old.is_cover is true)
    or (tg_op in ('INSERT', 'UPDATE') and new.is_cover is true)
  );
begin
  perform campus_private.emit_shop_invalidation(
    v_shop_id,
    'media',
    campus_private.public_shop(v_shop_id),
    v_cover_touched,
    false
  );
  return null;
end;
$$;

alter function campus_private.rt_notify_shop_media() owner to postgres;
revoke all on function campus_private.rt_notify_shop_media() from public, anon, authenticated, service_role;

create trigger rt_notify_shop_media
  after insert or update or delete on public.shop_media
  for each row
  execute function campus_private.rt_notify_shop_media();

-- 4h. public.shop_announcements & public.shop_announcement_items
--     Drafts and hidden future entries never emit to public topics; moderation/unpublish of
--     previously published entries DOES emit so visitors immediately drop them.
create or replace function campus_private.rt_notify_announcements()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_shop_id uuid := coalesce(new.shop_id, old.shop_id);
  v_now timestamptz := clock_timestamp();
  v_old_public boolean := (
    tg_op in ('UPDATE', 'DELETE')
    and old.publication_status = 'published'
    and (old.expires_at is null or old.expires_at > v_now - interval '5 seconds')
    and (old.starts_at <= v_now or old.show_upcoming_publicly is true)
  );
  v_new_public boolean := (
    tg_op in ('INSERT', 'UPDATE')
    and new.publication_status = 'published'
    and (new.expires_at is null or new.expires_at > v_now)
    and (new.starts_at <= v_now or new.show_upcoming_publicly is true)
  );
begin
  perform campus_private.emit_shop_invalidation(
    v_shop_id,
    'announcements',
    (v_old_public or v_new_public) and campus_private.public_shop(v_shop_id),
    true,
    true
  );
  return null;
end;
$$;

alter function campus_private.rt_notify_announcements() owner to postgres;
revoke all on function campus_private.rt_notify_announcements() from public, anon, authenticated, service_role;

create trigger rt_notify_announcements
  after insert or update or delete on public.shop_announcements
  for each row
  execute function campus_private.rt_notify_announcements();

create or replace function campus_private.rt_notify_announcement_items()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_shop_id uuid := coalesce(new.shop_id, old.shop_id);
  v_ann_id uuid := coalesce(new.announcement_id, old.announcement_id);
  v_is_pub boolean := false;
begin
  select exists (
    select 1
    from public.shop_announcements a
    where a.id = v_ann_id
      and a.shop_id = v_shop_id
      and a.publication_status = 'published'
      and (a.expires_at is null or a.expires_at > clock_timestamp())
      and (a.starts_at <= clock_timestamp() or a.show_upcoming_publicly is true)
  ) into v_is_pub;

  perform campus_private.emit_shop_invalidation(
    v_shop_id,
    'announcements',
    v_is_pub and campus_private.public_shop(v_shop_id),
    true,
    false
  );
  return null;
end;
$$;

alter function campus_private.rt_notify_announcement_items() owner to postgres;
revoke all on function campus_private.rt_notify_announcement_items() from public, anon, authenticated, service_role;

create trigger rt_notify_announcement_items
  after insert or update or delete on public.shop_announcement_items
  for each row
  execute function campus_private.rt_notify_announcement_items();

-- 4i. Permission & account-status changes (strictly private user & admin channels; NEVER public)
create or replace function campus_private.rt_notify_profile_permissions()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if (new.role is distinct from old.role)
     or (new.account_status is distinct from old.account_status) then
    perform campus_private.emit_realtime_invalidation(
      'manage:user:' || new.id::text,
      'permissions',
      null
    );
    perform campus_private.emit_realtime_invalidation(
      'manage:admin',
      'permissions',
      null
    );
  end if;
  return null;
end;
$$;

alter function campus_private.rt_notify_profile_permissions() owner to postgres;
revoke all on function campus_private.rt_notify_profile_permissions() from public, anon, authenticated, service_role;

create trigger rt_notify_profile_permissions
  after update of role, account_status on public.profiles
  for each row
  execute function campus_private.rt_notify_profile_permissions();

create or replace function campus_private.rt_notify_assignment_permissions()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_user_id uuid := coalesce(new.user_id, old.user_id);
  v_shop_id uuid := coalesce(new.shop_id, old.shop_id);
begin
  perform campus_private.emit_realtime_invalidation(
    'manage:user:' || v_user_id::text,
    'permissions',
    v_shop_id
  );
  perform campus_private.emit_realtime_invalidation(
    'manage:shop:' || v_shop_id::text,
    'permissions',
    v_shop_id
  );
  perform campus_private.emit_realtime_invalidation(
    'manage:admin',
    'permissions',
    v_shop_id
  );
  return null;
end;
$$;

alter function campus_private.rt_notify_assignment_permissions() owner to postgres;
revoke all on function campus_private.rt_notify_assignment_permissions() from public, anon, authenticated, service_role;

create trigger rt_notify_assignment_permissions
  after insert or update or delete on public.shopkeeper_assignments
  for each row
  execute function campus_private.rt_notify_assignment_permissions();

commit;
