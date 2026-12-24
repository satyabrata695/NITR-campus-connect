-- Step 7: additive foundation. No application data, auth workflows or public policies.
-- PostgreSQL 14+; apply only after remote schema/history preflight.
begin;
create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
set local search_path = pg_catalog, public, extensions;
create schema campus_private;
revoke all on schema campus_private from public, anon, authenticated;

create function campus_private.touch_updated_at() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

-- Microseconds preserve time precision; half-open spans permit adjacent sessions.
-- Sunday=0; split Saturday overnight at the week boundary.
create function campus_private.weekly_span(d smallint, closed boolean, opens time, closes time, overnight boolean)
returns int8multirange language sql immutable security invoker set search_path = pg_catalog as $$
  with bounds as (
    select d::bigint * 86400000000 + case when closed then 0 else (extract(epoch from opens) * 1000000)::bigint end as lo,
      d::bigint * 86400000000 + case when closed then 86400000000 else (extract(epoch from closes) * 1000000)::bigint + case when overnight then 86400000000 else 0 end end as hi
  )
  select case when hi > 604800000000 then
    int8multirange(int8range(lo,604800000000,'[)'), int8range(0,hi-604800000000,'[)'))
    else int8multirange(int8range(lo,hi,'[)')) end from bounds;
$$;
revoke all on function campus_private.touch_updated_at() from public, anon, authenticated;
revoke all on function campus_private.weekly_span(smallint,boolean,time,time,boolean) from public, anon, authenticated;
grant usage on schema campus_private to service_role;
grant execute on function campus_private.weekly_span(smallint,boolean,time,time,boolean) to service_role;

create type public.profile_role as enum ('student', 'shopkeeper', 'admin', 'contributor');
create type public.account_status as enum ('active', 'suspended', 'disabled');
create type public.shop_type as enum ('restaurant', 'cafe-canteen', 'retail-store', 'print-stationery', 'repair-service');
create type public.price_range as enum ('budget', 'moderate', 'higher');
create type public.publication_status as enum ('draft', 'published', 'archived');
create type public.verification_status as enum ('unverified', 'pending', 'verified', 'rejected');
create type public.assignment_role as enum ('manager', 'editor');
create type public.assignment_status as enum ('pending', 'active', 'revoked');
create type public.request_status as enum ('pending', 'approved', 'rejected', 'withdrawn');
create type public.catalog_mode as enum ('menu', 'products', 'services');
create type public.catalog_item_type as enum ('food', 'product', 'service');
create type public.availability_status as enum ('available', 'low_stock', 'out_of_stock');
create type public.dietary_type as enum ('veg', 'non-veg', 'egg');
create type public.operational_status as enum ('open', 'closed', 'busy', 'temporarily_closed', 'unknown');
create type public.announcement_type as enum ('notice', 'offer');
create type public.media_type as enum ('image');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  avatar_url text,
  role public.profile_role not null default 'student',
  account_status public.account_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);


create table public.campus_zones (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text,
  sort_order integer not null default 0 check (sort_order >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);


create table public.shop_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text,
  icon_key text,
  sort_order integer not null default 0 check (sort_order >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);


create table public.shops (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  short_description text,
  description text,
  shop_type public.shop_type not null,
  catalog_mode public.catalog_mode not null default 'menu',
  campus_zone_id uuid references public.campus_zones(id) on delete restrict,
  location_description text,
  latitude numeric(9,6) check (latitude between -90 and 90),
  longitude numeric(9,6) check (longitude between -180 and 180),
  contact_phone text,
  contact_email text,
  contact_note text,
  price_range public.price_range,
  publication_status public.publication_status not null default 'draft',
  verification_status public.verification_status not null default 'unverified',
  is_featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shops_coordinates_pair check ((latitude is null) = (longitude is null))
);
create index shops_zone_idx on public.shops(campus_zone_id);
create index shops_publication_idx on public.shops(publication_status, created_at desc);

create table public.shop_category_assignments (
  shop_id uuid not null references public.shops(id) on delete cascade,
  category_id uuid not null references public.shop_categories(id) on delete restrict,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (shop_id, category_id)
);
create index shop_category_assignments_category_idx on public.shop_category_assignments(category_id, shop_id);
create unique index shop_category_assignments_primary_idx on public.shop_category_assignments(shop_id) where is_primary;

create table public.shopkeeper_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  assignment_role public.assignment_role not null default 'editor',
  assignment_status public.assignment_status not null default 'pending',
  assigned_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, shop_id)
);
create index shopkeeper_assignments_shop_idx on public.shopkeeper_assignments(shop_id, assignment_status);
create index shopkeeper_assignments_assigner_idx on public.shopkeeper_assignments(assigned_by);

