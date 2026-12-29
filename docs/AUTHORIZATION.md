# Step 9 authorization foundation

Step 10's RLS policies and restricted grants are deployed; see [DATABASE_SECURITY.md](DATABASE_SECURITY.md).

## Trust boundary

Supabase Auth `getUser()` establishes identity. The database-controlled
`public.profiles` row establishes application role and account status.
`public.shopkeeper_assignments` establishes active, shop-specific authority.
`user_metadata`, URLs, request bodies and client-side state never grant privilege.
The SQL `current_authorization()` function derives its subject from `auth.uid()`;
it accepts no user ID. Its SECURITY DEFINER ownership is necessary because Step 7
forced RLS and revoked direct client table reads. It returns only own role/status
and active assignment shop IDs, assignment roles and publication state. It has a
fixed search path, fully qualified objects, no dynamic SQL and authenticated-only
EXECUTE. No direct table grant or RLS policy was added. Step 10 must account for
this function when designing comprehensive policies.

```mermaid
flowchart LR
  Request --> Auth[getUser validated identity]
  Auth --> RPC[current_authorization via auth.uid]
  RPC --> Profile[Database profile role and status]
  RPC --> Assignments[Active assignments]
  Profile --> Decision[Server permission decision]
  Assignments --> Decision
```

The role enum is student, contributor, shopkeeper, admin. Public visitor is not a
stored role. The status enum is active, suspended, disabled; no pending account
status exists. Missing profiles, invalid/unexpected data and lookup failures fail
closed. A valid Auth session alone is not authorization. Request-local React cache
deduplicates reads within a render only; later requests fetch current database state.
Every future API or Server Action must call a guard independently of layout/nav.

## Step 26 announcements and offers

`announcements:manage-assigned` authorizes an active shopkeeper only for an
actively assigned, nonarchived shop; `announcements:manage-any` is reserved for
active administrators. Server actions check the live authorization context, and
the database RPCs independently enforce active account and shop authority.
Anonymous/student direct writes are revoked. Announcement-item relationships
are same-shop composite foreign keys and are writable only inside the guarded
RPC transaction. The public Storage helper permits announcement image reads
only to an authorized manager or to visitors when the matching announcement is
published, visible in its time window, and owned by a public shop.

Administrator moderation actions require `content:moderate`, record the
moderator and private reason, and insert an audit event atomically. See
[ANNOUNCEMENTS_AND_OFFERS.md](ANNOUNCEMENTS_AND_OFFERS.md) for feature details
and [STEP_26_REPORT.md](STEP_26_REPORT.md) for verification status.

## Permission matrix

| Permission class | Student/contributor | Shopkeeper | Admin |
| --- | --- | --- | --- |
| Own account and request access | active only | active only | active only |
| Assigned shop operations | no | active assignment + nonarchived shop | global admin authority |
| Any-shop and moderation operations | no | no | active only |
| Admin access | no | no | active only |

`src/features/authorization/permissions.ts` enumerates permission identifiers.
These are authorization contracts, not completed business features. Shopkeepers
with no active assignment have no shop-management access. Pending requests,
pending/revoked assignments and archived shops do not authorize assigned updates.
Manager/editor both currently map to the same planned update permissions; future
operations may narrow editor capabilities. An admin has global shop authority.
Invalid or unassigned shop IDs fail closed.

```mermaid
flowchart TD
  ShopRequest --> Active{Account active?}
  Active -- no --> Deny
  Active -- yes --> Admin{Admin?}
  Admin -- yes --> Allow
  Admin -- no --> Keeper{Shopkeeper role?}
  Keeper -- no --> Deny
  Keeper -- yes --> Assignment{Active assignment for requested shop?}
  Assignment -- no --> Deny
  Assignment -- yes --> State{Shop not archived?}
  State -- yes --> Allow
  State -- no --> Deny
```

## Routes and launch gate

`/account` now requires an active profile because the new database function was
deployed and `AUTHORIZATION_CONTEXT_READY=true` in this local environment.
`/admin` and `/shopkeeper` have guarded placeholder pages. Anonymous visitors
redirect to login; authenticated users without permission see `/access-denied`.
No dashboard or mutation operation is implemented. Future shop-specific routes
must call `requireShopAccess(shopId)` at the page and operation boundary. Nav
entries appear only from server-resolved role/assignment data after activation.
They are UX, not security.

`20261220000300_authorization_context.sql` was approved and applied to the linked
project. Catalog checks confirmed owner postgres, SECURITY DEFINER, fixed search
path, authenticated-only EXECUTE, unchanged forced RLS and absent direct profile
reads for client roles. Remote types were regenerated and the RPC has a generated
signature. Docker was later available: `authorization_context.sql` and
`authorization_roles.sql` passed in an offline isolated PostgreSQL 17.12 container
after all three migrations. The latter invoked the RPC as `authenticated` and
tested pending/active/revoked assignments, metadata resistance, active admin,
suspension and direct self-promotion/self-assignment denial. Fixtures rolled back,
and the temporary container was removed. A live privileged-browser account was
not created or tested.

## Administrator bootstrap

