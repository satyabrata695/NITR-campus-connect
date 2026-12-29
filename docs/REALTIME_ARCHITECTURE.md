# Realtime Architecture — NITR Campus Connect (Step 27)

## 1. Design Decision: Database-Triggered Scoped Invalidation Broadcast

NITR Campus Connect uses **Supabase Realtime Broadcast from the Database** (`realtime.send(..., private => true)`) combined with **Row Level Security on `realtime.messages`** and **authorized Next.js SSR revalidation (`router.refresh()`)**, rather than raw `postgres_changes` table streaming.

### Why Scoped Invalidation Broadcast Over Raw Postgres Changes

| Consideration | Postgres Changes (`supabase_realtime`) | Scoped Broadcast (`realtime.send` + RLS) |
| --- | --- | --- |
| **Payload Privacy** | Streams full table rows/columns (risking leaks of private columns, storage paths, or internal notes) | Emits **only** a 5-field sanitized invalidation envelope (`eventId`, `seq`, `domain`, `shopId`, `emittedAt`) |
| **Client Spoofing** | N/A | Zero `INSERT` policies on `realtime.messages` — **only** PostgreSQL `SECURITY DEFINER` triggers can emit |
| **Bulk Updates** | Emits 1 WAL event per modified row (e.g., 50 events for a 50-item bulk price update) | Transaction-scoped deduplication (`set_config(..., true)`) emits **1** invalidation per `(topic, domain)` per transaction |
| **Scaling** | Evaluates per-row RLS for every connected client on WAL write | Broadcast fan-out router with connection-time authorization on `realtime.messages` |
| **Data Consistency** | Client must reconstruct joins, signed Storage URLs, and Step 22/23/24/26 precedence rules | Client refetches authoritative server-computed SSR data preserving exact RLS, signed URLs, and pricing/schedule precedence |

Zero application tables are added to the `supabase_realtime` publication (`pub_tables = none`).

---

## 2. Channel Topology & `realtime.messages` RLS Authorization

All channels use `{ config: { private: true } }` so Supabase Realtime evaluates PostgreSQL RLS on `realtime.messages` (`extension = 'broadcast'`) before allowing a client to join.

| Topic Pattern | Permitted Roles (`SELECT` RLS) | Purpose |
| --- | --- | --- |
| `public:campus` | `anon`, `authenticated` | Homepage (`/`), Shop Directory (`/shops`), Public Announcements (`/announcements`) |
| `public:shop:<uuid>` | `anon`, `authenticated` **only if** `campus_private.public_shop(<uuid>)` | Individual public shop page (`/shops/[slug]`) |
| `manage:shop:<uuid>` | `authenticated` **only if** `campus_private.manage_shop(<uuid>)` | Shopkeeper & Admin shop workspaces (`/shopkeeper/shops/[id]/*`, `/admin/shops/[id]/*`) |
| `manage:user:<uuid>` | `authenticated` **only if** `<uuid> = auth.uid()` AND `campus_private.active_role() is not null` | Live permission revocation & account suspension signals |
| `manage:admin` | `authenticated` **only if** `campus_private.is_admin()` | Administrator dashboard oversight |

**Strict Write Lock:** Zero `INSERT`, `UPDATE`, or `DELETE` policies exist on `realtime.messages` for `anon` or `authenticated`. Browser clients cannot publish spoofed invalidation messages to any channel.

---

## 3. Event Contract

Every trigger calls `campus_private.emit_realtime_invalidation(p_topic, p_domain, p_shop_id)`, emitting event `"invalidate"` with the strict payload envelope:

```json
{
  "eventId": "550e8400-e29b-41d4-a716-446655440000",
  "seq": 42,
  "domain": "live_status | hours | catalog | pricing | availability | announcements | media | shop_lifecycle | permissions",
  "shopId": "<uuid | null>",
  "emittedAt": "2026-12-29T08:30:00.123Z"
}
```

- **Strict Data Minimization:** Never includes row fields, descriptions, prices, private moderation notes, price history reasons, storage paths, signed URLs, emails, or user identities.
- **Draft & Private Silence:** Triggers on `shops`, `catalog_categories`, `catalog_items`, `shop_media`, `shop_announcements`, and `shop_announcement_items` emit to `public:*` **only** when the affected shop is/was `published + verified` AND the affected entity is/was publicly visible. Draft shops, draft items, private categories, hidden scheduled announcements, and admin audit events never emit to public topics.
- **Monotonic Ordering & Deduplication:** `seq` is drawn from `campus_private.realtime_event_seq`. Clients track seen `eventId`s (bounded 300-item ring) and per-`(topic, shopId, domain)` highest `seq` via `RealtimeEventDeduplicator`, dropping duplicates and out-of-order packets deterministically while preventing concurrent transactions across different shops sharing `public:campus` from causing false drops.
- **Authorization Caching Defense-in-Depth:** Supabase Realtime caches `realtime.messages` `SELECT` RLS join checks in memory until disconnect or JWT refresh. Because broadcast envelopes contain zero business data, triggers cease emitting to `public:shop:<id>` immediately upon unpublication, management clients immediately tear down all `manage:*` channels on `permissions` signals (verified against `/api/realtime/session-check`), and every SSR/PostgREST refetch enforces real-time RLS, stale cached WebSocket connections cannot read unauthorized business data.

---

## 4. Client Subscription Manager & Connection Recovery

