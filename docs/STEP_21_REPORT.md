# Step 21 Report: Complete Menu, Product and Service Catalogue Management

**Status: STEP 21 COMPLETED AND VERIFIED IN PRODUCTION**

*(All 68/68 unit tests, Step 21 local Supabase integration tests, interactive Chrome desktop/tablet/mobile light & dark visual checks, TypeScript, ESLint, production build, secret & bundle scans, approved production Supabase migration `20261220000900_catalogue_management.sql` on `ngfnzvtzlwimpspfsjzi`, GitHub push `75475cc` to `origin/main`, and live read-only Vercel checks on `https://campus-connect-teal-eta.vercel.app` have passed. Zero temporary production fixtures were created.)*

---

## 1. Features Implemented

### Shopkeeper Catalogue Dashboard (`/shopkeeper/shops/[shopId]/menu`)
- Activated **Menu & Catalogue** in `ShopkeeperDashboardShell` (promoted from `Soon` to active workspace navigation, preserving `/menu` when switching assigned shops) and replaced the placeholder catalogue copy on `/shopkeeper/shops/[shopId]` (`ShopOverviewView`) with a direct **Manage catalogue** shortcut.
- Adaptive workspace terminology and controls (`getCatalogWorkspaceCopy`):
  - **Restaurants**: *Menu Management* (default `food`, dietary controls enabled).
  - **Cafes & Canteens**: *Food & Beverage Management* (default `food`, dietary controls enabled).
  - **Retail Stores**: *Product Management* (default `product`, dietary controls hidden).
  - **Printing, Laundry & Repair Services**: *Service Catalogue Management* (default `service`, dietary controls hidden).
- Responsive workspace (`CatalogWorkspace`) showing live counts (Total items, Catalogue categories, Active items publicly eligible, Archived items), search, category and lifecycle-state (`active` / `draft` / `archived`) filters, **Add item**, **Manage categories**, inline **Public preview** (`PublicShopCatalogSection`), **Live page** link (for published+verified shops), and confirmation-guarded **Archive** / **Restore** actions.

### Per-Shop Catalogue Category Management (`CatalogCategoryManager`)
- Independent per-shop categories supporting create, rename, optional description, display order (`sort_order`), archive unused, and restore archived with confirmation dialogs.
- Case-insensitive per-shop uniqueness (`23505`), cross-shop assignment blocked by composite FK (`23503`), `shop_id` immutability enforced by narrowed column grants + `BEFORE UPDATE` trigger, and active-item archive protection enforced both in the UI and by database trigger (`23514`).

### Add, Edit & Organize Catalogue Items (`CatalogItemFormDialog`)
- Supports item name, category selection (within the same shop), optional description, exact INR price (`numeric(12,2)`, blank stored as `NULL` for price-on-enquiry), optional unit (`per plate`, `per piece`, `per page`, `per kg`, etc.), item type (`food`, `product`, `service`), food-only dietary classification (`veg`, `non-veg`, `egg`, `vegan` with explicit confirmation guidance), initial availability (`available`, `low_stock`, `out_of_stock`), featured toggle, display order, and Active vs. Draft visibility.
- Integrated Step 11 private `campus-images` item photography (upload via `POST /api/media/shop` with `kind="item"`, replace via `PUT /api/media/shop/[mediaId]`, delete via `DELETE /api/media/shop/[mediaId]`).
- Includes validation, Sonner toast feedback, unsaved-changes discard confirmation dialog, and soft-archive/restore-to-draft lifecycle (no unrestricted permanent deletion).

### Administrator Catalogue Management (`/admin/shops/[shopId]/menu`)
- Added protected `/admin/shops/[shopId]/menu` (`requirePermission("catalog:manage-any")`) linked directly from `/admin/shops/[shopId]/edit` (**Manage catalogue**).
- Every administrator catalogue category, item, and item-photo mutation is **atomically audited at the database level** into `public.shop_admin_events` (`'catalog_updated'`) and surfaces in `/admin/activity?scope=shops`.

### Public Shop Page Integration (`/shops/[slug]`)
- Renders real Supabase catalogue categories and active items for verified + published shops only, including category tabs, within-shop search, Available-only filter, INR prices & units, signed private item photos, Featured badges, and dietary badges (including `Vegan`).
- Draft items, archived items, archived categories, and draft/archived shops are completely hidden from public visitors.
- Displays `"Menu or product information has not been added yet."` when a published shop has zero active items, with zero management controls exposed publicly.

### Step 20 Enum Consistency Fixes Included
- Aligned `PRICE_RANGE_VALUES` (`"higher"` instead of `"premium"`) and `SHOP_TYPE_VALUES` in `src/features/admin/lib/shop-management-validation.ts` and `src/features/admin/lib/shop-management-cores.ts` with the PostgreSQL enums in `src/types/database.generated.ts`.

---

