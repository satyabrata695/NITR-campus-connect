# Step 7 database foundation

Step 11 local draft extends `shop_media` with a same-shop catalogue-item
reference and `profiles` with an owner-scoped avatar path. These changes are
**not deployed**; see [STORAGE_ARCHITECTURE.md](STORAGE_ARCHITECTURE.md).

Step 10's deployed policy design is documented in [DATABASE_SECURITY.md](DATABASE_SECURITY.md).

## Status and scope

The source of truth is `supabase/migrations/20261220000100_campus_foundation.sql`.
It creates 14 empty tables. No authentication workflow, auth-user trigger, public
policy, upload bucket, Realtime publication, dashboard, seed, order or payment
is included. Existing frontend sample data and designs remain unchanged.

The migration was manually applied remotely and its migration history reconciled.
It and the rollback-only tests subsequently passed in isolated PostgreSQL 17.12.
Remote public-schema types were CLI-generated and compared with the original manual
definitions: all 14 tables and 16 enums match. `src/types/database.generated.ts`
holds the generated contract; `database.ts` is the stable application import boundary.
See STEP_7_REPORT.md for verification evidence and limitations. Do not reapply Step 7.

## Architecture and relationships

UUIDs identify entities. Profiles reuse `auth.users.id`; other entity IDs default
to `gen_random_uuid()`. Join-table identity is composite; live status uses
`shop_id` as its primary key. Absolute timestamps use `timestamptz`; weekly
opening times use local `time without time zone`. All business schedules are
interpreted in **Asia/Kolkata**. This is a single-campus convention, not a server
timezone setting.

| Table | Purpose and principal relationship |
| --- | --- |
| profiles | Optional one-to-one application profile for an Auth user; student is the default role |
| campus_zones | Extensible zone records; one zone can contain many shops |
| shop_categories | Extensible directory taxonomy |
| shops | Published business identity, optional location/contact, separate verification and publication state |
| shop_category_assignments | Many-to-many category membership; at most one primary category per shop |
| shopkeeper_assignments | Many-to-many profile/shop management assignments, with explicit status and scope |
| shopkeeper_access_requests | Private requests for an existing shop or a proposed unlisted shop |
| catalog_categories | Shop-owned menu/product/service groupings |
| catalog_items | Shop-owned priced items; composite foreign key keeps category and shop consistent |
| shop_business_hours | Weekly opening sessions or explicit closed-day records |
| shop_hours_exceptions | Dated replacement sessions or explicit whole-day closures |
| shop_live_status | Optional one-to-one current manual status override |
| shop_announcements | Shop-owned notices/offers with publication state, schedule, moderation metadata, and validity window |
| shop_announcement_items | Same-shop announcement/offer links to catalogue items and optional per-item promotional prices |
| shop_media | Shop-owned storage references, gallery ordering and optional unique cover |

```mermaid
erDiagram
  AUTH_USERS ||--o| PROFILES : has
  CAMPUS_ZONES o|--o{ SHOPS : locates
  SHOPS ||--o{ SHOP_CATEGORY_ASSIGNMENTS : has
  SHOP_CATEGORIES ||--o{ SHOP_CATEGORY_ASSIGNMENTS : classifies
  PROFILES ||--o{ SHOPKEEPER_ASSIGNMENTS : assigned
  SHOPS ||--o{ SHOPKEEPER_ASSIGNMENTS : managed
  PROFILES ||--o{ SHOPKEEPER_ACCESS_REQUESTS : requests
  SHOPS o|--o{ SHOPKEEPER_ACCESS_REQUESTS : target
  SHOPS ||--o{ CATALOG_CATEGORIES : contains
  SHOPS ||--o{ CATALOG_ITEMS : owns
  CATALOG_CATEGORIES ||--o{ CATALOG_ITEMS : groups
  SHOPS ||--o{ SHOP_BUSINESS_HOURS : schedules
  SHOPS ||--o{ SHOP_HOURS_EXCEPTIONS : overrides
  SHOPS ||--o| SHOP_LIVE_STATUS : reports
  SHOPS ||--o{ SHOP_ANNOUNCEMENTS : publishes
  SHOP_ANNOUNCEMENTS ||--o{ SHOP_ANNOUNCEMENT_ITEMS : includes
  CATALOG_ITEMS ||--o{ SHOP_ANNOUNCEMENT_ITEMS : promoted
  SHOPS ||--o{ SHOP_MEDIA : illustrates
```