No admin account is created by this step. After identifying a legitimate existing
Auth user unambiguously through a trusted administrative process, obtain explicit
user approval for a targeted profile-role update. Confirm the UUID and profile
belong to the intended user before changing exactly one row; verify the resulting
role and retain at least one trusted administrator. Never promote by email domain
or client metadata. Use MFA and a documented break-glass process in production.
No general role-update endpoint is exposed. Administrator demotion/status changes
must be separately authorized and avoid removing the last admin accidentally.

Shopkeeper onboarding later progresses from registered user to pending request,
trusted approval, active assignment and, where appropriate, trusted role update.
A request itself never grants management access. Revocation or suspension is
effective on the next independent server authorization read; no browser permission
cache or custom JWT role claim is used. Step 10 must enforce the same boundaries
at the database mutation level before real management features launch.

> **Step 16 Update**: Transactional approval, rejection, activated-invitation
> assignment, and revocation RPCs (`20261220000700_shopkeeper_approvals_and_assignments.sql`)
> now enforce manual verification, row-level `FOR UPDATE` locking, non-self
> review, and append-only accountability in `public.shopkeeper_admin_events`.
> `src/app/shopkeeper/layout.tsx` also requires at least one active, non-archived
> assignment so revoking a shopkeeper's last assignment immediately removes
> management access while keeping their ordinary `/account` intact. See
> [SHOPKEEPER_APPROVALS.md](SHOPKEEPER_APPROVALS.md).
>
> **Step 18 Update**: All `/admin/*` dashboard routes (`/admin`, `/admin/users`,
> `/admin/shops`, `/admin/activity`) enforce `requireRole("admin")` in layout,
> `requirePermission("admin:access")` per page, and `requireAdminAccessContext()`
> inside every server loader using the caller's RLS-scoped Supabase client
> (never `service_role`). All new Step 18 directories are strictly read-only —
> no general role-change, account-suspension, deletion, or password-modification
> endpoints are exposed, and revoked legacy Step 10 approval/assignment write
> paths remain closed. See [ADMIN_DASHBOARD.md](ADMIN_DASHBOARD.md).
>
> **Step 20 Update**: Migration `20261220000800_shop_management_and_audit.sql`
> closes un-audited shop write paths by revoking legacy `admin_set_shop_state`
> and direct `INSERT` on `public.shops`, routing all admin shop creation, edits,
> and lifecycle transitions (`verify`, `unverify`, `publish`, `unpublish`,
> `archive`, `restore`) through `SECURITY DEFINER` RPCs guarded by
> `campus_private.is_admin()` with append-only logging to `public.shop_admin_events`.
> Direct `UPDATE` grants on `public.shops` are narrowed strictly to
> shopkeeper-permitted business fields (excluding `slug`, `shop_type`,
> `catalog_mode`, `publication_status`, `verification_status`, and `is_featured`).
> See [STEP_20_REPORT.md](STEP_20_REPORT.md).
>
> **Step 21 Update**: Catalogue management routes (`/shopkeeper/shops/[shopId]/menu`
> guarded by `requireShopAccess(shopId)` and `/admin/shops/[shopId]/menu` guarded by
> `requirePermission("catalog:manage-any")`) and Server Actions (`src/features/catalog/catalog-actions.ts`)
> enforce `canManageShop(context, shopId, "catalog:manage-assigned")` plus RLS on
> `catalog_categories`, `catalog_items`, and `shop_media`. Migration
> `20261220000900_catalogue_management.sql` revokes `DELETE` and `UPDATE (shop_id)`
> on `catalog_categories` and `catalog_items`, guards category archiving against
> active items at the DB layer, and atomically records all active administrator
> catalogue category, item, and item-photo mutations in `public.shop_admin_events`
> via `AFTER` triggers (`campus_private.audit_admin_catalog_*`) with zero bypass
> paths. See [CATALOGUE_MANAGEMENT.md](CATALOGUE_MANAGEMENT.md)
> and [STEP_21_REPORT.md](STEP_21_REPORT.md).
>
> **Step 22 Update**: Dedicated pricing routes (`/shopkeeper/shops/[shopId]/pricing`
> guarded by `requireShopAccess(shopId)` and `/admin/shops/[shopId]/pricing` guarded
> by `requirePermission("catalog:manage-any")`) and Server Actions
> (`src/features/pricing/pricing-actions.ts`) enforce `canManageShop(context, shopId, "catalog:manage-assigned")`
> plus database-level `campus_private.manage_shop(target_shop)` inside
> `update_catalog_item_price` and `bulk_update_catalog_prices`. Migration
> `20261220001000_price_management_and_history.sql` protects `public.catalog_price_history`
> with `RLS` + `FORCE RLS`, `SELECT`-only access for authorized shop managers/admins,
> and zero client `INSERT`/`UPDATE`/`DELETE` privileges. Cross-shop items mixed
> into a bulk batch fail atomically (`42501`), archived shops/items block writes
> (`23514`), and active admin price edits are recorded atomically in both
> `catalog_price_history` and `shop_admin_events`. See [PRICE_MANAGEMENT.md](PRICE_MANAGEMENT.md)
> and [STEP_22_REPORT.md](STEP_22_REPORT.md).
>
> **Step 23 Update**: Opening hours routes (`/shopkeeper/shops/[shopId]/hours`
> guarded by `requireShopAccess(shopId)` and `/admin/shops/[shopId]/hours`
> guarded by `requirePermission("hours:manage-any")`) and Server Actions
> (`src/features/hours/hours-actions.ts`) enforce `canManageShop(context, shopId, "hours:manage-assigned")`
> plus database-level `campus_private.manage_shop(target_shop)` inside
> `replace_shop_weekly_hours`, `upsert_shop_hours_exception_range`, and
> `delete_shop_hours_exception_date`. Migration
> `20261220001100_opening_hours_management.sql` keeps `shops.schedule_updated_at`
> `SELECT`-only for clients, revokes `UPDATE (shop_id)` on `shop_business_hours`
> and `shop_hours_exceptions`, blocks schedule writes against `archived` shops
> across both RPCs and direct API calls (`23514`), and atomically records all
> active administrator schedule mutations in `public.shop_admin_events`
> (`event_type = 'schedule_updated'`). See [OPENING_HOURS_MANAGEMENT.md](OPENING_HOURS_MANAGEMENT.md)
> and [STEP_23_REPORT.md](STEP_23_REPORT.md).
>
> **Step 24 Update**: Live status routes (`/shopkeeper/shops/[shopId]/status`
> guarded by `requireShopAccess(shopId)` and `/admin/shops/[shopId]/status`
> guarded by `requirePermission("status:manage-any")`) and Server Actions
> (`src/features/status/status-actions.ts`) enforce `canManageShop(context, shopId, "status:manage-assigned")`
> plus database-level `campus_private.manage_shop(target_shop)` inside
> `set_shop_live_status` and `clear_shop_live_status`. Migration
> `20261220001200_live_status_management.sql` protects `public.shop_status_history`
> with `RLS` + `FORCE RLS`, `SELECT`-only access for authorized shop managers/admins,
> and zero client write privileges; blocks timestamp/actor forgery (`42501`),
> indefinite or `> 72h` manual overrides (`23514`), and archived-shop status edits
> (`23514`); and atomically logs active administrator status updates into
> `public.shop_admin_events` (`event_type = 'status_updated'`). See
> [LIVE_STATUS_MANAGEMENT.md](LIVE_STATUS_MANAGEMENT.md) and
> [STEP_24_REPORT.md](STEP_24_REPORT.md).
>
> **Step 25 Update**: Item availability routes (`/shopkeeper/shops/[shopId]/availability`
> guarded by `requireShopAccess(shopId)` and `/admin/shops/[shopId]/availability`
> guarded by `requirePermission("catalog:manage-any")`) and Server Actions
> (`src/features/availability/availability-actions.ts`) enforce
> `canManageShop(context, shopId, "catalog:manage-assigned")` plus database-level
> `campus_private.manage_shop(target_shop)` inside `update_catalog_item_availability`
> and `bulk_update_catalog_availability`. Migration
> `20261220001300_item_availability_management.sql` protects
> `public.catalog_availability_history` with `RLS` + `FORCE RLS`, `SELECT`-only
> access for authorized shop managers/admins, and zero client write privileges;
> blocks `availability_updated_at`/`availability_updated_by` forgery (`42501`),
> cross-shop bulk batches (`42501`), archived shop/item availability writes
> (`23514`), and atomically logs active administrator availability updates into
> `public.shop_admin_events` (`event_type = 'availability_updated'`). See
> [ITEM_AVAILABILITY_MANAGEMENT.md](ITEM_AVAILABILITY_MANAGEMENT.md) and
> [STEP_25_REPORT.md](STEP_25_REPORT.md).
>
> **Step 26 update:** `20261220001400_announcements_and_offers.sql` enforces
> `campus_private.manage_shop` across announcement/offer CRUD, private image
> attachment, and transitions, restricts `moderate_unpublish`/`moderate_archive`
> strictly to `campus_private.is_admin()` with atomic `shop_admin_events`
> auditing, excludes private moderation and actor columns from `anon` `SELECT`
> grants, and revokes legacy `admin_set_announcement_state`.
>
> **Step 27 update:** `20261220001500_realtime_broadcast_foundation.sql` enforces
> read-only Realtime channel authorization on `realtime.messages` (`SELECT` only,
> zero client `INSERT` policies): `public:campus` and published-only
> `public:shop:<uuid>` for `anon`/`authenticated`; `manage:shop:<uuid>` gated by
> `campus_private.manage_shop`; `manage:user:<uid>` gated by `(select auth.uid())`
> and `campus_private.active_role()`; and `manage:admin` gated by
> `campus_private.is_admin()`. Live assignment revocation or account suspension
> emits a private `permissions` signal and triggers `/api/realtime/session-check`
> to tear down unauthorized subscriptions immediately. See
> [REALTIME_ARCHITECTURE.md](REALTIME_ARCHITECTURE.md) and
> [STEP_27_REPORT.md](STEP_27_REPORT.md).
