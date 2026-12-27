# NITR Campus Connect — Price Management and Price History (Step 22)

This document describes the Step 22 advanced price management, discount control, atomic bulk update, and append-only price history architecture.

---

## 1. Routes and Entry Points

| Route | Guard | Purpose |
| --- | --- | --- |
| `/shopkeeper/shops/[shopId]/pricing` | `requireShopAccess(shopId)` | Dedicated pricing workspace for assigned shopkeepers (promoted from `Soon` to active navigation in `ShopkeeperDashboardShell`, preserving `/pricing` across shop switches). |
| `/admin/shops/[shopId]/pricing` | `requirePermission("catalog:manage-any")` | Administrator pricing workspace linked from `/admin/shops/[shopId]/edit` ("Manage pricing"). |
| `/shops/[slug]` | Public (RLS: published + verified shops, active non-archived items only) | Renders current INR price, unit, valid discounted selling price with strikethrough regular price and savings pill (`Save ₹X · Y% off`), distinct `₹0 · Free` vs `Price on enquiry`, and confirmed `Price updated <IST date>` when `price_updated_at` is present. |

---

## 2. Database Schema and Integrity (`20261220001000_price_management_and_history.sql`)

### 2.1 `public.catalog_items` Additions & Constraints

- **`price_updated_at timestamptz` (nullable)**: Managed exclusively by `BEFORE INSERT OR UPDATE` trigger `catalog_items_stamp_price_updated_at`. Existing rows without a recorded price change stay `NULL` (never fabricated).
- **Discount invariant (`catalog_items_valid_discount_check`)**:
  ```sql
  original_price is null
  or (price is not null and price > 0 and original_price > price)
  ```
  - **Free item**: `price = 0.00`, `original_price = NULL`.
  - **Price on enquiry**: `price = NULL`, `original_price = NULL`.
  - **Discounted item**: `original_price = regular_price`, `price = discounted_selling_price`, with `0 < price < original_price`. Prevents 0% discounts, negative prices, `>= 100%` discounts, or discounts without a regular price.

### 2.2 Append-Only `public.catalog_price_history` (18th Public Table)

- Protected by `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`.
- **Client privileges**: `SELECT`-only for `authenticated` under `campus_private.manage_shop(shop_id)`. Zero `INSERT`, `UPDATE`, or `DELETE` grants for `public`, `anon`, or `authenticated` — guaranteeing strict immutability.
- **Automatic atomic capture**: `AFTER INSERT OR UPDATE` trigger `catalog_items_record_price_history` (`SECURITY DEFINER`, `owner to postgres`, `set search_path = pg_catalog`) records every price, discount, or unit change regardless of whether it originated from `update_catalog_item_price`, `bulk_update_catalog_prices`, the Step 21 catalogue editor, or a direct authorized PostgREST `UPDATE`.
- **Administrator accountability**: Because both Step 22 RPCs update `public.catalog_items` inside the same transaction, Step 21's `catalog_items_audit_admin_mutation` trigger automatically logs administrator price edits into `public.shop_admin_events` (`event_type = 'catalog_updated'`) alongside `public.catalog_price_history`.

### 2.3 Transactional Pricing RPCs

Both RPCs are `SECURITY DEFINER`, `owner to postgres`, `set search_path = pg_catalog`, granted `EXECUTE` strictly to `authenticated`, and verify `campus_private.manage_shop(target_shop)` + non-archived shop/item status:

1. **`public.update_catalog_item_price(...)`**:
   - Acquires a row-level `FOR UPDATE` lock on the target item scoped to `target_shop`.
   - Verifies optimistic concurrency when `expected_updated_at` is supplied (raises `40001` on stale update).
   - Validates exact `numeric(12,2)` bounds (`₹0` to `₹9,99,999.99`, max 2 decimals) and strict discount inequality.
   - Sets transaction-local `campus.price_change_source = 'single'` and `campus.price_change_reason` before updating `catalog_items`.

2. **`public.bulk_update_catalog_prices(...)`**:
   - Supports `set_fixed`, `increase_fixed`, `decrease_fixed`, `increase_percent`, and `decrease_percent` for 1–200 items per batch.
   - Locks all requested items in deterministic `ORDER BY id FOR UPDATE` order and rejects any batch containing items outside `target_shop` (`42501`).
   - Validates every item's archived state, optimistic concurrency (`40001`), enquiry-only compatibility, and resulting `numeric(12,2)` range (`₹0`–`₹9,99,999.99`).
   - Preserves existing discounts only if strictly valid after adjustment (`0 < new_price < original_price`); clears invalidated discounts cleanly.
   - Rolls back the entire transaction atomically if any single item fails.

---

## 3. Privacy & Public Display Invariants

- Public pages (`/shops/[slug]`) never query `public.catalog_price_history` and never expose draft/archived items, editor names, or internal change reasons.
- Management history views resolve actor display names strictly through the caller's RLS-scoped `profiles` read (never `service_role`), falling back to `"Authorized editor"` when another user's profile row is hidden by RLS.
- Step 21 `/menu` updates (`updateCatalogItemAction`) preserve active discounts when non-price fields change and cleanly clear invalidated `original_price` when a direct menu price edit invalidates an existing discount.

---

## 4. Deferred Roadmap Scope

The following remain intentionally deferred to their scheduled roadmap steps:
- Step 23: Opening hours management
- Step 24: Live operational status updates
- Step 25: Dedicated item availability & stock workspace
- Step 26: Scheduled offers and promotional campaigns
- Step 27: Realtime pricing/status subscriptions
- Step 32: Cross-shop price comparison
- Future phase: Cart, food ordering, and online payments