Reviewer, assigner, announcement author and live-status updater fields also refer
to profiles. These references record attribution; they do not confer authority.

## Important constraints and design decisions

- Names/titles/content required by their entities reject blank strings. Slugs
  are unique, lowercase, hyphen-separated identifiers.
- Latitude and longitude must both be null or both be present, with valid bounds.
  No real campus zones, coordinates, shops or users are seeded.
- Shop publication (draft/published/archived), verification, and operational
  status are independent. Price range is optional; ratings, starting prices,
  and current schedule-derived status are not redundantly stored.
- Catalogue prices use `numeric(12,2)`, reject negatives and NaN, and allow null
  for enquiry pricing. Currency is an uppercase three-letter code defaulting to
  INR; the database does not validate membership in an external currency registry.
  Optional original price must be at least the current non-null price.
- Dietary labels apply only to food items. Category membership is required and
  enforced through `(shop_id, catalog_category_id)` referencing
  `catalog_categories(shop_id, id)`.
- Each user/shop assignment is unique. Revocation changes its status; a future
  audit-history module can record transitions. A global shopkeeper role does
  not grant access to any shop.
- Requests have exactly one target: existing shop OR nonblank proposed name.
  Pending/withdrawn requests have no review metadata; approved requests need a
  reviewer/time; rejected requests also need a nonblank reason. Review time
  cannot precede creation. Partial unique indexes prevent duplicate pending
  requests per requester/shop or normalized proposed name.
  These checks enforce state consistency, not approval authorization or a
  state-transition workflow.
- One live-status record is allowed per shop; expiry, if supplied, must be after
  its update timestamp. Status updates refresh `updated_at`; updating an expired
  override requires clearing or renewing its expiry.
- Announcements require expiry after start. No expiry means indefinite validity.
- Storage references include bucket plus path, not binaries or signed URLs.
  Bucket/path pairs are unique; absolute paths, parent traversal segments and
  URL-shaped paths are rejected. Alt text is required. One cover per shop is
  enforced with a partial unique index. No Storage foreign key or bucket is
  created until Step 11.
- A private invoker-rights trigger refreshes `updated_at` with `clock_timestamp()`
  on updates. No SECURITY DEFINER function is added. Creation timestamps are
  defaults, not an immutable audit log; privileged database writers remain trusted.

## Business hours and exceptions

Sunday is 0 and Saturday is 6 (PostgreSQL DOW). Each opening session is a row.
Multiple nonoverlapping sessions on the same day are supported. An explicit
closed row has `is_closed=true`, null times, and `closes_next_day=false`.
No row means **unknown**, not closed.

For open rows, both times are required. A same-day session closes after it opens.
An overnight session closes the next day at or before the opening clock time;
equal times with the next-day flag represent exactly 24 hours. Durations over
24 hours and zero-length same-day sessions are forbidden. Use 00:00 next day
instead of 24:00.

Generated `occupied_week` values are half-open microsecond ranges within a week.
Saturday-to-Sunday sessions split at the week boundary into a multirange.
A GiST exclusion constraint compares shop identity and overlap. It rejects
duplicates, intersecting sessions, and closed/open contradictions, including
cross-day and cross-week conflicts, under concurrent writes. Adjacent sessions
are allowed. A confirmed closed day prohibits carryover from the previous day:
shorten that prior session if necessary.

Exceptions use local dates and generated `tsrange` values. A closed exception
occupies its whole date. Multiple disjoint special sessions are allowed; overlaps,
duplicates and conflicting next-day closures are rejected across dates.
Regular and exceptional schedules are stored separately: an exception is allowed
to intentionally contradict regular hours. The consumer resolves precedence.

