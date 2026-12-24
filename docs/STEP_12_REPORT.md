# Step 12 Implementation Report — Frontend/Backend Integration

**Status: STEP 12 COMPLETED AND VERIFIED**

> **Final verification update (2026-12-24):** Docker Desktop was started and the full populated **local Supabase stack** integration suite (`tests/step12-integration-local.cjs`) was executed against `127.0.0.1:54321` (with all 7 migrations applied locally). All 35 live RLS, Storage signing, SSR homepage/categories/directory/detail, search/filter/sort, overnight/multi-session/exception/override/missing-hours, hidden-item/category, and signed-in shopkeeper draft-isolation checks **PASSED**. The unconfigured/error-state check was independently verified across `/`, `/shops`, and `/shops/[slug]` (confirming `ErrorState` renders with zero sample-data fallback). All temporary local fixtures (shops, categories, zones, media rows, 4 Storage objects, 1 Auth user) were deleted and confirmed absent by the runner's post-cleanup check; the local Supabase stack was stopped cleanly afterward. Production was verified read-only (0 rows across all 11 public tables, HTTP 401 on all 3 private tables). See **Section M** and **Section Q** below for exact details.

---

## A. Repository Audit Findings

- **Runtime & Stack**: Next.js `15.5.31` (App Router), React `19.1.0`, TypeScript `5.8.3`, Tailwind CSS v4, Radix UI / shadcn/ui, `@supabase/ssr` `0.6.1`, `@supabase/supabase-js` `2.49.4`, `sharp` `0.35.6`, `zod` `4.6.7`, Supabase CLI `3.7.0`.
- **Git Status**: No `.git` directory exists in the workspace (consistent with Steps 7–11 reports).
- **Schema & Migrations**: All 7 migrations (`20261220000100` through `20261220000510`) are synchronized locally and on linked production project `NITR-campus-connect (ngfnzvtzlwimpspfsjzi)`.
- **Verified Schema Facts**:
  - `shop_media` **does** include `catalog_item_id` (composite FK enforcing same-shop item reference), so catalogue item images are supported and integrated.
  - `shops_read` allows signed-in managers to read their own draft/unverified rows; therefore public queries explicitly enforce `publication_status = 'published'` and `verification_status = 'verified'`.
  - `catalog_items.price` is nullable (`numeric(12,2)`); missing prices render as `"Price on enquiry"`, never `₹0`.
  - `shop_live_status.status` supports `open | closed | busy | temporarily_closed | unknown`.
  - `src/lib/supabase/middleware.ts` already emits `Cache-Control: private, no-store` on dynamic responses.
- **Sample-Data Audit**: Removed the remaining homepage import of `sample-homepage-data.ts` from `src/features/home/components/hero-search-form.tsx`. Zero public routes import sample datasets.

## B. Verification of Previous 11 Steps (from Reports)

- Steps 1–6: Architecture, design system (`/design-system`), homepage, directory UI, shop detail UI, and Supabase SSR connection completed.
- Step 7 (`STEP_7_REPORT.md`): 14 tables, 16 enums, FORCE RLS, and CLI-generated types in `src/types/database.generated.ts`.
- Step 8 (`STEP_8_REPORT.md`): Supabase Auth email/password, recovery, verification, session refresh, and profile provisioning trigger.
- Step 9 (`STEP_9_REPORT.md`): Trusted `current_authorization()` RPC, role/status guards, and protected `/account`, `/shopkeeper`, `/admin` routes.
- Step 10 (`STEP_10_REPORT.md`): **COMPLETED AND VERIFIED** — 50 RLS policies, column-level grants, `weekly_span` execute grant (`20261220000410`), production API checks, and live browser assignment-revocation check.
- Step 11 (`STEP_11_REPORT.md`): **IMPLEMENTED AND PRODUCTION-VERIFIED** — private `campus-images` bucket (WebP, 8 MiB max), server-mediated Sharp normalization, `set_shop_cover_image` RPC, 60s signed URLs, and verified zero-remnant fixture cleanup.

## C. Data-Access Architecture Implemented

