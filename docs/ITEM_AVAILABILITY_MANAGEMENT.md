# Item Availability and Sold-Out Management — NITR Campus Connect (Step 25)

Authoritative design, state definitions, expected restock rules, security invariants, and route documentation for **Step 25 — Complete Item Availability and Sold-Out Management**.

---

## 1. Routes & Modules

| Route / Module | Audience | Protection |
| --- | --- | --- |
| `/shopkeeper/shops/[shopId]/availability` | Assigned active shopkeepers | `requireShopAccess(shopId)` + `canManageShop(..., "catalog:manage-assigned")` |
| `/shopkeeper/shops/[shopId]/menu` (inline quick controls) | Assigned active shopkeepers | `requireShopAccess(shopId)` + `canManageShop(..., "catalog:manage-assigned")` |
| `/admin/shops/[shopId]/availability` | Active administrators | `requirePermission("catalog:manage-any")` + `canManageShop(..., "catalog:manage-assigned")` |
| `src/features/availability/lib/availability-validation.ts` | Shared validation | Zod schemas, adaptive copy (food/retail/service), IST restock validation (`<= 30 days`), message sanitization (`<= 160` chars), bulk deduplication |
| `src/features/availability/lib/availability-cores.ts` | Server cores | Pure testable authorization, validation, RPC invocation, and path revalidation cores |
| `src/features/availability/lib/availability-server.ts` | Server loader (`server-only`) | RLS-scoped `getShopAvailabilityWorkspace(shopId)` (never uses `service_role`) |
| `src/features/availability/availability-actions.ts` | Next.js Server Actions | `updateItemAvailabilityAction`, `bulkUpdateItemsAvailabilityAction` |

---

## 2. Availability States vs. Publication Lifecycle

Catalogue publication lifecycle (`is_active`, `is_archived`) remains **strictly separate** from item stock availability (`availability_status`):

| State (`public.availability_status`) | Public Label & Semantic Colour | Behaviour |
| --- | --- | --- |
| `'available'` | **Available** (Green — `status-open`) | Clears any stale `expected_restock_at`; included by the public **Available only** toggle |
| `'out_of_stock'` | **Sold out** (Red — `status-closed`) | Item stays visible publicly with its exact price and description intact (never deleted); excluded by **Available only** |
| `'temporarily_unavailable'` | **Temporarily unavailable** (Amber — `status-unavailable`) | Short pause or service interruption; supports optional public message & expected restock estimate; excluded by **Available only** |
| `'unknown'` | **Availability unknown** (Neutral — `muted`) | Unconfirmed stock state; clears message and restock estimate; excluded by **Available only** |
| `'low_stock'` *(legacy)* | **Limited stock** (Amber) | Retained in enum for backwards compatibility with prior records |

- **Draft & Archived Privacy**: Marking a `draft` (`is_active = false, is_archived = false`) item as `'available'` never exposes it publicly; `archived` (`is_archived = true`) items cannot have availability modified until restored to draft.
- **Shop Status vs. Item Availability Separation**: On public shop detail pages (`/shops/[slug]`), whenever the shop itself is closed, temporarily unavailable, or has unknown hours, an explicit notice clarifies that item availability reflects catalogue stock independently of whether the shop is currently open.

---

## 3. Expected Restock Times & Public Availability Messages

- Optional expected restocking date & time is entered in **`Asia/Kolkata` (IST)**, validated as strictly future and within **30 days**, stored as `timestamptz` (`catalog_items.expected_restock_at`), and rendered to students in IST labeled `(estimated)`.
- **No Auto-Confirmation**: Reaching `expected_restock_at` **never** automatically marks an item as confirmed `'available'` — an authorized shopkeeper or administrator must explicitly confirm restoration.
- Optional public messages (`catalog_items.availability_message`) are sanitized and bounded to **160 characters** (presets: `"Sold out for today"`, `"Available again after 5 PM"`, `"Fresh batch expected tomorrow morning"`, `"Service temporarily unavailable"`).
- **Privacy Invariant**: Editor names, emails, and user IDs (`availability_updated_by`, `catalog_availability_history.changed_by`) are never selected or exposed on public shop pages.

---

## 4. Database Architecture & Security (`20261220001300_item_availability_management.sql`)

- **Enum & Columns**:
  - Extends `public.availability_status` with `'temporarily_unavailable'` and `'unknown'`.
  - Adds `availability_message` (`<= 160` chars), `expected_restock_at`, and server-managed `availability_updated_at` & `availability_updated_by` on `public.catalog_items`.
  - Grants `authenticated` `INSERT`/`UPDATE` on `availability_message` and `expected_restock_at` only — `availability_updated_at` and `availability_updated_by` remain `SELECT`-only (anti-forgery `42501`).
- **20th Public Table — `public.catalog_availability_history`**:
  - Private append-only audit log with `RLS` + `FORCE RLS`, `SELECT`-only grant for `authenticated` under `campus_private.manage_shop(shop_id)`, and zero client `INSERT`/`UPDATE`/`DELETE` privileges.
  - Indexed on `(shop_id, created_at desc)` and `(catalog_item_id, created_at desc)`.
- **Atomic Triggers**:
  - `catalog_items_02_guard_availability` (`BEFORE INSERT OR UPDATE`): blocks availability edits on archived shops/items (`23514`), enforces message length & future `<= 30 days` restock bounds, clears restock on `'available'`/`'unknown'`, and stamps server-managed `availability_updated_at` + `availability_updated_by` ONLY when availability fields actually change.
  - `catalog_items_record_availability_history` (`AFTER INSERT OR UPDATE`): atomically appends every authenticated availability transition across RPCs, bulk updates, catalogue editor, and direct PostgREST writes.
  - Upgraded `campus_private.audit_admin_catalog_item()` logs active administrator availability updates atomically into `public.shop_admin_events` with `event_type = 'availability_updated'` (zero bypass paths, zero double-logging).
- **Transactional RPCs**:
  - `public.update_catalog_item_availability(...)` & `public.bulk_update_catalog_availability(...)` (`SECURITY DEFINER`, `owner to postgres`, `set search_path = pg_catalog`, `authenticated`-only `EXECUTE`, `anon` denied) enforce `campus_private.manage_shop(target_shop)`, deterministic `FOR UPDATE` locking, cross-shop rejection (`42501`), archived-item rejection (`23514`), optimistic concurrency (`40001`), and full transaction rollback on any failure.

---

## 5. Out of Scope (Reserved for Later Steps)

- Shop announcements and promotional offers (**Step 26**)
- Supabase Realtime push subscriptions (**Step 27**)
- Automated customer notifications (**Step 41**)
- Food ordering, cart, or payments