create table public.shopkeeper_access_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  shop_id uuid references public.shops(id) on delete restrict,
  proposed_shop_name text,
  message text,
  request_status public.request_status not null default 'pending',
  reviewed_by uuid references public.profiles(id) on delete restrict,
  reviewed_at timestamptz,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint access_request_target check ((shop_id is not null and proposed_shop_name is null) or (shop_id is null and proposed_shop_name is not null and length(btrim(proposed_shop_name)) > 0)),
  constraint access_request_review check ((request_status in ('pending','withdrawn') and reviewed_by is null and reviewed_at is null and rejection_reason is null) or (request_status = 'approved' and reviewed_by is not null and reviewed_at is not null and rejection_reason is null) or (request_status = 'rejected' and reviewed_by is not null and reviewed_at is not null and rejection_reason is not null and length(btrim(rejection_reason)) > 0)),
  check (reviewed_at is null or reviewed_at >= created_at)
);
create unique index access_requests_pending_shop_idx on public.shopkeeper_access_requests(requester_id, shop_id) where request_status = 'pending' and shop_id is not null;
create unique index access_requests_pending_name_idx on public.shopkeeper_access_requests(requester_id, lower(btrim(proposed_shop_name))) where request_status = 'pending' and shop_id is null;
create index access_requests_requester_idx on public.shopkeeper_access_requests(requester_id);
create index access_requests_shop_idx on public.shopkeeper_access_requests(shop_id);
create index access_requests_reviewer_idx on public.shopkeeper_access_requests(reviewed_by);
create index access_requests_status_idx on public.shopkeeper_access_requests(request_status, created_at);

create table public.catalog_categories (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  description text,
  sort_order integer not null default 0 check (sort_order >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, id)
);
create unique index catalog_categories_name_idx on public.catalog_categories(shop_id, lower(btrim(name)));

create table public.catalog_items (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  catalog_category_id uuid not null,
  name text not null check (length(btrim(name)) > 0),
  description text,
  item_type public.catalog_item_type not null,
  price numeric(12,2) check (price >= 0 and price <> 'NaN'::numeric),
  original_price numeric(12,2) check (original_price >= 0 and original_price <> 'NaN'::numeric),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  unit text,
  availability_status public.availability_status not null default 'available',
  dietary_type public.dietary_type,
  is_featured boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0 check (sort_order >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint catalog_items_category_fk foreign key (shop_id, catalog_category_id) references public.catalog_categories(shop_id, id) on delete no action,
  check (dietary_type is null or item_type = 'food'),
  check (original_price is null or (price is not null and original_price >= price))
);
create index catalog_items_category_idx on public.catalog_items(shop_id, catalog_category_id, sort_order);

create table public.shop_business_hours (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  is_closed boolean not null default false,
  opens_at time without time zone,
  closes_at time without time zone,
  closes_next_day boolean not null default false,
  sort_order integer not null default 0 check (sort_order >= 0),
  note text,
  occupied_week int8multirange generated always as (campus_private.weekly_span(day_of_week, is_closed, opens_at, closes_at, closes_next_day)) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((is_closed and opens_at is null and closes_at is null and not closes_next_day) or (not is_closed and opens_at is not null and closes_at is not null and opens_at < time '24:00' and closes_at < time '24:00' and ((not closes_next_day and closes_at > opens_at) or (closes_next_day and closes_at <= opens_at)))),
  constraint business_hours_no_overlap exclude using gist (shop_id with =, occupied_week with &&)
);
create index business_hours_day_idx on public.shop_business_hours(shop_id, day_of_week);

create table public.shop_hours_exceptions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  exception_date date not null check (isfinite(exception_date)),
  is_closed boolean not null default false,
  opens_at time without time zone,
  closes_at time without time zone,
  closes_next_day boolean not null default false,
  sort_order integer not null default 0 check (sort_order >= 0),
  reason text,
  occupied_dates tsrange generated always as (tsrange(
    exception_date + case when is_closed then time '00:00' else opens_at end,
    exception_date + case when is_closed then time '00:00' else closes_at end
      + case when is_closed or closes_next_day then interval '1 day' else interval '0 days' end, '[)')) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((is_closed and opens_at is null and closes_at is null and not closes_next_day) or (not is_closed and opens_at is not null and closes_at is not null and opens_at < time '24:00' and closes_at < time '24:00' and ((not closes_next_day and closes_at > opens_at) or (closes_next_day and closes_at <= opens_at)))),
  constraint hours_exceptions_no_overlap exclude using gist (shop_id with =, occupied_dates with &&)
);
create index hours_exceptions_date_idx on public.shop_hours_exceptions(shop_id, exception_date);

create table public.shop_live_status (
  shop_id uuid primary key references public.shops(id) on delete cascade,
  status public.operational_status not null default 'unknown',
  status_message text,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz,
  check (expires_at is null or expires_at > updated_at)
);
create index live_status_updater_idx on public.shop_live_status(updated_by);

create table public.shop_announcements (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  title text not null check (length(btrim(title)) > 0),
  content text not null check (length(btrim(content)) > 0),
  announcement_type public.announcement_type not null default 'notice',
  publication_status public.publication_status not null default 'draft',
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (expires_at is null or expires_at > starts_at)
);
create index shop_announcements_listing_idx on public.shop_announcements(shop_id, publication_status, starts_at desc);
create index shop_announcements_author_idx on public.shop_announcements(created_by);

