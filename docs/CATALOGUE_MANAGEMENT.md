# Catalogue Management — NITR Campus Connect (Step 21)

Complete documentation for the Step 21 menu, product, and service catalogue management system across shopkeeper workspaces, administrator tools, private image Storage, and public shop pages.

---

## 1. Overview & Adaptive Modes

Every shop has an independent catalogue workspace that automatically adapts its terminology, placeholders, default item type, and dietary controls based on `shops.shop_type` and `shops.catalog_mode` (`getCatalogWorkspaceCopy` in `src/features/catalog/lib/catalog-validation.ts`):

| Shop / Catalogue Type | Workspace Heading | Default `item_type` | Dietary Classification Controls |
| --- | --- | --- | --- |
| Restaurants (`restaurant`, `menu`) | **Menu Management** | `food` | Enabled (`Vegetarian`, `Non-vegetarian`, `Egg`, `Vegan (explicitly confirmed)`) |
| Cafes & Canteens (`cafe-canteen`, `menu`) | **Food & Beverage Management** | `food` | Enabled |
| Retail Shops (`retail-store`, `products`) | **Product Management** | `product` | Hidden (and rejected by Zod + DB constraint for non-food items) |
| Printing, Laundry & Repair Services (`print-stationery`, `repair-service`, `services`) | **Service Catalogue Management** | `service` | Hidden (and rejected by Zod + DB constraint for non-food items) |

Ordering, cart, checkout, payments, price-change history (Step 22), opening hours (Step 23), live status (Step 24), dedicated quick availability (Step 25), announcements (Step 26), and Realtime subscriptions (Step 27) are intentionally deferred to their dedicated roadmap steps.

---

## 2. Routes & Entry Points

| Route | Guard | Purpose |
| --- | --- | --- |
| `/shopkeeper/shops/[shopId]/menu` | `requireShopAccess(shopId)` + RLS | Shopkeeper catalogue workspace (promoted from `Soon` to active sidebar navigation in `ShopkeeperDashboardShell`, plus shortcut on `/shopkeeper/shops/[shopId]`) |
| `/admin/shops/[shopId]/menu` | `requirePermission("catalog:manage-any")` + RLS | Administrator catalogue workspace linked from `/admin/shops/[shopId]/edit` ("Manage catalogue") |
| `/shops/[slug]` | Public (RLS-enforced) | Live public catalogue displaying only active items in active categories for verified + published shops, with category tabs, within-shop search, INR prices/units, dietary badges, item photos, and honest empty state (`"Menu or product information has not been added yet."`) |

---

## 3. Lifecycle States & Data Integrity

### Categories (`public.catalog_categories`)
- Each shop maintains its own independent categories (unique case-insensitive name per shop via `23505`).
- Operations: create, rename, edit optional description, adjust `sort_order`, archive (`is_active = false`), and restore (`is_active = true`).
- **Active-item archive guard**: `BEFORE UPDATE OF is_active` trigger `catalog_categories_prevent_archive_with_active_items` (`campus_private.prevent_archive_category_with_active_items()`) raises `23514` if an attempt is made to archive a category that still contains active catalogue items.
- **Cross-shop isolation**: Composite foreign key `catalog_items_category_fk` `(shop_id, catalog_category_id) -> catalog_categories(shop_id, id)` blocks cross-shop category assignment (`23503`).

### Items (`public.catalog_items`)
- **Three lifecycle states** enforced by `catalog_items_active_not_archived_check` (`check (not (is_active and is_archived))`):
  - **Active** (`is_active = true, is_archived = false`): Eligible for public display on `/shops/[slug]` (when the parent category is active and the shop is `published` + `verified`).
  - **Draft** (`is_active = false, is_archived = false`): Visible only to authorized shopkeepers and administrators; hidden from public pages and public Storage reads.
  - **Archived** (`is_active = false, is_archived = true`): Preserved for historical integrity and auditability; hidden from public pages and public Storage reads. Restoring an archived item returns it to **Draft** (`is_active = false, is_archived = false`) for review before re-activation.
- **Pricing**: Exact monetary values stored in PostgreSQL `numeric(12,2)` with `currency = 'INR'`; optional `unit` (e.g. `per plate`, `per page`, `per kg`). Blank price is stored as `NULL` ("Price on enquiry") — never coerced to `₹0`.
- **Dietary classification**: `public.dietary_type` supports `'veg'`, `'non-veg'`, `'egg'`, and `'vegan'`. Both `catalogItemCreateSchema`/`catalogItemUpdateSchema` and PostgreSQL `check (dietary_type is null or item_type = 'food')` prevent dietary tags on non-food items.
- **No unrestricted permanent deletion**: `DELETE` grants and delete policies on `public.catalog_categories` and `public.catalog_items` are revoked in migration `20261220000900_catalogue_management.sql` (`42501` for both shopkeepers and administrators).

---

## 4. Private Item Image Storage Integration

Catalogue item photographs reuse the verified Step 11 private `campus-images` bucket (`public = false`):

- **Upload**: `POST /api/media/shop` (`kind = "item"`, `shopId`, `itemId`, `altText`, `file`) validates CSRF origin, caller authorization (`canManageShop`), item ownership (`catalog_items.shop_id = shopId`), magic-byte MIME/dimension limits via `sharp`, converts to WebP, and stores under `shops/{shopId}/items/{itemId}/{uuid}.webp`.
- **Replace / Delete**: `PUT /api/media/shop/[mediaId]` and `DELETE /api/media/shop/[mediaId]` enforce identical shopkeeper/admin ownership checks and automatic orphan Storage cleanup on failure.
- **Read Visibility**: `shop_media_public_read` and `campus_private.can_read_image` expose item photos publicly **only** when the shop is `published` + `verified`, the item is `is_active = true`, and its category is `is_active = true`. Draft and archived item photos remain inaccessible to public visitors.

---

## 5. Authorization & Administrative Accountability

- **Server-side & RLS defense in depth**:
  - Shopkeepers can inspect and modify catalogues only for shops with an active assignment (`assignment_status = 'active'`, `account_status = 'active'`, `publication_status <> 'archived'`).
  - Account suspension or assignment revocation takes effect immediately on the next request and at PostgreSQL RLS evaluation.
  - Anonymous visitors and students cannot view draft/archived items or perform any catalogue writes (`42501`).
- **Administrator audit trail (atomic DB triggers — zero bypass paths)**:
  - Three `AFTER` `SECURITY DEFINER` PostgreSQL triggers (`catalog_categories_audit_admin_mutation`, `catalog_items_audit_admin_mutation`, and `shop_media_item_audit_admin_mutation`) automatically and atomically record `'catalog_updated'` entries in `public.shop_admin_events` inside the **same database transaction** whenever an active administrator inserts/updates a category or item, or inserts/updates/deletes an item photograph (`catalog_item_id IS NOT NULL`).
  - No client-callable audit-forging RPC is exposed, direct client `INSERT` on `public.shop_admin_events` remains revoked, and neither Server Actions nor direct PostgREST writes can bypass audit logging.
  - Column-level `UPDATE` grants revoke `shop_id` mutation on both `catalog_categories` and `catalog_items` (backed by `BEFORE UPDATE` immutability triggers).