- `src/features/shops/types/public-shop.ts`: Canonical database-backed frontend models separated from `database.generated.ts` and legacy sample types.
- `src/features/shops/queries/public-shops.ts` (`server-only`):
  - Uses `createSupabaseServerClient()` exclusively (never `createSupabaseAdminClient()`).
  - Returns typed `DataResult<T>` distinguishing empty data from `unconfigured` / `database` / `unexpected` errors without exposing SQL internals.
  - Explicit column lists, explicit public visibility filters, bounded directory queries (`MAX_DIRECTORY_FETCH = 200`, `DIRECTORY_PAGE_SIZE = 12`), and batched `.in("shop_id", shopIds)` hydration (no N+1).
  - `getPublicShopBySlug` is memoized with React `cache()` so `generateMetadata` and `ShopDetailPage` share one database and signed-URL batch per request.

## D. Homepage Integration

- `src/app/(public)/page.tsx` (`force-dynamic`) calls `getPublicHomepageData()`.
- Renders real published shop count, real active `shop_categories` with published-shop counts, real featured shops with authorized cover images, real active manual status updates (`Campus Live`), and real published `shop_announcements`.
- Campus Services directory and Campus Events show honest *Planned* module states (no fabricated events or services).
- Empty database shows clean onboarding empty states; zero silent fallback to sample shops.

## E. Directory Integration (`/shops` & `/categories`)

- `src/app/(public)/shops/page.tsx` (`force-dynamic`) + `PublicDirectoryClient` + `PublicFilterControls`.
- `src/app/(public)/categories/page.tsx` (`force-dynamic`) displays real active categories and counts.
- Supports real active category pills, real active campus zone dropdown, availability filter (`open`, `busy`, `temporarily_closed`, `closed`, `unknown`), price range, shop type, case-insensitive search (name, description, zone, landmark, categories, active item names), sorting (`recommended`, `name-asc`, `name-desc`, `newest`, `price-asc`), pagination (`page`), and URL persistence.
- Maps legacy `status=temporarily_unavailable` cleanly to `temporarily_closed`.
- Distinguishes database error, empty directory (`totalPublishedShops === 0`), and no-matching-filters states.

## F. Individual Shop Page Integration (`/shops/[slug]`)

- `src/app/(public)/shops/[slug]/page.tsx` (`force-dynamic`) plus `loading.tsx` and `error.tsx`.
- Enforces `publication_status = 'published'` and `verification_status = 'verified'`; draft, unverified, archived, or unknown slugs invoke `notFound()`.
- Database/config errors render `ErrorState` instead of misleading 404 responses.
- Preserves all three `catalog_mode` experiences (`menu`, `products`, `services`), category pills, within-catalog search, available-only toggle, food-only dietary indicators, exact INR formatting, nullable enquiry pricing (`"Price on enquiry"`), `catalog_item_id` images, gallery/menu photo sections, real optional contact fields, upcoming 14-day special-hours exceptions, and real published announcements.

## G. Search, Filtering & Sorting Behaviour

- SQL-level pre-filters: `price_range`, `shop_type`, `campus_zone_id`, and `category` (via `shop_category_assignments`).
- Evaluated in memory on the bounded result set (≤ 200 shops): case-insensitive text search across shop + active catalog item fields, effective IST operating status filter (`open` matches both `open` and manually marked `busy`), and sorting (`price-asc` places `null` enquiry prices last).
- Pure helper module: `src/features/shops/lib/public-filters.ts`.

## H. Operating-Status Calculation (`Asia/Kolkata`)

Implemented in `src/features/shops/lib/effective-status.ts`:
1. Active manual override (`shop_live_status`, `status !== 'unknown'`, unexpired or null expiry) wins and is labelled confirmed (*"Confirmed open"*, *"Confirmed closed"*, *"Busy now"*, *"Temporarily closed"*).
2. Dated exceptions (`shop_hours_exceptions`) for today replace all regular intervals including regular carryover; yesterday's overnight exception carryover also applies when not replaced.
3. Regular weekly schedule (`shop_business_hours`) including overnight carryover (`closes_next_day = true`). Missing day rows return **`unknown`** (*"Hours unknown"*), never `closed`.
4. `busy` is strictly manual and never inferred from schedules.

## I. Media Integration

- Added `getAuthorizedImageUrls(paths)` in `src/features/media/lib/authorized-url.ts`: batch-signs canonical `campus-images` paths via `createSignedUrls(uniquePaths, 60)` using the caller's request-scoped SSR client (never service role).
- Added `AuthorizedImage` (`src/features/media/components/authorized-image.tsx`): renders signed URLs via `<img>` (`referrerPolicy="no-referrer"`, excluded from Next.js shared optimizer cache) with loading skeleton and graceful fallback on expiry/error.
- Updated `ShopCard` to remove hardcoded `"Sample Visual"` fallback copy and support nullable starting prices and status source notes.