## 2. Database Migration & Atomic Security Hardening (Applied on Production `ngfnzvtzlwimpspfsjzi`)

- **Migration:** `supabase/migrations/20261220000900_catalogue_management.sql` (preserves all 10 prior migrations unmodified):
  1. Adds `'vegan'` to `public.dietary_type` enum (`alter type ... add value if not exists 'vegan'`, safely outside transaction block).
  2. Adds `public.catalog_items.is_archived boolean not null default false` with `check (not (is_active and is_archived))`, cleanly separating Active (`true/false`), Draft (`false/false`), and Archived (`false/true`) while preserving all Step 10/11/12 `is_active = true` public & Storage RLS policies intact.
  3. **Narrows `UPDATE` column grants** on `public.catalog_categories` and `public.catalog_items` to exclude `shop_id` (preventing cross-shop reparenting via `42501`), backed by `BEFORE UPDATE` immutability triggers (`catalog_categories_prevent_archive_with_active_items` and `catalog_items_prevent_shop_change`).
  4. **Closes unrestricted permanent deletion** by dropping delete policies and revoking `DELETE` on `public.catalog_categories` and `public.catalog_items` from `authenticated` (`42501`).
  5. **Enforces atomic, unbypassable DB-level administrator auditing**: During pre-deployment security review (Step 21 Approval Item #3), replaced the initial application-level `admin_log_catalog_event` RPC with three `AFTER` `SECURITY DEFINER` triggers (`owner to postgres`, `set search_path = pg_catalog`, zero `anon`/`authenticated` `EXECUTE` grants):
     - `catalog_categories_audit_admin_mutation` (`AFTER INSERT OR UPDATE` on `public.catalog_categories`)
     - `catalog_items_audit_admin_mutation` (`AFTER INSERT OR UPDATE` on `public.catalog_items`)
     - `shop_media_item_audit_admin_mutation` (`AFTER INSERT OR UPDATE OR DELETE` on `public.shop_media` when `catalog_item_id IS NOT NULL`)
     - Every active administrator mutation atomically inserts a `'catalog_updated'` row into `public.shop_admin_events` inside the **same PostgreSQL transaction**. Neither Server Actions nor direct PostgREST calls can bypass auditing, no client-callable audit-forging RPC exists, and shopkeeper writes do not pollute admin audit logs.
- Regenerated `src/types/database.generated.ts` directly from remote production (`ngfnzvtzlwimpspfsjzi`) as clean UTF-8.

---

## 3. Verification Results

| Check | Result | Details |
| --- | --- | --- |
| Complete unit test suite (`node --test`) | **PASS (68/68)** | 8 Step 21 unit tests (`tests/step21-catalogue.test.cjs`) covering adaptive copy, INR price parsing, lifecycle states, food-only dietary/`vegan` validation, authorization denials (anon, student, unassigned keeper, archived shop, suspended keeper), and `23514` error mapping + all 60 prior tests |
| Step 21 local Supabase integration (`tests/step21-integration-local.cjs`) | **PASS (6/6 stages)** | Verified category CRUD, duplicate `23505`, active-item archive trigger `23514`, cross-shop category FK `23503`, `vegan` food & exact INR `numeric(12,2)`, non-food dietary CHECK `23514`, active+archived CHECK `23514`, `DELETE` revocation `42501`, student/anon/cross-shop RLS denials, immediate suspension & revocation enforcement, Step 11 private item photo `POST`/`PUT`/`DELETE` (`shops/{shopId}/items/{itemId}/*.webp`), cross-shop `403`, draft item photo hidden from anon, public `/shops/[slug]` rendering & honest empty state, and protected `/shopkeeper/.../menu` & `/admin/.../menu` guards + full cleanup *(hardened DB trigger & `shop_id` grant checks added to `step21-integration-local.cjs`; local Docker daemon was stopped during production deployment step, and all 5 triggers/grants were directly verified in PostgreSQL catalogs on `ngfnzvtzlwimpspfsjzi`)* |
| Interactive Chrome visual & responsive check | **PASS** | Verified desktop `1440×900` dark (`/shopkeeper/shops/[id]/menu` live category create, live vegan item create, inline Public Preview, live Archive & Restore dialogs), tablet `768×1024` dark (`/admin/shops/[id]/menu` service mode confirming dietary selector hidden for non-food services), mobile `390×844` dark (shopkeeper menu), and mobile `390×844` light (live `/shops/[slug]` public profile) — `0` console errors, `0` horizontal overflow; all 4 PNG screenshots visually inspected |
| TypeScript (`npm run typecheck`) | **PASS** | `tsc --noEmit` — 0 errors (verified against freshly regenerated remote production types) |
| ESLint (`npm run lint`) | **PASS** | `next lint` — 0 warnings, 0 errors |
| Production build (`npm run build`) | **PASS** | Clean production build — `/shopkeeper/shops/[shopId]/menu` (`ƒ` dynamic, `156 B`) and `/admin/shops/[shopId]/menu` (`ƒ` dynamic, `155 B`) compiled cleanly |
| Secret & client-bundle scan | **PASS (0 hits)** | `341` repo files scanned (`0` hits), `108` `.next/static` bundles scanned (`0` hits); `.env.local` gitignored & never committed in history |
| Production Supabase (`ngfnzvtzlwimpspfsjzi`) | **PASS (Migrated & Verified)** | Transactional dry run (`BEGIN ... ROLLBACK`) passed (`0` errors); `20261220000900_catalogue_management.sql` applied & recorded (`11/11` migrations synchronized); verified `17/17` public tables with `RLS` + `FORCE RLS`, `dietary_type = {veg, non-veg, egg, vegan}`, `catalog_items.is_archived` + `catalog_items_active_not_archived_check` present, `DELETE` revoked (`false`) and `UPDATE (shop_id)` revoked (`false`) on both `catalog_categories` & `catalog_items`, all `5/5` Step 21 triggers installed with `5/5` `campus_private` trigger functions locked down (no `anon`/`authenticated` `EXECUTE`), `shop_admin_events` allows `'catalog_updated'` with client `INSERT = false`, `campus-images` bucket remains private (`public = false`), and all existing production records verified 100% intact (`auth_users = 3`, `profiles = 3`, `active_admins = 1`, `shops = 1`, `assignments = 1`, `shop_categories = 8`, `catalog_categories = 0`, `catalog_items = 0`, `shop_media = 0`, `storage_objects = 0`) |
| Live Vercel deployment (`https://campus-connect-teal-eta.vercel.app`) | **PASS (Read-Only Verified)** | Pushed commit `75475cc` to `origin/main` (`https://github.com/satyabrata695/NITR-campus-connect.git`): `/api/health` (`200`), `/api/health/supabase` (`200`, `status: "connected"`, `configured: true`, `reachable: true`, `apiKeyAccepted: true`, `serviceRoleConfigured: true`); `/`, `/shops`, `/categories` (`200`, live 8 categories, `hasDbWarning: false`); `/shops/admin` (existing draft shop) confirmed hidden (`Not Found`, zero draft leak); `/shopkeeper/shops/.../menu` and `/admin/shops/.../menu` return `307` → `/login?next=...` with `Cache-Control: private, no-store` |

---

## 4. Known Limitations & Ongoing Holds

- **No published production shop yet**: Production currently has `1` unverified draft shop (`slug: "admin"`) and `0` published shops, so public `/shops/[slug]` catalogue rendering in production awaits publishing a real campus shop (no temporary production test fixtures were created). Full public catalogue rendering was verified locally across all shop types.
- **Unresolved Next.js 15 / PostCSS advisory (carried forward)**: `npm audit` continues to report `2` vulnerabilities (`1` moderate, `1` high) tied to transitive `postcss@8.4.31` under `next@15.5.31` (resolution requires a major `next@16` upgrade, deferred without separate approval). Existing mitigation (zero user-supplied CSS or untrusted source maps) remains intact.
- **Deferred roadmap features**: Price history (Step 22), opening hours management (Step 23), live status overrides (Step 24), dedicated quick availability controls (Step 25), announcements/offers management (Step 26), Realtime updates (Step 27), and ordering/cart/payments remain intentionally deferred.

---

## 5. Files Created & Modified

### Created
- `supabase/migrations/20261220000900_catalogue_management.sql`
- `src/features/catalog/lib/catalog-validation.ts`
- `src/features/catalog/lib/catalog-cores.ts`
- `src/features/catalog/lib/catalog-server.ts`
- `src/features/catalog/catalog-actions.ts`
- `src/features/catalog/components/catalog-category-manager.tsx`
- `src/features/catalog/components/catalog-item-form-dialog.tsx`
- `src/features/catalog/components/catalog-workspace.tsx`
- `src/app/shopkeeper/shops/[shopId]/menu/page.tsx`
- `src/app/admin/shops/[shopId]/menu/page.tsx`
- `tests/step21-catalogue.test.cjs`
- `tests/step21-integration-local.cjs`
- `docs/CATALOGUE_MANAGEMENT.md`
- `docs/STEP_21_REPORT.md`

### Modified
- `src/features/shopkeeper/components/shopkeeper-dashboard-shell.tsx`
- `src/features/shopkeeper/components/shop-overview-view.tsx`
- `src/app/admin/shops/[shopId]/edit/page.tsx`
- `src/features/shops/components/public-shop-catalog-section.tsx`
- `src/features/admin/lib/dashboard-server.ts`
- `src/features/admin/lib/shop-management-cores.ts`
- `src/features/admin/lib/shop-management-validation.ts`
- `src/types/database.generated.ts`
- `docs/ARCHITECTURE.md`
- `docs/DATABASE_SCHEMA.md`
- `docs/AUTHORIZATION.md`
