# NITR Campus Connect — Opening Hours and Special Schedule Management (Step 23)

This document details the Step 23 weekly opening hours, overnight/24-hour scheduling, dated holiday & special-schedule management, Asia/Kolkata (IST) status evaluation, and security architecture.

---

## 1. Routes and Entry Points

| Route | Guard | Purpose |
| --- | --- | --- |
| `/shopkeeper/shops/[shopId]/hours` | `requireShopAccess(shopId)` | Dedicated opening hours and special schedule workspace (promoted from `Soon` to active navigation in `ShopkeeperDashboardShell`, preserving `/hours` on shop switch). |
| `/admin/shops/[shopId]/hours` | `requirePermission("hours:manage-any")` | Administrator opening hours management workspace linked from `/admin/shops/[shopId]/edit` ("Manage hours"). |
| `/shops/[slug]` | Public (RLS: published + verified shops only) | Renders Today's schedule, regular weekly Monday–Sunday schedule (highlighting Today), lunch-break sessions, explicit `(next day)` overnight labels, `Open 24 hours`, upcoming special schedules/closures, next scheduled opening/closing transition, and `Schedule updated <IST>` when recorded. |

---

## 2. Database Architecture & Integrity (`20261220001100_opening_hours_management.sql`)

Step 23 reuses the existing `public.shop_business_hours`, `public.shop_hours_exceptions`, `campus_private.weekly_span`, and GiST overlap exclusion constraints (`business_hours_no_overlap`, `hours_exceptions_no_overlap`) without deleting any existing schedules:

- **`public.shops.schedule_updated_at`** (`timestamptz`, nullable): Server-managed timestamp (`SELECT`-only for `anon`/`authenticated`; zero `INSERT`/`UPDATE` client privileges) stamped atomically on schedule changes and used as the optimistic concurrency guard token (`40001`). Never fabricated for shops without recorded schedule updates.
- **Immutability & archived-shop write guards**:
  - Narrowed `UPDATE` grants on `shop_business_hours` and `shop_hours_exceptions` to exclude `shop_id`.
  - `BEFORE INSERT OR UPDATE OR DELETE` trigger `campus_private.guard_shop_schedule_write()` blocks `shop_id` reparenting (`23514`) and blocks writes on `archived` shops (`23514`) across both RPCs and direct PostgREST calls.
  - `AFTER INSERT OR UPDATE OR DELETE` trigger `campus_private.after_shop_schedule_mutation()` stamps `shops.schedule_updated_at` and logs active administrator direct API mutations into `public.shop_admin_events` (`event_type = 'schedule_updated'`) when not already summarized by a Step 23 RPC.
- **Transactional RPCs** (`SECURITY DEFINER`, `owner to postgres`, `set search_path = pg_catalog`, `authenticated`-only `EXECUTE`, `anon` denied):
  1. `public.replace_shop_weekly_hours(target_shop, entries, expected_schedule_updated_at, check_concurrency)` — locks shop `FOR UPDATE`, validates optimistic concurrency (`40001`), atomically replaces weekly rows while letting GiST `business_hours_no_overlap` (via `weekly_span`) reject any overlap including midnight and Saturday→Sunday wraparound (`23P01`) with full transaction rollback, stamps `schedule_updated_at`, and logs `'schedule_updated'` to `shop_admin_events` when called by an active admin.
  2. `public.upsert_shop_hours_exception_range(target_shop, start_date, end_date, sessions, is_closed, reason, replace_existing, expected_schedule_updated_at, check_concurrency)` — supports single-day and multi-day (up to 60 consecutive days) holidays/special hours, rejects overlapping dates (`23P01`) unless `replace_existing = true`, and always enforces GiST overlap exclusion against adjacent overnight carryover.
  3. `public.delete_shop_hours_exception_date(target_shop, target_date, expected_schedule_updated_at, check_concurrency)` — removes special-date exceptions atomically with concurrency checking and admin auditing.

---

## 3. Asia/Kolkata (IST) Evaluation & Precedence Rules

Implemented centrally in `src/features/shops/lib/effective-status.ts`:

1. **Campus Time Zone**: All evaluations convert the current UTC instant to `Asia/Kolkata` (`UTC+05:30`), independent of the visitor's browser or device time zone.
2. **Half-Open Interval Boundaries**: Operating sessions use `[opens_at, closes_at)`. At exact opening time, a shop is scheduled open; at exact closing time, it is scheduled closed.
3. **24-Hour Operation**: Represented as `opens_at = 00:00:00`, `closes_at = 00:00:00`, `closes_next_day = true`, displayed as `"Open 24 hours"` and `"Open 24 hours today"`.
4. **Overnight Carryover**: A session with `closes_next_day = true` (e.g., Friday `09:00 PM – 02:00 AM (next day)`) remains scheduled open past midnight on Saturday until `02:00 AM`, and likewise across Saturday→Sunday and Sunday→Monday boundaries.
5. **Precedence Order**:
   - **Priority 1 — Active manual live override (`shop_live_status`)**: Unexpired non-`unknown` overrides win and are clearly marked `isConfirmed: true` (`"Confirmed by shop update"`). Manual controls launch in Step 24.
   - **Priority 2 — Dated special schedule (`shop_hours_exceptions`)**: An exception on today's IST date replaces all regular weekly intervals for today (including regular overnight carryover). Yesterday's overnight exception carryover applies when today has no exception.
   - **Priority 3 — Regular weekly schedule (`shop_business_hours`)**: Includes yesterday's overnight carryover. Days with no rows return `status: "unknown"` (`"Hours unknown"`), never `"closed"`.
6. **Fine-Grained Schedule Metadata**: Computes `schedulePhase` (`open`, `between_sessions`, `closed`, `unknown`), `nextOpeningLabel` (scanning up to 14 days ahead in IST across both exceptions and regular hours), `nextClosingLabel`, and `nextTransitionLabel`, clearly distinguishing `"Expected open"` / `"Between operating sessions"` from shopkeeper-confirmed live availability.

---

## 4. Deferred Roadmap Scope

Intentionally deferred to later steps:
- Step 24: Manual live open/closed/busy override controls
- Step 25: Dedicated item availability & stock workspace
- Step 26: Shop announcements & promotional offers
- Step 27: Realtime schedule/status updates
- Future phase: Food ordering and payments