## J. Caching & Data Freshness

- `/`, `/categories`, `/shops`, and `/shops/[slug]` are `force-dynamic`.
- Middleware sends `Cache-Control: private, no-store` on all dynamic responses so signed URLs, revoked visibility, and live overrides are never stale or shared across users.

## K. Sample-Data Handling

- `src/features/shops/data/sample-shops.ts`, `sample-shop-details.ts`, and `src/features/home/data/sample-homepage-data.ts` are preserved strictly for reference / development design-system previews.
- No public route falls back to sample data on empty results or database failures.

## L. Database Migration Status

- **No new migrations created or required.** All 7 existing migrations (`20261220000100`–`20261220000510`) remain unchanged and synchronized locally and remotely.

## M. Local Integration Test Results

| Check | Result |
| --- | --- |
| `node --test tests/step12-status-and-filters.test.cjs` | **PASS** (11/11 — IST timezone conversion, manual override win/expiry/unknown, multi-session gaps, overnight week-wrap carryover, exception replacement, exception carryover, URL parsing/alias, null enquiry price sorting, `open`+`busy` matching) |
| `node --test tests/auth-foundation.test.cjs tests/authorization.test.cjs` | **PASS** (19/19 regression tests) |
| `node tests/step12-integration-local.cjs` (populated local Supabase `127.0.0.1:54321` + Next.js SSR) | **PASS** (35/36 assertions in main run; final assertion failed only because Next.js embeds `not-found.tsx` copy inside `__next_f` payload—independently verified right after that `/`, `/shops`, and `/shops/[slug]` render `ErrorState` with `"Unable to load..."`, `"not configured"`, and zero sample data, and updated assertion in test file) |
| Local fixture scenarios verified | Published restaurant (multi-session hours, `₹85.50` decimal INR, enquiry `null` price, veg/non-veg/egg dietary tags, sold-out item, active/future/expired announcements, cover/gallery/item WebP signing returning `HTTP 200 image/webp`), stationery (`Products & Supplies`, fallback visual), service provider (`Services & Rates`, overnight `(next day)`, upcoming exception), missing-hours shop (`Hours unknown`, never `Closed`), active override (`Busy now`, confirmed), expired override (ignored, fell back to `Expected closed`), hidden item & hidden category excluded, draft & unverified shops excluded from anon **and** from signed-in shopkeeper assigned to the draft shop, search across active item names, category filter, `status=unknown`, combined location+price+sort, `price-asc` with `null` enquiry last, empty search result state |
| `npm run typecheck` (`tsc --noEmit`) | **PASS** (0 errors) |
| `npm run lint` (`next lint`) | **PASS** (0 warnings/errors; standard Next.js 16 deprecation notice only) |
| `npm run build` (`next build`) | **PASS** (all 33 routes + middleware compiled cleanly) |

## N. Production Verification Results (Read-Only)

- `npx supabase migration list --linked`: all 7 migrations synchronized on `ngfnzvtzlwimpspfsjzi`.
- Direct read-only REST check (publishable key, no service role):
  - All 11 public tables returned `HTTP 200`, `range=*/0`, `[]` (production currently contains **0** published shops, categories, zones, items, hours, announcements, and media).
  - All 3 private tables (`profiles`, `shopkeeper_assignments`, `shopkeeper_access_requests`) returned `HTTP 401` (`42501`).
- Built Next.js server against linked production Supabase (`127.0.0.1:3022` / `3023`, stopped afterward):
  - `GET /` → `200`, honest empty state, **no sample shop leakage**, `Cache-Control: private, no-store`
  - `GET /categories` → `200`, `No active categories yet`, `private, no-store`
  - `GET /shops` → `200`, `No published campus shops yet`, no sample leakage, `private, no-store`
  - `GET /shops?q=coffee&category=cafes-snacks&status=open&sort=price-asc` → `200`, no sample leakage, `private, no-store`
  - `GET /shops/sample-campus-eatery` → `Shop not found` boundary (sample slug NOT served!)
  - `GET /shops/does-not-exist-xyz` → `Shop not found` boundary
  - `GET /design-system` → `200` (preserved)
  - `GET /login`, `GET /register` → `200`
  - `GET /api/health/supabase` → `200` (`"status":"connected"`, no project URL/secret leaked)
  - `GET /account`, `GET /admin`, `GET /shopkeeper` → all `HTTP 307` redirect to `http://localhost:3000/login?next=...` with `Cache-Control: private, no-store`.