The exclusion approach uses PostgreSQL's native range/multirange indexes and
`btree_gist`; see the [PostgreSQL 15 range documentation](https://www.postgresql.org/docs/15/rangetypes.html).
Target PostgreSQL 14 or later. The extension must be installed in `extensions`
or `public`, which are on the migration's controlled local search path. Stop
and reconcile the environment if it is installed elsewhere.

### Future operational status evaluation (not implemented here)

1. An active manual override wins if status is not unknown and expiry is absent
   or later than the evaluation instant. A null expiry is deliberately indefinite;
   a future management UI should normally require an explicit short expiry.
2. Otherwise use dated exceptions for the local date, including carryover from
   a previous date's exception. An explicit exception on the current date
   replaces all regular intervals on that date, including regular carryover.
   Clip regular intervals at date boundaries before applying replacements.
3. With no applicable exception, use regular sessions including previous-day
   overnight carryover. A known day's gaps are closed; missing schedule data
   must remain unknown outside any known active carryover.
4. Busy is a manual operational label; it must not be inferred from opening hours.

Expired records remain stored but must be ignored. Publication remains a separate
visibility gate. Steps 10/12 must implement and test the consumer and policy logic.

## Deletion and indexing

Auth-user deletion cascades to its profile. Owned assignments and requests cascade
from a deleted requesting profile. Reviewer references use RESTRICT so review
history cannot silently lose required attribution; a reviewed profile can therefore
block Auth deletion until an explicit retention/anonymization workflow is designed.
Optional assigner/author/updater references use SET NULL.

Hard-deleting a shop cascades to its owned catalogues, assignments, hours, status,
announcements and media. Requests referencing that shop use RESTRICT to retain
request history. Prefer archival for real listings. Categories and zones use
RESTRICT when referenced. Catalogue category deletion uses NO ACTION and fails
while items remain, while permitting statement-level cascading shop deletion.
Reassign or remove items explicitly before deleting a category.

Primary and unique constraints already supply indexes for UUIDs, slugs, and
assignment pairs. Additional indexes cover reverse category membership, zone
foreign keys, publication/creation order, shop/status assignments, request
requester/shop/reviewer/queue lookups, catalogues by category/order, hours by
shop/day/date, announcements by shop/status/start, optional actor FKs, and media
gallery order. Exclusion constraints supply their own GiST indexes. No speculative
full-text, geospatial or inventory index is added.

## Security boundary

Every new public table has ENABLE and FORCE ROW LEVEL SECURITY, no policies, and
all privileges revoked from PUBLIC, anon and authenticated. This blocks both
reads and writes now, including profile roles, account status, access requests and
approvals. There is no self-registration trigger or role mutation endpoint.

The migration grants only SELECT/INSERT/UPDATE/DELETE to service_role on its new
tables. Supabase service_role bypasses RLS; its key remains server-only and is
not needed by the public frontend. It must never be used as a shortcut for public
reads. Database owners/superusers and bypass-RLS roles are trusted administrators.

Helper functions live in `campus_private`, outside the public API schema, use a
fixed pg_catalog search path, and are invoker-rights. Public execution is revoked.
Only service_role receives schema usage and execution of the generated-hours
helper. No existing tables, policies, grants or project-wide default privileges
are modified. Future tables must receive their own explicit protection.

Steps 8–10 still need identity provisioning, protected role updates, active-account
checks, approval authorization, per-shop assignment checks and least-privilege
public/owner/admin policies. Do not merely grant all profile columns and add an
own-row policy: that would permit users to change privileged fields.

## Frontend compatibility and deliberate differences

- Existing frontend IDs and category/zone unions describe illustrative sample data.
  SQL uses UUIDs and editable category/zone tables; sample IDs cannot be inserted
  directly. No category or location is presented as verified.
- Shop-type, price-range, dietary and availability enum values match current
  TypeScript spelling, including hyphens. The existing contributor profile role
  is preserved; visitor is never persisted.
- Category membership is many-to-many. Added `is_primary` permits the current
  single-category display; at most one primary is enforced. Choosing at least
  one primary before publication is a future publishing-validation requirement.
- Added `catalog_mode`, `contact_note`, `original_price`, weekly `note`,
  exception `sort_order` and `storage_bucket` preserve current display needs or
  disambiguate references.
- Added weekly `is_closed` distinguishes closed from unknown without another
  table. Generated occupied ranges exist solely to enforce overlap constraints.
- `shopkeeper_access_requests`, `catalog_*`, `shop_business_hours` and
  `shop_announcements` supersede the preliminary menu-only/request names in the
  original architecture.
- Display labels, hours strings, newness, starting price, offerings previews and
  last-updated labels should be derived in the Step 12 adapter. Reviews/ratings
  stay absent until backed by verified review data. No item-image table is added;
  item media can be added with a later storage migration.
- Nullable prices and unknown/busy/temporarily_closed statuses require explicit
  frontend adaptation in Step 12. Do not silently convert null prices to zero,
  or unknown operational status to closed. Current frontend
  temporarily_unavailable can map from temporarily_closed.
- Existing clients already use `Database`; replacing the placeholder supplies
  typed tables without changing runtime data access. Types include Row/Insert/
  Update, enum values, public FK relationship metadata, and generated columns
  excluded from writes. PostgreSQL numeric maps to number as in Supabase
  generated types; keep exact monetary calculation on the database side.

## Safe migration and verification workflow

1. Confirm the project reference in the dashboard and obtain explicit permission
   before any remote schema write. Back up valuable data under the project's
   existing backup process. Do not use reset or delete migration history.
2. Use an installed Supabase CLI. If no config exists, initialize local configuration
   with `npx supabase init`; preserve existing files. Start Docker, then
   `npx supabase start` and `npx supabase migration up --local` in a fresh,
   isolated local project. This applies pending migrations without resetting data.
3. Run `supabase/preflight.sql` against the intended database using its SQL editor
   or an authenticated psql connection. Review existing objects, enum names,
   private schema, extension location, role flags and grants. If migration history
   exists, inspect it too. This migration intentionally fails on conflicting
   object names instead of silently adopting an unknown schema.
4. Run `supabase/tests/campus_foundation.sql` only against an isolated test
   database, as an owner with permission to create transactional Auth fixtures
   and SET ROLE. Example using an already configured libpq service (no password
   in command history):
   ```powershell
   $env:PGSERVICE = "nitr-local"
   psql -X -v ON_ERROR_STOP=1 -f supabase/preflight.sql
   psql -X -v ON_ERROR_STOP=1 -f supabase/tests/campus_foundation.sql
   ```
   The test uses BEGIN/ROLLBACK and leaves no accounts or fixtures. If execution
   aborts inside an interactive session, issue ROLLBACK. Do not run against
   production; role/grant assertions assume the Step 7 default-deny state.
5. For an authorized, confirmed remote target:
   ```powershell
   npx supabase login
   npx supabase link --project-ref <confirmed-project-ref>
   npx supabase migration list --linked
   npx supabase db push --dry-run
   ```
   Stop for any unknown history, object conflict or unexpected pending migration.
   After review and authorization, apply with `npx supabase db push`. The initial
   migration is transactional and non-destructive; it does not use DROP or seed
   production data. Never mark it applied unless it actually succeeded.
6. Generate types to a **temporary** file, check that generation succeeded and
   review the diff before replacing `src/types/database.generated.ts`:
   ```powershell
   npx supabase gen types typescript --remote --schema public > database.generated.tmp
   if ($LASTEXITCODE -ne 0) { throw "Type generation failed; preserve existing types." }
   ```
   Compare the output with the current generated types; preserve application aliases
   separately. Do not redirect failed generator output over the current types.
7. Run `npm run typecheck`, `npm run lint`, `npm run build`, then verify existing
   routes and `/api/health/supabase`. The health endpoint validates Auth
   reachability/key acceptance only; it does not validate tables, RLS or migrations.

## Extensibility and limitations

Future reviews, favourites, recently viewed entries, reports and notifications can
reference profiles and shops. Crowd observations and price-history records can
reference shop or catalogue IDs with their own timestamps. Campus facilities,
events, lost-and-found and marketplace listings should remain separate domain
tables. Future orders must snapshot purchased prices/items and retain appropriate
history rather than depend on mutable catalogue values. None is created now.

Local SQL behavior, remote schema catalogs and generated types have been checked.
Simultaneous-session exclusion behavior and deployed API permission integration
have not been independently exercised. Storage existence, phone/email
validation, assignment authority and request transitions require their later
workflows. Application HTTP checks are not interactive browser or visual testing.

## Step 20 schema additions (`20261220000800_shop_management_and_audit.sql`)

- **`public.shops.nearby_landmark`**: Nullable `text` (`<= 160` trimmed characters) for campus landmarks alongside `location_description`.
- **`public.shop_admin_events`**: Private append-only administrative shop audit log (`RLS` + `FORCE RLS`, admin-only `SELECT`, zero direct client writes) recording `shop_created`, `shop_updated`, `shop_verified`, `shop_unverified`, `shop_published`, `shop_unpublished`, `shop_archived`, and `shop_restored`.
- **Canonical categories**: Seeds 8 active `public.shop_categories` taxonomy records (`ON CONFLICT (slug) DO NOTHING`) with zero fictional shops.
- **Audited RPCs & bypass closure**: Revokes legacy `admin_set_shop_state` and direct `INSERT` on `public.shops`; narrows direct `UPDATE` grants on `public.shops` strictly to shopkeeper-permitted business fields; introduces `campus_private.resolve_unique_shop_slug`, `admin_create_shop`, `admin_update_shop`, and `admin_transition_shop_lifecycle`.
- **Controlled permanent deletion**: Unrestricted permanent deletion is intentionally excluded from the application UI to preserve assignments, menus, media, and audit trails; archiving + safe restore-to-draft is the standard operational lifecycle. See [STEP_20_REPORT.md](STEP_20_REPORT.md).

## Step 21 schema additions (`20261220000900_catalogue_management.sql`)

- **`public.dietary_type`**: Extended enum with `'vegan'` (alongside `'veg'`, `'non-veg'`, `'egg'`), still restricted to `item_type = 'food'` by `catalog_items` check constraint.
- **`public.catalog_items.is_archived`**: Non-null `boolean` (`default false`) with `check (not (is_active and is_archived))` distinguishing Active (`is_active=true, is_archived=false`), Draft (`is_active=false, is_archived=false`), and Archived (`is_active=false, is_archived=true`) while preserving all existing Step 10/11/12 `is_active = true` public & Storage RLS policies unchanged.
- **Unrestricted delete closure**: Revoked `DELETE` grants and dropped delete policies on both `public.catalog_categories` and `public.catalog_items` for `authenticated`.
- **Category archive & `shop_id` immutability guards**: Narrowed `UPDATE` column grants to exclude `shop_id` on both `catalog_categories` and `catalog_items`; `catalog_categories_prevent_archive_with_active_items` blocks archiving any category containing active items (`23514`) and cross-shop moves, and `catalog_items_prevent_shop_change` enforces item `shop_id` immutability (`23514`).
- **Atomic DB-level admin catalogue auditing**: Extended `shop_admin_events_event_type_check` with `'catalog_updated'` and added three `AFTER` `SECURITY DEFINER` triggers (`catalog_categories_audit_admin_mutation`, `catalog_items_audit_admin_mutation`, `shop_media_item_audit_admin_mutation`) so every active administrator mutation on categories, items, or item photographs is recorded atomically inside the same PostgreSQL transaction with zero bypass paths. See [CATALOGUE_MANAGEMENT.md](CATALOGUE_MANAGEMENT.md) and [STEP_21_REPORT.md](STEP_21_REPORT.md).

## Step 22 schema additions (`20261220001000_price_management_and_history.sql`)

- **`public.catalog_items.price_updated_at`**: Nullable `timestamptz` stamped automatically by `BEFORE INSERT OR UPDATE` trigger `catalog_items_stamp_price_updated_at` only when price, discount, or unit is confirmed/changed (never fabricated for pre-existing items).
- **Tightened discount constraint (`catalog_items_valid_discount_check`)**: Requires `original_price is null or (price is not null and price > 0 and original_price > price)`, cleanly separating Free items (`price = 0, original_price = null`), Price-on-enquiry items (`null, null`), and valid discounts (`0 < price < original_price`).
- **`public.catalog_price_history` (18th public table)**: Private append-only price audit trail with `RLS` + `FORCE RLS`, `SELECT`-only grant for `authenticated` under `campus_private.manage_shop(shop_id)`, and zero client `INSERT`/`UPDATE`/`DELETE` privileges. Populated atomically by `AFTER INSERT OR UPDATE` trigger `catalog_items_record_price_history` across single RPC, bulk RPC, catalogue editor, and direct authorized PostgREST updates.
- **Transactional pricing RPCs**: `public.update_catalog_item_price` and `public.bulk_update_catalog_prices` (`SECURITY DEFINER`, `owner to postgres`, `set search_path = pg_catalog`, `authenticated`-only `EXECUTE`) enforce `campus_private.manage_shop`, deterministic `FOR UPDATE` locking, optimistic concurrency (`40001`), exact `numeric(12,2)` arithmetic, and full atomic rollback on any invalid or cross-shop item. Admin price changes also fire Step 21's `catalog_items_audit_admin_mutation` trigger into `public.shop_admin_events` inside the same transaction. See [PRICE_MANAGEMENT.md](PRICE_MANAGEMENT.md) and [STEP_22_REPORT.md](STEP_22_REPORT.md).

## Step 23 schema additions (`20261220001100_opening_hours_management.sql`)

- **`public.shops.schedule_updated_at`**: Nullable server-managed `timestamptz` (`SELECT`-only for `anon`/`authenticated`; zero client `INSERT`/`UPDATE` privileges) stamped atomically on schedule updates and used as the optimistic concurrency guard token (`40001`).
- **Hardened schedule grants & triggers**: Reuses existing `public.shop_business_hours`, `public.shop_hours_exceptions`, `campus_private.weekly_span`, and GiST exclusion constraints (`business_hours_no_overlap`, `hours_exceptions_no_overlap`); narrows `UPDATE` column grants to exclude `shop_id`; adds length checks on `note` (`<= 160`) and `reason` (`<= 200`); adds `campus_private.guard_shop_schedule_write()` (blocking `shop_id` reparenting and writes against `archived` shops with `23514`) and `campus_private.after_shop_schedule_mutation()` (stamping `schedule_updated_at` and logging direct admin API writes into `public.shop_admin_events` with `event_type = 'schedule_updated'`).
- **Transactional schedule RPCs**: `public.replace_shop_weekly_hours`, `public.upsert_shop_hours_exception_range`, and `public.delete_shop_hours_exception_date` (`SECURITY DEFINER`, `owner to postgres`, `set search_path = pg_catalog`, `authenticated`-only `EXECUTE`, `anon` denied) enforce `campus_private.manage_shop`, row-level `FOR UPDATE` locking, optimistic concurrency (`40001`), GiST overlap rollback (`23P01`), multi-day exception conflict controls, and atomic administrator audit logging. See [OPENING_HOURS_MANAGEMENT.md](OPENING_HOURS_MANAGEMENT.md) and [STEP_23_REPORT.md](STEP_23_REPORT.md).

## Step 24 schema additions (`20261220001200_live_status_management.sql`)

- **`public.shop_status_history` (19th public table)**: Private append-only status audit trail with `RLS` + `FORCE RLS`, `SELECT`-only grant for `authenticated` governed by `campus_private.manage_shop(shop_id)`, and zero client `INSERT`/`UPDATE`/`DELETE` privileges. Indexed on `(shop_id, created_at desc)`.
- **Hardened `public.shop_live_status` constraints, grants & triggers**: Adds `shop_live_status_message_length_check` (`<= 160` trimmed chars); re-asserts least-privileged `INSERT (shop_id, status, status_message, expires_at)` and `UPDATE (status, status_message, expires_at)` grants (preventing client forgery of `updated_at`, `updated_by`, `created_at`, or `shop_id`); adds `BEFORE` guard trigger `shop_live_status_01_guard_write` (blocking `shop_id` reparenting and `archived` shop writes with `23514`, unconditionally stamping `updated_by`/`updated_at` for authenticated callers, and enforcing non-null future `expires_at <= now + 72 hours` for active manual overrides); adds `AFTER` trigger `shop_live_status_after_mutation` recording every real transition atomically into `public.shop_status_history` and active administrator mutations into `public.shop_admin_events` (`event_type = 'status_updated'`).
- **Transactional live-status RPCs**: `public.set_shop_live_status` and `public.clear_shop_live_status` (`SECURITY DEFINER`, `owner to postgres`, `set search_path = pg_catalog`, `authenticated`-only `EXECUTE`, `anon` denied) enforce `campus_private.manage_shop`, row-level `FOR UPDATE` locking, 5-minute minimum to 72-hour maximum override duration, and optimistic concurrency (`40001`). See [LIVE_STATUS_MANAGEMENT.md](LIVE_STATUS_MANAGEMENT.md) and [STEP_24_REPORT.md](STEP_24_REPORT.md).

## Step 25 schema additions (`20261220001300_item_availability_management.sql`)

- **`public.availability_status` enum & `public.catalog_items` columns**: Extends `public.availability_status` with `'temporarily_unavailable'` and `'unknown'`; adds `availability_message` (`<= 160` trimmed chars), `expected_restock_at`, and server-managed `SELECT`-only `availability_updated_at` & `availability_updated_by` on `public.catalog_items` (preventing client forgery of timestamps or actors).
- **`public.catalog_availability_history` (20th public table)**: Private append-only availability audit trail with `RLS` + `FORCE RLS`, `SELECT`-only grant for `authenticated` governed by `campus_private.manage_shop(shop_id)`, and zero client `INSERT`/`UPDATE`/`DELETE` privileges. Indexed on `(shop_id, created_at desc)` and `(catalog_item_id, created_at desc)`.
- **Atomic triggers & administrator auditing**: Adds `catalog_items_02_guard_availability` (blocking archived shop/item availability writes with `23514`, validating future `<= 30 days` restock bounds, clearing restock on `'available'`/`'unknown'`, and stamping `availability_updated_at`/`availability_updated_by`), `catalog_items_record_availability_history` (appending every authenticated transition across RPCs, bulk updates, catalogue edits, and direct PostgREST writes), and upgrades `audit_admin_catalog_item()` to record active admin availability changes into `public.shop_admin_events` with `event_type = 'availability_updated'`.
- **Transactional availability RPCs**: `public.update_catalog_item_availability` and `public.bulk_update_catalog_availability` (`SECURITY DEFINER`, `owner to postgres`, `set search_path = pg_catalog`, `authenticated`-only `EXECUTE`, `anon` denied) enforce `campus_private.manage_shop`, deterministic `FOR UPDATE` locking, cross-shop rejection (`42501`), archived-item rejection (`23514`), optimistic concurrency (`40001`), and full atomic rollback. See [ITEM_AVAILABILITY_MANAGEMENT.md](ITEM_AVAILABILITY_MANAGEMENT.md) and [STEP_25_REPORT.md](STEP_25_REPORT.md).

## Step 26 schema additions (`20261220001400_announcements_and_offers.sql`)

- **`public.shop_announcement_items` (21st public table)**: Links announcements and offers to same-shop catalogue items via composite FKs, with optional per-item `promo_price`, `RLS` + `FORCE RLS`, `SELECT`-only for `anon`/`authenticated`, and zero client write grants.
- **Extended `public.shop_announcements`**: Adds `category` (9 content types), `is_pinned`, `show_upcoming_publicly`, `discount_type`, `discount_value`, `promo_badge`, `image_storage_path`, `image_alt_text`, `published_at`, `updated_by`, and private admin moderation fields (`moderation_note`, `moderated_by`, `moderated_at`, excluded from `anon` column grants). Revokes direct client writes and legacy `admin_set_announcement_state`; adds transactional RPCs `save_shop_announcement`, `transition_shop_announcement`, and `set_shop_announcement_image`, overlap guard (`23P01`), `shop_admin_events` moderation event types, and scoped `campus_private.can_read_image` support. See [ANNOUNCEMENTS_AND_OFFERS.md](ANNOUNCEMENTS_AND_OFFERS.md) and [STEP_26_REPORT.md](STEP_26_REPORT.md).

## Step 27 schema additions (`20261220001500_realtime_broadcast_foundation.sql` — local, pending production approval)

- **No new public tables (retains 21/21 `RLS` + `FORCE RLS` public tables)** and **zero tables added to `supabase_realtime` publication**.
- **Monotonic sequence & private emitters**: Adds `campus_private.realtime_event_seq`, `campus_private.emit_realtime_invalidation`, `campus_private.emit_shop_invalidation`, and 11 `AFTER` triggers across `shops`, `shop_category_assignments`, `shop_live_status`, `shop_business_hours`, `shop_hours_exceptions`, `catalog_categories`, `catalog_items`, `shop_media`, `shop_announcements`, `shop_announcement_items`, `profiles`, and `shopkeeper_assignments`. All emit minimal sanitized 5-key invalidation envelopes via `realtime.send(..., private => true)` with transaction-scoped deduplication (`set_config(..., true)`).
- **`realtime.messages` RLS policies (`SELECT`-only, zero client `INSERT`)**: Adds `campus_rt_public_read`, `campus_rt_manage_shop_read`, `campus_rt_manage_user_read`, and `campus_rt_manage_admin_read`. See [REALTIME_ARCHITECTURE.md](REALTIME_ARCHITECTURE.md) and [STEP_27_REPORT.md](STEP_27_REPORT.md).
