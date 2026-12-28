# Step 25 Implementation & Verification Report — Item Availability and Sold-Out Management

- **Date:** 2026-12-28 (IST)
- **Repository:** `https://github.com/satyabrata695/NITR-campus-connect.git` (`main`, feature commit `127d44e`)
- **Production Supabase Project:** `ngfnzvtzlwimpspfsjzi` (**15/15 migrations synchronized**)
- **Production Vercel Deployment:** `https://campus-connect-teal-eta.vercel.app` (live verified on `127d44e`)
- **Status:** **Implemented, locally verified, migrated to production, deployed to Vercel, and live-verified.**

---

## 1. Summary of Implemented Capabilities

### 1.1 Database Migration (`supabase/migrations/20261220001300_item_availability_management.sql`)
- Extends `public.availability_status` enum with `'temporarily_unavailable'` and `'unknown'` (outside the transaction block, preserving `'available'`, `'out_of_stock'`, and legacy `'low_stock'`).
- Adds `availability_message` (`<= 160` trimmed chars), `expected_restock_at`, and server-managed `availability_updated_at` & `availability_updated_by` on `public.catalog_items`.
- Grants `authenticated` `INSERT`/`UPDATE` on `availability_message` and `expected_restock_at` only — `availability_updated_at` and `availability_updated_by` remain `SELECT`-only (`42501` anti-forgery).
- Creates **20th public table** `public.catalog_availability_history` (private append-only audit log with `RLS` + `FORCE RLS`, `SELECT`-only for `authenticated` under `campus_private.manage_shop(shop_id)`, zero client `INSERT`/`UPDATE`/`DELETE` privileges).
- Extends `public.shop_admin_events` allowed event types with `'availability_updated'` and upgrades `campus_private.audit_admin_catalog_item()` so active admin availability mutations (RPC or direct API) are recorded atomically as `'availability_updated'` with zero bypass paths.
- Adds `BEFORE` trigger `catalog_items_02_guard_availability` (blocks archived shop/item availability writes with `23514`, enforces future `<= 30 days` restock bounds, clears restock on `'available'`/`'unknown'`, and stamps server-managed `availability_updated_at`/`availability_updated_by` only when availability changes) and `AFTER` trigger `catalog_items_record_availability_history`.
- Adds transactional `SECURITY DEFINER` RPCs `public.update_catalog_item_availability(...)` and `public.bulk_update_catalog_availability(...)` (`owner to postgres`, `set search_path = pg_catalog`, `authenticated`-only `EXECUTE`, `anon` denied) with deterministic `FOR UPDATE` row locking, cross-shop rejection (`42501`), archived-item rejection (`23514`), optimistic concurrency (`40001`), and full rollback on any failure.
- Updated `src/types/database.generated.ts` and `src/features/admin/lib/shop-management-validation.ts`.

### 1.2 Availability Feature Module & Workspaces (`src/features/availability/`)
- Shared validation (`availability-validation.ts`), pure testable authorization cores (`availability-cores.ts`), RLS-scoped server loader (`availability-server.ts`), and RPC-backed Server Actions (`availability-actions.ts`).
- **Shopkeeper Availability Workspace (`/shopkeeper/shops/[shopId]/availability`)**:
  - Promoted **Item Availability** from `Soon` to active navigation in `ShopkeeperDashboardShell` (preserving `/availability` on shop switch), with shortcut on `ShopOverviewView`.
  - Adapts terminology to food/menu, retail/products, and services.
  - Displays real counts (active items, available, sold out, temporarily unavailable, unknown, draft, archived, and last confirmed IST timestamp), search, category & availability filters, 1-tap quick controls (**Restore available**, **Sold out**, **Temp. unavailable**, **Restock & note**), multi-item & entire-category selection with confirmation-guarded atomic bulk updates (`BulkAvailabilityDialog`), optional IST expected restock & public message presets (`ItemAvailabilityDialog`), and append-only **Availability History**.
- **Catalogue Manager Consistency (`/shopkeeper/shops/[shopId]/menu` & `/admin/shops/[shopId]/menu`)**:
  - Added inline quick availability controls (**Restore**, **Sold out**, **Pause**) and direct **Availability manager** link inside `CatalogWorkspace` using the exact same RPC/action pipeline.
