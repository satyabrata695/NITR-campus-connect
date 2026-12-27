# Step 21 Report: Complete Menu, Product and Service Catalogue Management

**Status: STEP 21 LOCALLY COMPLETED & VERIFIED — PENDING EXPLICIT USER APPROVAL FOR PRODUCTION MIGRATION & DEPLOYMENT**

*(All 68/68 unit tests, Step 21 local Supabase integration tests, interactive Chrome desktop/tablet/mobile light & dark visual verification, TypeScript, ESLint, production build, and client-bundle + repository secret scans have passed locally. Migration `20261220000900_catalogue_management.sql` has been applied and verified ONLY against local Docker Supabase; production Supabase `ngfnzvtzlwimpspfsjzi` and `origin/main` have NOT been modified yet.)*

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
- Case-insensitive per-shop uniqueness (`23505`), cross-shop assignment blocked by composite FK (`23503`), and active-item archive protection enforced both in the UI and by database trigger (`23514`).

### Add, Edit & Organize Catalogue Items (`CatalogItemFormDialog`)
- Supports item name, category selection (within the same shop), optional description, exact INR price (`numeric(12,2)`, blank stored as `NULL` for price-on-enquiry), optional unit (`per plate`, `per piece`, `per page`, `per kg`, etc.), item type (`food`, `product`, `service`), food-only dietary classification (`veg`, `non-veg`, `egg`, `vegan` with explicit confirmation guidance), initial availability (`available`, `low_stock`, `out_of_stock`), featured toggle, display order, and Active vs. Draft visibility.
- Integrated Step 11 private `campus-images` item photography (upload via `POST /api/media/shop` with `kind="item"`, replace via `PUT /api/media/shop/[mediaId]`, delete via `DELETE /api/media/shop/[mediaId]`).
- Includes validation, Sonner toast feedback, unsaved-changes discard confirmation dialog, and soft-archive/restore-to-draft lifecycle (no unrestricted permanent deletion).

### Administrator Catalogue Management (`/admin/shops/[shopId]/menu`)
- Added protected `/admin/shops/[shopId]/menu` (`requirePermission("catalog:manage-any")`) linked directly from `/admin/shops/[shopId]/edit` (**Manage catalogue**).
- Every administrator catalogue mutation records an append-only `'catalog_updated'` audit event in `public.shop_admin_events` via `public.admin_log_catalog_event(...)` and surfaces in `/admin/activity?scope=shops`.

### Public Shop Page Integration (`/shops/[slug]`)
- Renders real Supabase catalogue categories and active items for verified + published shops only, including category tabs, within-shop search, Available-only filter, INR prices & units, signed private item photos, Featured badges, and dietary badges (including `Vegan`).
- Draft items, archived items, archived categories, and draft/archived shops are completely hidden from public visitors.
- Displays `"Menu or product information has not been added yet."` when a published shop has zero active items, with zero management controls exposed publicly.

### Step 20 Enum Consistency Fixes Included
- Aligned `PRICE_RANGE_VALUES` (`"higher"` instead of `"premium"`) and `SHOP_TYPE_VALUES` in `src/features/admin/lib/shop-management-validation.ts` and `src/features/admin/lib/shop-management-cores.ts` with the PostgreSQL enums in `src/types/database.generated.ts`.

---

## 2. Database Migration & Security Controls (Local-Only — Pending Approval)