create table public.shop_media (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  storage_bucket text not null check (length(btrim(storage_bucket)) > 0),
  storage_path text not null check (length(btrim(storage_path)) > 0),
  media_type public.media_type not null default 'image',
  alt_text text not null check (length(btrim(alt_text)) > 0),
  sort_order integer not null default 0 check (sort_order >= 0),
  is_cover boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (storage_bucket, storage_path),
  check (storage_path !~ '(^/|(^|/)\.\.(/|$)|://)')
);
create unique index shop_media_cover_idx on public.shop_media(shop_id) where is_cover;
create index shop_media_order_idx on public.shop_media(shop_id, sort_order);

-- Explicit grants override permissive Supabase defaults on these NEW objects only.
alter table public.profiles enable row level security;
alter table public.profiles force row level security;
revoke all on table public.profiles from public, anon, authenticated;
grant select, insert, update, delete on table public.profiles to service_role;
create trigger touch_updated_at before update on public.profiles
  for each row execute function campus_private.touch_updated_at();
alter table public.campus_zones enable row level security;
alter table public.campus_zones force row level security;
revoke all on table public.campus_zones from public, anon, authenticated;
grant select, insert, update, delete on table public.campus_zones to service_role;
create trigger touch_updated_at before update on public.campus_zones
  for each row execute function campus_private.touch_updated_at();
alter table public.shop_categories enable row level security;
alter table public.shop_categories force row level security;
revoke all on table public.shop_categories from public, anon, authenticated;
grant select, insert, update, delete on table public.shop_categories to service_role;
create trigger touch_updated_at before update on public.shop_categories
  for each row execute function campus_private.touch_updated_at();
alter table public.shops enable row level security;
alter table public.shops force row level security;
revoke all on table public.shops from public, anon, authenticated;
grant select, insert, update, delete on table public.shops to service_role;
create trigger touch_updated_at before update on public.shops
  for each row execute function campus_private.touch_updated_at();
alter table public.shop_category_assignments enable row level security;
alter table public.shop_category_assignments force row level security;
revoke all on table public.shop_category_assignments from public, anon, authenticated;
grant select, insert, update, delete on table public.shop_category_assignments to service_role;
alter table public.shopkeeper_assignments enable row level security;
alter table public.shopkeeper_assignments force row level security;
revoke all on table public.shopkeeper_assignments from public, anon, authenticated;
grant select, insert, update, delete on table public.shopkeeper_assignments to service_role;
create trigger touch_updated_at before update on public.shopkeeper_assignments
  for each row execute function campus_private.touch_updated_at();
alter table public.shopkeeper_access_requests enable row level security;
alter table public.shopkeeper_access_requests force row level security;
revoke all on table public.shopkeeper_access_requests from public, anon, authenticated;
grant select, insert, update, delete on table public.shopkeeper_access_requests to service_role;
create trigger touch_updated_at before update on public.shopkeeper_access_requests
  for each row execute function campus_private.touch_updated_at();
alter table public.catalog_categories enable row level security;
alter table public.catalog_categories force row level security;
revoke all on table public.catalog_categories from public, anon, authenticated;
grant select, insert, update, delete on table public.catalog_categories to service_role;
create trigger touch_updated_at before update on public.catalog_categories
  for each row execute function campus_private.touch_updated_at();
alter table public.catalog_items enable row level security;
alter table public.catalog_items force row level security;
revoke all on table public.catalog_items from public, anon, authenticated;
grant select, insert, update, delete on table public.catalog_items to service_role;
create trigger touch_updated_at before update on public.catalog_items
  for each row execute function campus_private.touch_updated_at();
alter table public.shop_business_hours enable row level security;
alter table public.shop_business_hours force row level security;
revoke all on table public.shop_business_hours from public, anon, authenticated;
grant select, insert, update, delete on table public.shop_business_hours to service_role;
create trigger touch_updated_at before update on public.shop_business_hours
  for each row execute function campus_private.touch_updated_at();
alter table public.shop_hours_exceptions enable row level security;
alter table public.shop_hours_exceptions force row level security;
revoke all on table public.shop_hours_exceptions from public, anon, authenticated;
grant select, insert, update, delete on table public.shop_hours_exceptions to service_role;
create trigger touch_updated_at before update on public.shop_hours_exceptions
  for each row execute function campus_private.touch_updated_at();
alter table public.shop_live_status enable row level security;
alter table public.shop_live_status force row level security;
revoke all on table public.shop_live_status from public, anon, authenticated;
grant select, insert, update, delete on table public.shop_live_status to service_role;
create trigger touch_updated_at before update on public.shop_live_status
  for each row execute function campus_private.touch_updated_at();
alter table public.shop_announcements enable row level security;
alter table public.shop_announcements force row level security;
revoke all on table public.shop_announcements from public, anon, authenticated;
grant select, insert, update, delete on table public.shop_announcements to service_role;
create trigger touch_updated_at before update on public.shop_announcements
  for each row execute function campus_private.touch_updated_at();
alter table public.shop_media enable row level security;
alter table public.shop_media force row level security;
revoke all on table public.shop_media from public, anon, authenticated;
grant select, insert, update, delete on table public.shop_media to service_role;
create trigger touch_updated_at before update on public.shop_media
  for each row execute function campus_private.touch_updated_at();

commit;

