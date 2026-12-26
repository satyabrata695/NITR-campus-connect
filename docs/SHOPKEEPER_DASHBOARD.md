# Shopkeeper Dashboard

> **Status**: Implemented and verified in Step 17 (`NITR Campus Connect`).
> **Database Migration**: None required — reuses the existing 16-table schema, Step 10 RLS, Step 11 private `campus-images` Storage, and Step 12 `Asia/Kolkata` effective opening-status engine.

---

## 1. Dashboard Architecture & Navigation

The shopkeeper portal (`/shopkeeper/*`) uses a dedicated responsive dashboard shell (`src/features/shopkeeper/components/shopkeeper-dashboard-shell.tsx`) mounted in `src/app/shopkeeper/layout.tsx`:

- **Desktop**: Persistent left sidebar (`w-72`) with NITR Campus Connect branding, assigned-shop selector, active workspace links, clearly labelled upcoming tools, account link, public-site link, and `LogoutButton`.
- **Mobile**: Compact sticky top bar with a slide-over navigation drawer (`Sheet`) and touch-friendly controls.
- **Active working destinations**:
  - **Overview** (`/shopkeeper` and `/shopkeeper/shops/[shopId]`)
  - **My Shops** (`/shopkeeper/shops`)
  - **Photos & Gallery** (`/shopkeeper/shops/[shopId]/media`)
  - **Account** (`/account`) & **Sign out**
- **Upcoming tools (non-clickable `Soon` indicators)**: Shop Information (Step 20), Menu & Products (Step 21), Prices (Step 22), Opening Hours (Step 23), Live Status (Step 24), Item Availability (Step 25), and Announcements & Offers (Step 26). No broken or misleading management links are rendered.

---

## 2. Assigned-Shop Retrieval & Shop Switching

- `getShopkeeperAssignedShopsOverview()` and `getShopkeeperShopDashboardDetail(shopId)` (`src/features/shopkeeper/lib/dashboard-server.ts`, `server-only`, React `cache()`) run exclusively through the caller's request-scoped `createSupabaseServerClient()` under Step 10 RLS (never `createSupabaseAdminClient()`).
- Only active assignments on non-archived shops (`publication_status !== 'archived'`) are returned.
- **Shop switching**: For multi-shop accounts, the sidebar `<select>` switches between actively assigned shops and navigates to `/shopkeeper/shops/[shopId]` (or `/shopkeeper/shops/[shopId]/media` when switching from the gallery route). Client state or URL parameters are never trusted as authorization; every route and Server Action independently calls `requireShopAccess(shopId)` / `canManageShop(context, shopId)`.

---

## 3. Metrics, Operating Status & Publication Awareness

- **Real database metrics only**: Total catalogue items, available vs. unavailable item counts, catalogue category count, shop photograph count, and active announcement count. Zero fabricated orders, revenue, sales, ratings, or customer analytics.
- **Operating hours & effective status**: Reuses `resolveEffectiveShopStatus()` (`src/features/shops/lib/effective-status.ts`) in `Asia/Kolkata`, honoring active manual overrides, dated exceptions, multiple daily sessions, and overnight carryover. Explicitly indicates whether status is manually confirmed, schedule-derived, or unknown.
- **Publication & verification awareness**: Clearly distinguishes `Draft` / `Published` and `Unverified` / `Pending` / `Verified` states. Draft or unverified shops display an explicit non-public notice and omit the public shop-page link; `View public page` appears only when `publication_status = 'published'` AND `verification_status = 'verified'`. Shopkeepers cannot self-publish or self-verify.

---

## 4. Private Media & Gallery Integration

- Reuses Step 11's private `campus-images` bucket, `ImageUploader`, `AuthorizedImage` (plain `<img>` with `referrerPolicy="no-referrer"`, 60-second signed URLs), `POST /api/media/shop`, `PUT /api/media/shop/[mediaId]`, `DELETE /api/media/shop/[mediaId]`, and `public.set_shop_cover_image(target_shop, target_media)` via `setShopCoverImage` (`src/features/shopkeeper/dashboard-actions.ts`).
- `ShopGalleryManager` supports uploading cover/gallery/menu photos, selecting a cover photo, replacing photos, and deleting photos with an accessible Radix `Dialog` confirmation.

---

## 5. Authorization, Caching & Integration with Steps 20–27

- **Authorization**: `ShopkeeperLayout` enforces active `shopkeeper` role AND at least one active non-archived assignment; per-shop routes and actions independently call `requireShopAccess(shopId)` / `canManageShop(context, shopId)`. Revoking a single assignment immediately denies that shop while preserving other active shops; revoking the final assignment immediately denies `/shopkeeper` while preserving ordinary `/account` access.
- **Caching**: All dashboard routes are `force-dynamic` and middleware emits `Cache-Control: private, no-store` so private shop/draft data and 60s signed URLs never enter shared public caches.
- **Steps 20–27 readiness**: Each future management module plugs directly into `/shopkeeper/shops/[shopId]/<module>` inside `ShopkeeperDashboardShell`, flipping its sidebar entry from `Soon` to an active route while reusing `requireShopAccess(shopId)` and `getShopkeeperShopDashboardDetail(shopId)`.