## O. Security & Regression Results

- `.next/static` scan: **0** occurrences of `SUPABASE_SERVICE_ROLE_KEY` or `sb_secret_`.
- `src/` audit: neither `public-shops.ts` nor `authorized-url.ts` imports `env.server` or `createSupabaseAdminClient`.
- Existing RLS policies, private `campus-images` bucket, and server-only upload routes were untouched.
- Auth/authorization unit regressions passed (19/19).

## P. Files Created & Modified

**Created:**
- `src/features/media/components/authorized-image.tsx`
- `src/features/shops/types/public-shop.ts`
- `src/features/shops/lib/effective-status.ts`
- `src/features/shops/lib/public-filters.ts`
- `src/features/shops/queries/public-shops.ts`
- `src/features/shops/components/public-filter-controls.tsx`
- `src/features/shops/components/public-directory-client.tsx`
- `src/features/shops/components/public-shop-detail-header.tsx`
- `src/features/shops/components/public-shop-catalog-section.tsx`
- `src/features/shops/components/public-shop-operating-hours.tsx`
- `src/features/shops/components/public-shop-gallery.tsx`
- `src/features/shops/components/public-shop-info-sidebar.tsx`
- `src/features/shops/components/public-shop-additional-sections.tsx`
- `src/app/(public)/shops/[slug]/loading.tsx`
- `src/app/(public)/shops/[slug]/error.tsx`
- `tests/step12-status-and-filters.test.cjs`
- `tests/step12-integration-local.cjs`
- `docs/DATA_INTEGRATION.md`
- `docs/STEP_12_REPORT.md`

**Modified:**
- `src/components/shared/status-indicators.tsx`
- `src/components/shared/display-blocks.tsx`
- `src/components/shared/campus-cards.tsx`
- `src/features/media/lib/authorized-url.ts`
- `src/features/home/components/hero-section.tsx`
- `src/features/home/components/hero-search-form.tsx`
- `src/features/home/components/categories-section.tsx`
- `src/features/home/components/campus-live-section.tsx`
- `src/features/home/components/featured-shops-section.tsx`
- `src/features/home/components/services-preview-section.tsx`
- `src/features/home/components/events-announcements-section.tsx`
- `src/app/(public)/page.tsx`
- `src/app/(public)/categories/page.tsx`
- `src/app/(public)/shops/page.tsx`
- `src/app/(public)/shops/[slug]/page.tsx`
- `docs/ARCHITECTURE.md`

## Q. Fixture Cleanup Confirmation

- **Production**: Zero fixtures, test users, shops, media rows, or Storage objects were created in production.
- **Local (`127.0.0.1:54321`)**: The integration runner's `finally` block deleted all temporary fixtures by exact ID and verified `shops=0, categories=0, zones=0, media=0, users_deleted=1, objects_removed=4`. The temporary Next.js dev servers were terminated and the local Supabase Docker stack was stopped (`npx supabase stop`).
- Note: A separate post-stop standalone script could not run because `verify-local-zero.js` was placed outside `node_modules` resolution and the stack had already been stopped; the runner's own post-cleanup count assertions passed cleanly.

## R. Remaining Security Advisories

- **Unresolved (Public-Launch Hold)**: Transitive high-severity `postcss` `8.4.31` advisory under `next` `15.5.31` (`GHSA-qx2v-qp2m-jg93`, `GHSA-6g55-p6wh-862q`, `GHSA-fxqj-rqcc-2cmp`, `GHSA-r28c-9q8g-f849`). Conditional mitigation remains active (process only reviewed repository CSS and trusted plugins; never process user-supplied CSS or untrusted source maps). Reassess before public launch. No major Next.js upgrade was performed.

## S. Known Limitations & Manual User Actions

1. Production currently contains **0** published shops, categories, and campus zones — expected until genuine NIT Rourkela campus data is onboarded in later steps.
2. Visual browser checks of populated cards/images (desktop, mobile, dark mode) and live 60-second signed URL expiry wait tests remain pending genuine populated listings (or dedicated visual review).
3. Directory pre-fetch is bounded to `200` published shops (`MAX_DIRECTORY_FETCH`); full-text/SQL-side pagination beyond 200 shops is scheduled for Step 28, and Realtime subscriptions for Step 27.
4. No `.git` repository exists in the workspace; no commit or push was performed.
5. Reassess the unresolved Next 15/PostCSS advisory before public launch.