- **New migration:** `supabase/migrations/20261220000900_catalogue_management.sql` (preserves all 10 previously applied migrations unmodified):
  1. Adds `'vegan'` to `public.dietary_type` enum (`alter type ... add value if not exists 'vegan'`, safely outside transaction block).
  2. Adds `public.catalog_items.is_archived boolean not null default false` with `check (not (is_active and is_archived))` and `insert`/`update` column grants to `authenticated`, cleanly separating Active (`true/false`), Draft (`false/false`), and Archived (`false/true`) while keeping all Step 10/11/12 `is_active = true` public & Storage RLS policies intact.
  3. Closes unrestricted permanent deletion by dropping delete policies and revoking `DELETE` on `public.catalog_categories` and `public.catalog_items` from `authenticated`.
  4. Adds `BEFORE UPDATE OF is_active` trigger `catalog_categories_prevent_archive_with_active_items` (`campus_private.prevent_archive_category_with_active_items()`, `owner to postgres`, `set search_path = pg_catalog`) raising `23514` if archiving a category containing active items.
  5. Extends `shop_admin_events_event_type_check` with `'catalog_updated'` and adds `public.admin_log_catalog_event(target_shop, event_note, event_metadata)` (`SECURITY DEFINER`, guarded by `campus_private.is_admin()`).
- Regenerated `src/types/database.generated.ts` locally from the 11-migration local schema.

---

## 3. Verification Results

| Check | Result | Details |
| --- | --- | --- |
| Complete unit test suite (`node --test`) | **PASS (68/68)** | 8 new Step 21 unit tests (`tests/step21-catalogue.test.cjs`) covering adaptive copy, INR price parsing, lifecycle state derivation, food-only dietary/`vegan` validation, authorization denials (anon, student, unassigned keeper, archived shop, suspended keeper), admin-only audit trigger, and `23514` error mapping + all 60 prior tests |
| Step 21 local Supabase integration (`tests/step21-integration-local.cjs`) | **PASS (6/6 stages)** | Verified category CRUD, duplicate `23505`, active-item archive trigger `23514`, cross-shop category FK `23503`, `vegan` food & exact INR `numeric(12,2)`, non-food dietary CHECK `23514`, active+archived CHECK `23514`, `DELETE` revocation `42501` (keeper & admin), student/anon/cross-shop RLS denials, immediate suspension & revocation enforcement, admin audit RPC (`catalog_updated` in `shop_admin_events`) & non-admin `42501`, Step 11 private item photo `POST`/`PUT`/`DELETE` (`shops/{shopId}/items/{itemId}/*.webp`), cross-shop `403`, draft item photo hidden from anon, public `/shops/[slug]` rendering & honest empty state, and protected `/shopkeeper/.../menu` & `/admin/.../menu` guards + full cleanup |
| Interactive Chrome visual & responsive check | **PASS** | Verified desktop `1440×900` dark (`/shopkeeper/shops/[id]/menu` live category create, live vegan item create, inline Public Preview, live Archive & Restore dialogs), tablet `768×1024` dark (`/admin/shops/[id]/menu` service mode confirming dietary selector is hidden for non-food services), mobile `390×844` dark (shopkeeper menu), and mobile `390×844` light (live `/shops/[slug]` public profile) — `0` console errors, `0` horizontal overflow; all 4 PNG screenshots visually inspected |
| TypeScript (`npm run typecheck`) | **PASS** | `next typegen` + `tsc --noEmit` — 0 errors |
| ESLint (`npm run lint`) | **PASS** | `next lint` — 0 warnings, 0 errors |
| Production build (`npm run build`) | **PASS** | Clean production build verified after stopping local `next dev` |
| Secret & client-bundle scan | **PASS (0 hits)** | Zero live credentials, JWTs, or service-role references in tracked/untracked source files or `.next/static` bundles; `.env.local` remains gitignored |
| Production Supabase & Vercel | **NOT MODIFIED** | Preserved at Step 20 (`10/10` migrations, `a0116e2` + `6415373` `AGENTS.md`). Pending explicit user approval before applying `20261220000900_catalogue_management.sql` and pushing Step 21 to `origin/main` |

---

## 4. Known Limitations & Ongoing Holds

- **Production migration & deployment pending approval**: `supabase/migrations/20261220000900_catalogue_management.sql` has not yet been applied to `ngfnzvtzlwimpspfsjzi`, and Step 21 application changes have not been committed or pushed to `origin/main`. Apply the migration first (with explicit approval) before pushing Step 21 code to `origin/main`.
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
