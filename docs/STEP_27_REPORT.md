# Step 27 — Complete Supabase Realtime Integration and Core Functionality Milestone

## Summary

Step 27 implements the **Supabase Realtime integration** and completes **Phase D — Shop Management (Core Functionality Milestone)** on `main` (base commit `a8de6e7`, repository `https://github.com/satyabrata695/NITR-campus-connect.git`).

All Step 27 changes are **local-only and uncommitted** pending explicit user approval before applying `supabase/migrations/20261220001500_realtime_broadcast_foundation.sql` to production Supabase (`ngfnzvtzlwimpspfsjzi`) and pushing to `origin/main`.

---

## Implemented Components

### 1. Database Migration (`supabase/migrations/20261220001500_realtime_broadcast_foundation.sql`)
- Uses **Database-Triggered Scoped Invalidation Broadcast** via `realtime.send(..., private => true)` with **zero** public tables added to `supabase_realtime` publication (preventing raw row/column WAL streaming).
- Adds 4 least-privileged `SELECT`-only RLS policies on `realtime.messages` (`campus_rt_public_read`, `campus_rt_manage_shop_read`, `campus_rt_manage_user_read`, `campus_rt_manage_admin_read`) and **zero** `INSERT`/`UPDATE`/`DELETE` policies for `anon` or `authenticated` (blocking all client-spoofed broadcasts).
- Adds `campus_private.realtime_event_seq`, `campus_private.emit_realtime_invalidation` (with transaction-scoped deduplication so bulk price/availability updates emit **1** signal per `(topic, domain)` per transaction), and 11 `AFTER` triggers across `shops`, `shop_category_assignments`, `shop_live_status`, `shop_business_hours`, `shop_hours_exceptions`, `catalog_categories`, `catalog_items`, `shop_media`, `shop_announcements`, `shop_announcement_items`, `profiles`, and `shopkeeper_assignments`.
- Emits strictly sanitized 5-key envelopes (`eventId`, `seq`, `domain`, `shopId`, `emittedAt`) — never broadcasting row values, prices, moderation notes, storage paths, signed URLs, or internal user identities, and never emitting public events for draft/unverified entities.

### 2. Application Realtime Engine & Server Endpoints (`src/features/realtime/`)
- **Server endpoints:** `GET /api/time` (server-authoritative UTC ISO clock, `no-store`) and `GET /api/realtime/session-check` (live role/status/shop-assignment verification, `no-store`).
- **Centralized manager:** `src/features/realtime/lib/realtime-manager.ts` reuses the singleton `createSupabaseBrowserClient()`, reference-counts channels per topic (1 channel per page, never per shop card), syncs `supabase.realtime.setAuth()` on private channels and auth changes, enforces `RealtimeEventDeduplicator` (duplicate `eventId` & out-of-order `seq` rejection), recovers via bounded exponential backoff (`1s..30s`, max 6 retries -> `delayed`), triggers authoritative post-reconnect catch-up, and tears down all `manage:*` channels immediately on sign-out or permission revocation.
- **Time-based transitions:** `src/features/realtime/lib/time-transitions.ts` + `PublicRealtimeSync` schedule server-authoritative boundary refreshes for opening/closing hours, lunch breaks, overnight carryovers, holiday schedules, manual override expiry, and scheduled offer starts/expiries (with visibility-change recovery and without falsely confirming availability when `expectedRestockAt` passes).
- **UI & dashboard wiring:**
  - `RealtimeStatusBadge` (`Live`, `Connecting…`, `Reconnecting…`, `Offline`, `Updates delayed` + manual `Refresh`; never shows `Live` while disconnected).
  - Mounted `PublicRealtimeSync` on `/`, `/shops`, `/shops/[slug]`, and `/announcements` preserving scroll position, URL filters, and approved Caramel / Liquid Pour / NITR watermark / Light & Dark UI.
  - Mounted `ManagementRealtimeSync` + `RealtimeEditGuardProvider` in `ShopkeeperDashboardShell` and `AdminDashboardShell` with open-dialog/dirty-form conflict preservation (`"Concurrent update detected"`) and automatic `/access-denied` redirect upon live assignment revocation or account suspension.

---

## Complete Local Verification Matrix