Centralized in [realtime-manager.ts](file:///c:/Users/padhi/Downloads/NITR%20campus%20connect/src/features/realtime/lib/realtime-manager.ts):

- **Singleton Reuse:** Reuses `createSupabaseBrowserClient()` and reference-counts channels by topic (1 channel per page; never 1 channel per shop card).
- **Auth Sync:** Syncs `supabase.realtime.setAuth(session.access_token)` before joining private channels and on `onAuthStateChange`; tears down all `manage:*` channels immediately on `SIGNED_OUT` or permission revocation.
- **Connection States:** `connecting`, `connected`, `reconnecting`, `offline`, `delayed` — rendered by [realtime-status-badge.tsx](file:///c:/Users/padhi/Downloads/NITR%20campus%20connect/src/features/realtime/components/realtime-status-badge.tsx). Never displays `"Live"` unless `state === "connected"`.
- **Bounded Backoff & Catch-Up:** Uses exponential backoff (`1s -> 2s -> 4s -> 8s -> 16s -> 30s`, max 6 retries) before transitioning to `delayed` with a manual `Refresh` control. On reconnection after any drop, triggers an authoritative refetch (`onReconnect`) to recover missed events.
- **Burst Coalescing & Hidden Tabs:** Trailing `250ms`–`300ms` debounce coalesces rapid updates; when `document.hidden === true`, automatic refreshes defer into a single catch-up refresh when the tab returns to visibility.

---

## 5. Server-Authoritative Time-Based Transitions

Implemented in [time-transitions.ts](file:///c:/Users/padhi/Downloads/NITR%20campus%20connect/src/features/realtime/lib/time-transitions.ts), [public-realtime-sync.tsx](file:///c:/Users/padhi/Downloads/NITR%20campus%20connect/src/features/realtime/components/public-realtime-sync.tsx), and [GET /api/time](file:///c:/Users/padhi/Downloads/NITR%20campus%20connect/src/app/api/time/route.ts):

- Computes `serverClockOffsetMs = Date.parse(serverNowIso) - Date.now()` from SSR `evaluatedAtIso` and `/api/time` (`Cache-Control: no-store`).
- Collects all known future transition boundaries (`effectiveStatus.nextTransitionIso`, `effectiveStatus.expiresAt`, announcement `startsAt` and `expiresAt`) and schedules **one** bounded timer at `earliestFutureBoundary + 600ms` (chunked at 30 minutes max to avoid 32-bit `setTimeout` overflow).
- Handles regular opening/closing hours, lunch breaks, overnight carryovers, special holiday hours, manual override expiry, and scheduled offer start/expiry cleanly in `Asia/Kolkata` without relying on background jobs or trusting the visitor's local system clock.
- Never automatically flips a sold-out item to `"available"` when `expectedRestockAt` passes.

---

## 6. Management Conflict Protection & Live Revocation

Implemented in [management-realtime-sync.tsx](file:///c:/Users/padhi/Downloads/NITR%20campus%20connect/src/features/realtime/components/management-realtime-sync.tsx), [realtime-edit-guard.tsx](file:///c:/Users/padhi/Downloads/NITR%20campus%20connect/src/features/realtime/components/realtime-edit-guard.tsx), and [GET /api/realtime/session-check](file:///c:/Users/padhi/Downloads/NITR%20campus%20connect/src/app/api/realtime/session-check/route.ts):

- When a remote update arrives on `manage:shop:<id>` while an edit dialog (`[role="dialog"]`) or dirty form (`useRegisterUnsavedForm`) is open, unsaved edits are preserved and a non-intrusive `"Concurrent update detected"` banner offers `Load latest` or `Keep editing`.
- When a `permissions` signal arrives on `manage:user:<uid>` (or a private channel join is rejected), the client calls `/api/realtime/session-check`; if the account was suspended or assignment revoked, all `manage:*` subscriptions are immediately torn down (`teardownPrivateChannels()`) and the user is redirected to `/access-denied` or `/login`.

---

## 7. Supabase Realtime Limits & Campus-Scale Budget

Documented Supabase Free-tier Realtime limits (verified against official Supabase documentation):
- **Peak concurrent connections:** 200 (Pro: 500+, scalable)
- **Messages per second:** 100/sec
- **Channels per connection:** 100
- **Channel joins per second:** 100/sec
- **Monthly message quota:** 2,000,000 messages/month

Because NITR Campus Connect opens **at most 1 public channel per active browser tab** (`public:campus` OR `public:shop:<id>`), deduplicates bulk mutations to **1 broadcast per transaction**, suppresses hidden-tab refreshes, and emits zero messages for draft/private edits, a single campus shop update generates 1 message per subscribed active tab — staying well within Free-tier limits for early campus rollout and scaling cleanly when upgraded to Pro for full-campus peak traffic (>200 simultaneous active tabs).

---

## 8. Production Deployment & Verification State

Migration `20261220001500_realtime_broadcast_foundation.sql` is applied to production Supabase (`ngfnzvtzlwimpspfsjzi`, **17/17** synchronized migrations, **21/21** `RLS` + `FORCE RLS` public tables, **4** `SELECT`-only policies and **0** client write policies on `realtime.messages`, **0** raw tables in `supabase_realtime`). Genuine anonymous `public:campus` WebSocket connectivity (`data-realtime-state="connected"`) was verified live on `https://campus-connect-teal-eta.vercel.app` (read-only); all end-to-end mutation, revocation, suspension, and spoofing workflows were verified against isolated local Supabase fixtures. See [STEP_27_REPORT.md](STEP_27_REPORT.md).