- **Administrator Availability Workspace (`/admin/shops/[shopId]/availability`)**:
  - Guarded by `requirePermission("catalog:manage-any")`, linked from `/admin/shops/[shopId]/edit`, reusing `AvailabilityWorkspace` (`actorMode="admin"`).

### 1.3 Public Catalogue Integration (`/shops/[slug]`)
- Updated `getPublicShopBySlug` (selecting `availability_message`, `expected_restock_at`, `availability_updated_at` — never `availability_updated_by`) and `PublicShopCatalogSection`:
  - Semantic Green (`Available`), Red (`Sold out`), Amber (`Temporarily unavailable`), Neutral (`Availability unknown`) badges via `ItemAvailabilityBadge`.
  - Sold-out items stay visible with full prices and descriptions intact.
  - Strict **Available only** toggle filters strictly to `availabilityStatus === "available"`.
  - Shows optional public availability messages, IST expected restock timestamps clearly marked `(estimated)` (never auto-confirming availability), and `Availability confirmed <IST> IST` timestamps.
  - Renders an explicit separation banner whenever the shop itself is closed, temporarily unavailable, or hours unknown so available items never imply immediate purchase.
- Preserved the Warm Cream, Golden Caramel, Burnt Amber, Dark Espresso, Honey Gold, and Deep Coffee theme, Manrope / Bodoni Moda Italic / Inter typography, NITR watermark, and liquid pour scroll animation.

---

## 2. Verification Status

| Check | Scope | Result |
| --- | --- | --- |
| Unit Tests (`node --test tests\*.test.cjs`) | 100 tests (94 prior + 6 new Step 25 tests in `tests/step25-item-availability.test.cjs`) | **PASS (100/100)** |
| Local Migration (`npx supabase migration up --local`) | `20261220001300_item_availability_management.sql` | **PASS** |
| Local Database RLS Audit | All **20/20** `public` tables verified `rowsecurity = true` AND `relforcerowsecurity = true` | **PASS (20/20)** |
| Step 25 Local Integration (`tests/step25-integration-local.cjs`) | Single updates (available/sold-out/temp-unavailable/unknown), sold-out price & description retention, IST restock bounds & clear-on-restore, atomic bulk updates + full rollback on cross-shop/archived/stale items, 40001 concurrency, append-only history & immutability, timestamp/actor anti-forgery, anon/student/cross-shop/revoked/suspended/archived-shop denials, RPC + direct admin `availability_updated` auditing, draft/archived privacy, closed-shop vs item-availability banner, protected routes | **PASS (10/10)** |
| Step 21–24 Local Integration Regressions | `step21`, `step22`, `step23`, and `step24` local integration suites | **PASS (4/4)** |
| Interactive Chrome Browser Tests (`scratch/step25-browser-verify.cjs`) | Desktop `1440×900` Light, Tablet `768×1024` Light, Mobile `390×844` Dark across Shopkeeper Availability quick toggle, Restock & note dialog, Bulk confirmation dialog, Public `/shops/[slug]` closed-shop notice + Available-only filter, Admin Availability workspace, and Homepage Caramel + Liquid Pour check | **PASS (0 console/runtime errors, 0 horizontal overflow)** |
| Fixture Cleanup Audit | Verified `auth.users = 0`, `shops = 0`, `catalog_items = 0`, `catalog_availability_history = 0`, `shop_admin_events = 0`; stopped local Supabase cleanly | **PASS** |
| TypeScript (`npm run typecheck`) | Full workspace strict check | **PASS (0 errors)** |
| ESLint (`npm run lint`) | Full workspace lint | **PASS (0 warnings/errors)** |
| Production Build (`npm run build`) | All 57 Next.js routes compiled cleanly | **PASS** |
| Secret Scans (`repo-secret-scan.cjs` + `bundle-secret-scan.cjs`) | 400 repo files + 127 static client bundles scanned; `.env.local` gitignored | **PASS (0 hits)** |

---

## 3. Production Migration & Live Deployment Verification Results