| Check | Result |
| --- | --- |
| Clean local migration replay (`npx supabase db reset --local`, 17/17 migrations on `127.0.0.1:54322`) | **PASS** — `20261220000100` through `20261220001500` applied cleanly |
| PostgreSQL RLS, `realtime.messages` policies & publication audit | **PASS** — **21/21** `public` tables retain `RLS` + `FORCE RLS`; `supabase_realtime` publication has **0** raw tables; `realtime.messages` has RLS enabled, **4** `SELECT` policies, and **0** client `INSERT` policies |
| Step 27 local Realtime WebSocket integration (`node tests/step27-integration-local.cjs`) | **PASS** — private channel RLS isolation (anon/student/Shopkeeper A/Shopkeeper B/admin), spoofed `channel.send` blocked, sanitized payload keys verified, live status/availability/publish/moderation/unpublish events verified, bulk price update emitted **1** deduplicated signal, draft edits silent publicly, live revocation & suspension signals + RLS re-join denials verified. Measured DB→WebSocket invalidation latency: samples `[78ms, 54ms, 49ms, 80ms]`, **avg `65ms`**, max `80ms` |
| Multi-session interactive Chrome CDP verification (`scratch/step27-browser-verify.cjs`, 2 isolated contexts) | **PASS** — Anonymous Visitor open on `/shops/[slug]` updated automatically without manual reload for live status, sold-out availability, price update (`₹65`), and flash 20% offer (`₹52`) (dev-mode DB→WS→SSR UI latency: `2.47s–4.98s`); 7-second manual override auto-expired via server-authoritative timer with zero DB writes; concurrent-edit conflict banner preserved Shopkeeper's open dialog; admin shop unpublication transitioned open Visitor tab to unavailable; live assignment revocation auto-redirected active Shopkeeper tab to `/access-denied`; Offline simulation switched badge off `Live` and recovered back to `Live` on Online; Desktop Light (`1440×900`), Tablet Light (`768×1024`), Mobile Dark (`390×844`) verified with **0** console/runtime/hydration errors and **0** horizontal overflow |
| Steps 21–26 local integration regression suites (`step21` through `step26`) | **PASS** — **6/6** suites passed with zero regressions |
| Local fixture cleanup & Supabase shutdown | **PASS** — confirmed `0` users, `0` shops, `0` announcements, `0` announcement items, `0` admin events, `0` Storage objects; `npx supabase stop` succeeded cleanly |
| Full unit test suite (`node --test tests/*.test.cjs`) | **PASS** — **110/110** (including 5/5 Step 27 unit tests) |
| TypeScript (`npm run typecheck`) & ESLint (`npm run lint`) | **PASS** — zero errors, zero warnings (existing `next lint` deprecation notice remains) |
| Production build (`npm run build`) | **PASS** — 59 routes compiled cleanly (including `/api/time` and `/api/realtime/session-check`) |
| Secret & Git hygiene scans (`repo-secret-scan.cjs`, `bundle-secret-scan.cjs`, `git diff --check`) | **PASS** — 430 repo files scanned (0 hits), 139 `.next/static` bundles scanned (0 hits), `.env.local` gitignored, zero whitespace issues |

---

## Production Status & Remaining Holds

- **Not Yet Deployed to Production:** Migration `20261220001500_realtime_broadcast_foundation.sql` has **not** been applied to production Supabase (`ngfnzvtzlwimpspfsjzi`), and Step 27 has **not** been committed or pushed to `origin/main` (production remains cleanly at Step 26, commit `a8de6e7`).
- **Carry-Forward Public-Launch Holds:** Custom production SMTP, Supabase Auth redirect allowlist verification, administrator MFA, real NIT Rourkela shop onboarding, Supabase Free-tier Realtime connection capacity monitoring (200 peak concurrent connections), and the documented transitive `postcss` / `next lint` advisories remain tracked in [CORE_FUNCTIONALITY_MILESTONE.md](CORE_FUNCTIONALITY_MILESTONE.md).
- **Ready for Production Deployment Approval:** Awaiting explicit user approval before applying `20261220001500_realtime_broadcast_foundation.sql` to `ngfnzvtzlwimpspfsjzi` and pushing Step 27 to `origin/main`.
