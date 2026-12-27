# Live Shop Status Management — NITR Campus Connect (Step 24)

Authoritative design, precedence, expiry policy, security invariants, and route documentation for **Step 24 — Complete Live Shop Status Management**.

---

## 1. Routes & Modules

| Route / Module | Audience | Protection |
| --- | --- | --- |
| `/shopkeeper/shops/[shopId]` (`QuickStatusBar`) | Assigned active shopkeepers | `requireShopAccess(shopId)` + `canManageShop(..., "status:manage-assigned")` |
| `/shopkeeper/shops/[shopId]/status` | Assigned active shopkeepers | `requireShopAccess(shopId)` + `canManageShop(..., "status:manage-assigned")` |
| `/admin/shops/[shopId]/status` | Active administrators | `requirePermission("status:manage-any")` + `canManageShop(..., "status:manage-assigned")` |
| `src/features/status/lib/status-validation.ts` | Shared validation | Zod schemas, expiry presets (`30m`, `1h`, `2h`, `next_transition`, `custom` IST), 72h cap, `> 12h` explicit confirmation |
| `src/features/status/lib/status-cores.ts` | Server cores | Pure testable authorization, validation, RPC invocation, and revalidation cores |
| `src/features/status/lib/status-server.ts` | Server loader (`server-only`) | RLS-scoped `getShopLiveStatusWorkspace(shopId)` (never uses `service_role`) |
| `src/features/status/status-actions.ts` | Next.js Server Actions | `setShopLiveStatusAction`, `clearShopLiveStatusAction` |
| `src/features/shops/lib/effective-status.ts` | Shared status engine | Precedence calculation in `Asia/Kolkata`, `nextTransitionIso`, `formatRelativeFreshness`, `statusSummaryLine` |

---

## 2. Status Precedence & Automatic Expiry Fallback

Effective shop status is evaluated dynamically in **`Asia/Kolkata` (IST, UTC+05:30)** via `resolveEffectiveShopStatus()`:

1. **Active, unexpired manual override** (`public.shop_live_status` where `status <> 'unknown'` and `expires_at` is null or strictly later than `now`).
2. **Date-specific special operating schedule** (`public.shop_hours_exceptions` for today, or yesterday's overnight carryover when today has no exception).
3. **Regular weekly operating hours** (`public.shop_business_hours` for today and yesterday's overnight carryover).
4. **Unknown** (`status = 'unknown'`, `"Status unknown — opening hours not provided"`) whenever no reliable manual override or published hours exist.

When a manual override passes `expires_at`, the status engine automatically ignores it and falls back cleanly to the shop's special or regular schedule without requiring a background worker or cron job.

---

## 3. Override Duration Policy & Public Messages

- **Quick Status Controls** (`QuickStatusBar` on `/shopkeeper/shops/[shopId]`):
  - **Open now**: 2-hour manual confirmation (`change_source = 'quick'`)
  - **Closed**: 2-hour manual confirmation (`change_source = 'quick'`)
  - **Temporarily unavailable** (DB enum `temporarily_closed`): 1-hour pause (`change_source = 'quick'`)
  - **Follow schedule**: Clears active override early (`clear_shop_live_status`)
  - Multi-shop keepers see an explicit `Target: <Shop Name>` badge so actions always clearly identify their target shop.
- **Dedicated Status Workspace** (`/shopkeeper/shops/[shopId]/status` & `/admin/shops/[shopId]/status`):
  - Duration presets: **30 minutes**, **1 hour**, **2 hours**, **Until next scheduled transition** (computed deterministically in IST via `nextTransitionIso`), and **Custom date & time (IST)**.
  - **Minimum duration**: 5 minutes (`MIN_OVERRIDE_MINUTES = 5`).
  - **Maximum duration**: **72 hours / 3 days** (`MAX_OVERRIDE_HOURS = 72`), enforced both in Zod validation and inside PostgreSQL (`guard_shop_live_status_write` trigger and `set_shop_live_status` RPC) so abandoned manual overrides never remain active indefinitely.
  - **Long-override confirmation**: Any override longer than **12 hours** (`LONG_OVERRIDE_CONFIRM_HOURS = 12`) requires checking an explicit confirmation box before saving, and recommends using **Opening Hours -> Special Schedules** for holidays or multi-day closures.
- **Optional Public Status Message**:
  - Sanitized (ASCII control characters stripped, whitespace normalized) and capped at **160 characters** in both Zod and PostgreSQL (`shop_live_status_message_length_check`).
  - Suggested presets: `"Closed for lunch"`, `"Opening late today"`, `"Temporarily closed for maintenance"`, `"Shop will reopen at 5 PM"`, `"Closed because of a private event"`.
  - **Privacy invariant**: Shopkeeper and administrator names, emails, and user IDs are **never** rendered on public pages (`/` homepage Campus Live, `/shops` directory, `/shops/[slug]` shop detail).

---

## 4. Database Architecture & Security (`20261220001200_live_status_management.sql`)

- **`public.shop_live_status` hardening**:
  - `shop_live_status_message_length_check`: `status_message is null or length(btrim(status_message)) <= 160`.
  - Least-privileged direct grants: `authenticated` may only `INSERT (shop_id, status, status_message, expires_at)` and `UPDATE (status, status_message, expires_at)`. Direct attempts to forge `updated_at`, `updated_by`, `created_at`, or `shop_id` fail with PostgreSQL `42501`.
  - `BEFORE INSERT OR UPDATE` trigger `shop_live_status_01_guard_write`: blocks `shop_id` reparenting (`23514`), blocks writes against `archived` shops (`23514`), clears `status_message`/`expires_at` on `'unknown'`, stamps server-managed `updated_by = auth.uid()` and `updated_at = clock_timestamp()` for all authenticated callers, and enforces non-null future `expires_at <= now + 72 hours` for all active manual overrides.
- **`public.shop_status_history` (19th public table)**:
  - Private append-only audit log with `RLS` + `FORCE RLS`.
  - `SELECT`-only grant for `authenticated` governed by `campus_private.manage_shop(shop_id)`. Zero `INSERT`/`UPDATE`/`DELETE` privileges for `anon` or `authenticated`.
  - Populated atomically by `AFTER INSERT OR UPDATE` trigger `shop_live_status_after_mutation` across both RPC calls and direct authorized PostgREST updates.
- **Atomic Administrator Auditing**:
  - `public.shop_admin_events` extended with `event_type = 'status_updated'`.
  - `shop_live_status_after_mutation` automatically records every active administrator live-status mutation into `public.shop_admin_events` inside the same PostgreSQL transaction (zero bypass paths).
- **Transactional RPCs**:
  - `public.set_shop_live_status(...)` and `public.clear_shop_live_status(...)` (`SECURITY DEFINER`, `owner to postgres`, `set search_path = pg_catalog`, `authenticated`-only `EXECUTE`, `anon` denied) enforce `campus_private.manage_shop(target_shop)`, row-level `FOR UPDATE` locking on `shops` and `shop_live_status`, and optimistic concurrency checks (`40001`).

---

## 5. Out of Scope (Reserved for Later Steps)

- Item-level live availability toggling (**Step 25**)
- Shop announcements and offers publishing (**Step 26**)
- Supabase Realtime push subscriptions on `/live` (**Step 27**)
- Crowd indicators, food ordering, cart, or payments