| Production Check | Result |
| --- | --- |
| Linked Supabase Project (`npx supabase projects list`) | Confirmed `NITR-campus-connect` (`ngfnzvtzlwimpspfsjzi`, `ACTIVE_HEALTHY`, `linked: true`) |
| Pre-Migration Compatibility Check (`--read-only`) | `catalog_items = 0`, `catalog_categories = 0`; 100% compatible with Step 25 constraints |
| Migration Dry Run (`npx supabase db push --remote --dry-run`) | Confirmed only `20261220001300_item_availability_management.sql` pending |
| Production Migration Applied (`npx supabase db push --remote --yes`) | Applied cleanly; `npx supabase migration list --remote` confirmed **15/15 migrations synchronized** (`20261220000100`–`20261220001300`) |
| Remote RLS & FORCE RLS Audit (`--read-only`) | **20/20** `public` tables verified `rowsecurity = true` AND `relforcerowsecurity = true` |
| Remote History Immutability & Anti-Forgery Grants | `catalog_availability_history`: `anon SELECT = false`, `authenticated SELECT = true`, `INSERT/UPDATE/DELETE = false`; `catalog_items`: `authenticated UPDATE` denied on `availability_updated_at` & `availability_updated_by`, granted on `availability_message` & `expected_restock_at` |
| Remote Enum, Triggers, Constraints & RPCs | `availability_status` enum = `[available, low_stock, out_of_stock, temporarily_unavailable, unknown]`; triggers `catalog_items_02_guard_availability`, `catalog_items_record_availability_history`, `catalog_items_audit_admin_mutation` active; `shop_admin_events_event_type_check` includes `'availability_updated'`; `update_catalog_item_availability` & `bulk_update_catalog_availability` verified `SECURITY DEFINER`, `owner = postgres`, `search_path = pg_catalog`, `authenticated EXECUTE = true`, `anon EXECUTE = false` |
| Production Data & Private Storage Integrity | Preserved unchanged: `auth_users = 3`, `profiles = 3`, `shops = 1`, `assignments = 1`, `catalog_categories = 0`, `catalog_items = 0`, `price_history = 0`, `business_hours = 0`, `hours_exceptions = 0`, `live_status = 0`, `status_history = 0`, `avail_history = 0`, `storage.objects = 0`, private `campus-images` bucket (`public = false`) intact |
| GitHub Remote (`origin/main`) | Commit `127d44e` pushed to `https://github.com/satyabrata695/NITR-campus-connect.git` |
| Live Vercel Deployment (`https://campus-connect-teal-eta.vercel.app`) | Verified live (`x-vercel-id: bom1::iad1::zb8hl-1798443907391-91b06e5075b9`) |
| Live `/api/health/supabase` | `200` — `"status": "connected"`, `reachable: true`, `apiKeyAccepted: true` |
| Live Public Routes & Caramel Theme Preservation | `/` (`200`), `/shops` (`200`); NITR logo watermark, Manrope / Bodoni Moda Italic / Inter font variables, Liquid Pour SVG, and Step 24/25 status copy verified live; unpublished draft shop remains private |
| Live Protected Availability Routes | `/shopkeeper/shops/<uuid>/availability` & `/admin/shops/<uuid>/availability` return `307` to `/login?next=...` with `Cache-Control: private, no-store` |
| Behaviour Invariants Confirmed | Sold-out items retain prices & descriptions, expected restock timestamps are displayed as IST estimates without auto-confirming availability, and closed-shop notices remain distinct from item stock availability (verified via 100/100 unit tests, Step 25 local integration, and interactive Chrome checks) |

### Carry-Forward Notes

- **Dependency Advisory**: Documented transitive `postcss` advisory under `next@15.5.31` (requires major Next.js 16 upgrade) and Next.js 15 `next lint` deprecation notice remain documented without unapproved major framework upgrades.
- **No Production Test Fixtures**: Zero temporary production users, shops, items, or availability records were created.
- **Out of Scope**: Step 26 (Announcements & Offers), Step 27 (Supabase Realtime), Step 41 (Automated notifications), and food ordering/cart/payments remain deferred until explicitly approved.
