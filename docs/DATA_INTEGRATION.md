# Step 12 — Frontend/Backend Data Integration

This document describes how NITR Campus Connect connects its public-facing
Next.js App Router pages to the linked Supabase PostgreSQL database and private
`campus-images` Storage bucket.

---

## 1. Data-Access Architecture

All public database reads live in a single `server-only` query module:

- **`src/features/shops/queries/public-shops.ts`** (`import "server-only"`)
  - Uses **`createSupabaseServerClient()`** exclusively (request-scoped SSR client operating under the caller's normal RLS role — `anon` or signed-in `authenticated`).
  - **Never** uses `createSupabaseAdminClient()` or `SUPABASE_SERVICE_ROLE_KEY`.
  - Checks `getSupabasePublicConfigStatus().isReady` before querying and returns a typed `DataResult<T>` (`{ ok: true, data } | { ok: false, errorKind, message }`), distinguishing empty results from configuration/database errors without leaking raw SQL errors.
  - Selects explicit column lists only (never `select('*')`).
  - **Defense-in-depth visibility filters**: Because `shops_read` and related RLS policies also allow signed-in shopkeepers/admins to read their own draft/unverified rows, every public query explicitly applies:
    - `shops`: `publication_status = 'published'` AND `verification_status = 'verified'`
    - `shop_categories`: `is_active = true`
    - `campus_zones`: `is_active = true`
    - `catalog_categories`: `is_active = true`
    - `catalog_items`: `is_active = true` (and verified in-memory to belong to an active `catalog_category_id`)
    - `shop_announcements`: `publication_status = 'published'`, `starts_at <= now`, and (`expires_at IS NULL` OR `expires_at > now`)
    - `shop_live_status`: `expires_at IS NULL` OR `expires_at > now` (and `status != 'unknown'` when listing confirmed live updates)
    - `shop_media`: `catalog_item_id IS NULL` for shop-level slots; active item + active category required for item photos

---

## 2. Database-to-Frontend Model Mapping

Domain models are defined in `src/features/shops/types/public-shop.ts` separately
from the CLI-generated contract (`src/types/database.generated.ts`) and from the
legacy Step 4–5 sample models (`src/features/shops/types/shop.ts`).

| Table | Frontend Type | Notes |
| --- | --- | --- |
| `shops` + `campus_zones` + `shop_category_assignments` | `PublicShopSummary` / `PublicShopDetail` | Human-readable labels derived via `SHOP_TYPE_LABELS` & `PRICE_RANGE_LABELS` |
| `shop_categories` | `PublicShopCategory` | Includes accurate `publishedShopCount` computed against published+verified shops only |
| `campus_zones` | `PublicCampusZone` | Active zones only |
| `catalog_categories` | `PublicCatalogCategory` | Ordered by `sort_order`, `name` |
| `catalog_items` | `PublicCatalogItem` | Preserves `numeric(12,2)` precision; `null` price renders `"Price on enquiry"`, never `₹0` |
| `shop_business_hours` | `PublicBusinessHourRow` | 0 = Sunday ... 6 = Saturday; missing day = `"Not listed"` (`unknown`), never `"Closed"` |
| `shop_hours_exceptions` | `PublicHoursExceptionRow` | Next 14 days + yesterday (for overnight carryover) in `Asia/Kolkata` |
| `shop_live_status` | `PublicLiveStatusRow` | Active manual overrides only |
| `shop_announcements` | `PublicShopAnnouncement` | Published, started, unexpired only |
| `shop_media` | `PublicShopMedia` | Kind (`cover` / `gallery` / `menu` / `item`) derived from canonical Storage path; signed URLs generated per request (60s TTL) |

---

## 3. Page Queries & Behaviour

### Public Homepage (`src/app/(public)/page.tsx`)
- Calls `getPublicHomepageData()` (`force-dynamic`):
  - Batched queries for total published shop count, active categories with published counts, featured shops (`is_featured = true`, limit 6), recent active manual status updates (limit 6), and recent published shop announcements (limit 6).
  - Hydrates effective statuses, catalog summaries (derived starting price), and batch-signs cover images for featured shops only.
  - Campus Services directory and Campus Events remain honest *Planned* module previews (no fabricated sample events or services).

### Categories Index (`src/app/(public)/categories/page.tsx`)
- Calls `getPublicCategories()` (`force-dynamic`). Shows active categories with real published-shop counts and links to `/shops?category=<slug>`.

### Shop Directory (`src/app/(public)/shops/page.tsx`)
- Calls `getPublicDirectoryData(parsedFilters)` (`force-dynamic`):
  - SQL-level pre-filters: `price_range`, `shop_type`, `campus_zone_id` (via slug), and `category` (via `shop_category_assignments`), bounded to `MAX_DIRECTORY_FETCH = 200` with exact count + truncation notice if exceeded.
  - Batches supporting rows (`shop_category_assignments`, `shop_business_hours` for yesterday/today IST, `shop_hours_exceptions` for yesterday/today IST, `shop_live_status`, active `catalog_items` for offerings/search/starting price, cover `shop_media`) — **zero N+1 queries**.
  - Evaluates effective opening status consistently via `resolveEffectiveShopStatus`.
  - Applies case-insensitive search (`q`), availability filter (`status`), sorting (`recommended`, `name-asc`, `name-desc`, `newest`, `price-asc`), and pagination (`DIRECTORY_PAGE_SIZE = 12`).
  - Batch-signs **only** the cover image paths for the visible page (≤ 12 paths, 60s TTL).
  - Preserves URL params (`q`, `category`, `status`, `price`, `location`, `type`, `sort`, `page`), including mapping legacy `temporarily_unavailable` to `temporarily_closed`.

### Individual Shop Detail (`src/app/(public)/shops/[slug]/page.tsx`)
- Uses `getPublicShopBySlug = cache(...)` so `generateMetadata` and `ShopDetailPage` share **one** request-scoped database round-trip and signed URL batch.
- Returns `{ ok: true, data: null }` for invalid slugs, nonexistent shops, or unpublished/unverified/archived shops → invokes `notFound()`.
- Returns `{ ok: false, ... }` for missing configuration or database errors → renders `ErrorState` (never a misleading 404).
- Supports all three `catalog_mode` values (`menu`, `products`, `services`), category pills, within-catalog search, available-only switch, food-only dietary indicators, INR formatting with exact decimal precision, nullable enquiry-based prices, and `catalog_item_id` images.

---

## 4. Effective Operating Status Precedence (`Asia/Kolkata`)

Implemented in `src/features/shops/lib/effective-status.ts`:

1. **Active manual override (`shop_live_status`)**: wins when `status !== 'unknown'` and (`expires_at IS NULL` or `expires_at > now`). Marked `isConfirmed = true` with label *"Confirmed open"*, *"Confirmed closed"*, *"Busy now"*, or *"Temporarily closed"*.
2. **Dated exceptions (`shop_hours_exceptions`)**: for today's local IST date, replaces **all** regular intervals on that date (including regular overnight carryover). Overnight carryover from yesterday's exception is honored if not replaced. Marked `isConfirmed = false`.
3. **Regular weekly schedule (`shop_business_hours`)**: includes overnight carryover from yesterday (`closes_next_day = true`, covering `[00:00, closes_at)`). Missing rows for today return **`unknown`** (*"Hours unknown"*), **never** `closed`. Explicit `is_closed = true` returns *"Expected closed"*.
4. **`busy` is strictly manual**: never inferred from schedules.

---

## 5. Private Media Integration

- Private bucket `campus-images` remains **private** with 60-second signed URLs.
- `getAuthorizedImageUrls(paths)` in `src/features/media/lib/authorized-url.ts` uses the caller's request-scoped `createSupabaseServerClient()` (`createSignedUrls`), never the service-role key, deduplicates paths, and fails gracefully.
- `AuthorizedImage` (`src/features/media/components/authorized-image.tsx`) renders signed URLs via standard `<img>` (`referrerPolicy="no-referrer"`, never Next.js shared image optimization cache) with loading skeleton and clean fallback if absent or expired.
- Signed URLs are never stored in database columns.

---

## 6. Caching & Data Freshness

- Public routes (`/`, `/categories`, `/shops`, `/shops/[slug]`) use `export const dynamic = "force-dynamic";`.
- `src/lib/supabase/middleware.ts` sends `Cache-Control: private, no-store` on all dynamic responses, guaranteeing that:
  - Signed URLs never enter shared CDN or Next.js optimizer caches.
  - Revoked permissions, draft transitions, price updates, and manual status overrides take effect immediately on the next request.
  - Personalized/auth-dependent navigation headers are never cached across users.
- Future shopkeeper management workflows (later roadmap steps) can remain immediately fresh without stale-cache leaks; selective `revalidatePath` / `revalidateTag` can be considered later if public-only non-media metadata ever needs CDN caching.

---

## 7. Empty, Error & Sample-Data Strategy

- **No silent fallback to sample data**: If Supabase returns 0 published shops or a query fails, public routes honestly show an onboarding empty state or user-friendly `ErrorState` — never substituting `SAMPLE_SHOPS`.
- Legacy sample files (`src/features/shops/data/sample-shops.ts`, `sample-shop-details.ts`, `src/features/home/data/sample-homepage-data.ts`) remain isolated strictly for reference and `/design-system` previews.

---

## 8. Known Limitations

- Production `campus-images`, `shops`, `shop_categories`, `campus_zones`, and all related public tables currently contain **0 rows** until genuine NIT Rourkela campus data is onboarded.
- Directory fetching is bounded to `MAX_DIRECTORY_FETCH = 200` shops; full-text/indexed database search and SQL-side pagination beyond 200 shops belong to Step 28 (Advanced Search).
- Realtime live updates (`shop_live_status` subscriptions) are scheduled for Step 27.
- Student reviews, ratings, favourites, campus map pins, events, services directory, and ordering remain planned future phases.
