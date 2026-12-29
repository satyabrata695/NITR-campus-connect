# Step 26 — Announcements, Offers and Promotional Management

## Handover and Implementation Summary

Step 26 was implemented on `main` (base commit `30284fe`, repository
`https://github.com/satyabrata695/NITR-campus-connect.git`) and completed
across a handover where Codex finished static verification/documentation and
Antigravity resumed and executed all blocked local database, regression, and
interactive Chrome verification checks on the Windows host.

All Step 26 changes remain uncommitted and local-only pending explicit user
approval for production migration (`20261220001400_announcements_and_offers.sql`)
and push to `origin/main`.

### Inherited-Code Fixes Made During Verification

1. **`tests/step26-integration-local.cjs` (inherited integration suite fixes & expansion):**
   - Fixed invalid `catalog_items` fixture setup (`original_price: 100` with `price: 100`, which violated Step 22's `catalog_items_valid_discount_check` requiring `original_price > price` or `NULL`).
   - Fixed query referencing `futurePublic.data.title` (the `save_shop_announcement` RPC returns `{ id, publicationStatus, updatedAt, publishedAt }`, not `title`) to assert by `id`.
   - Fixed cleanup `finally` block so Supabase `PostgrestFilterBuilder` (`PromiseLike`) calls use `try { await ... } catch {}` instead of `.catch()`.
   - Fixed private Storage isolation test to attach an image to a **non-public** scheduled announcement (`show_upcoming_publicly = false`) when verifying `keeperB`, `student`, and `anon` are denied, while verifying `anon` can read a publicly announced upcoming image (`show_upcoming_publicly = true`).
   - Expanded test coverage to verify: all **21/21** public tables have `RLS` + `FORCE RLS`, `anon` column-level privacy (`moderation_note` denied), direct client write revocation on `shop_announcements` and `shop_announcement_items`, legacy Step 10 `admin_set_announcement_state` RPC revocation, optimistic concurrency (`40001`), lifecycle transitions (`toggle_pin`, `cancel_early`, `extend_expiry`, `archive`, `restore`), special-price offers on sold-out items (preserving `out_of_stock`), and archived-shop write locks.
2. **`src/components/motion/pour-scroll.tsx` (mobile hydration fix):**
   - Fixed a React hydration mismatch detected during mobile (`390×844`) Chrome verification where `PourReveal` read `window.innerWidth < 640` during render to clamp `transitionDelay`. Moved viewport delay clamping into `useEffect` so SSR and initial client hydration match cleanly with zero console errors.

## Feature Coverage

- **Shopkeeper & Admin Workspaces:** `/shopkeeper/shops/[shopId]/announcements` (promoted from upcoming sidebar placeholder to active navigation, with shop-switcher preservation and overview shortcut) and `/admin/shops/[shopId]/announcements` (linked from `/admin/shops/[shopId]/edit`).
- **9 Announcement & Offer Categories:** `general`, `important_notice`, `temporary_closure`, `opening_hours_update`, `new_product`, `restock` (notices) and `daily_special`, `discount_offer`, `festival_offer` (offers), with contextual shortcuts to `/hours` and `/status` that never auto-mutate shop hours or live status.
- **Lifecycle & Scheduling:** Draft, published, scheduled, active, expired, archived states derived deterministically in IST (`Asia/Kolkata`); supports pinning, optional `show_upcoming_publicly`, early cancellation (`cancel_early`), validity extension (`extend_expiry`), archiving, restoration to draft, optimistic concurrency (`40001`), unsaved-changes guard, publish confirmation, and live Public Preview.
- **Promotional Pricing & Overlap Enforcement:** Percentage, fixed INR, and special-price (default or per-item) discounts linked to up to 50 same-shop non-archived items via the 21st public table `public.shop_announcement_items`. Uses exact paise arithmetic, validates prices server-side, rejects overlapping published promotional discounts on shared items (`23P01`), and preserves deterministic Step 22 precedence (active unexpired Step 26 offer lowers price only when strictly cheaper; never raises price; expired/future offers never affect current prices).
- **Private Storage Images:** Optional WebP promotional images (5 MB / 1600 px) stored privately in `campus-images` at `shops/{shopId}/announcements/{announcementId}/{uuid}.webp` via `/api/media/announcement` (`POST` & `DELETE`), authorized strictly by `campus_private.can_read_image` with orphan cleanup.
- **Public Discovery & Integrations:** Replaced `/announcements` placeholder with full DB-backed discovery page (Active Offers, Daily Specials, Shop Notices, Upcoming Publicly Announced Promotions, Recently Published, search & filters, signed images, sold-out & closed-shop honesty, independent-platform notice); wired Homepage (`EventsAnnouncementsSection`) and individual shop pages (`/shops/[slug]`) with pinned notices, promo badges, promotional pricing, validity timestamps, and zero leakage of drafts, archived/moderated items, or private moderation notes.
- **Administrator Moderation & Auditing:** Admin-only `moderate_unpublish` and `moderate_archive` require a private moderation reason (hidden from `anon` via column-level privileges) and atomically log `'announcement_updated'` / `'announcement_moderated'` into `public.shop_admin_events`.

## Complete Local Verification Matrix

| Check | Result |
| --- | --- |
| Clean local migration replay (`npx supabase db reset --local`, 16/16 migrations on `127.0.0.1:54322`) | **PASS** — `20261220000100` through `20261220001400` applied cleanly with zero errors |
| Local PostgreSQL RLS + FORCE RLS & Storage bucket audit | **PASS** — **21/21** `public` tables have `RLS` + `FORCE RLS` enabled; `campus-images` bucket `public = false` |
| Step 26 local integration suite (`node tests/step26-integration-local.cjs`) | **PASS** — RLS, column privacy, direct write & legacy RPC revocation, scheduling, expiry, promo pricing, `23P01` overlap, `40001` concurrency, transitions, anon/student/cross-shop/suspended/revoked/archived denials, admin moderation audit, and private Storage isolation |
| Steps 21–25 local integration regression suites (`step21` through `step25`) | **PASS** — 5/5 suites passed with zero regressions |
| Interactive Chrome CDP verification (Desktop `1440×900` Light, Tablet `768×1024` Light & Dark, Mobile `390×844` Dark) | **PASS** — interactive offer creation + live price preview + publish confirmation, Public Preview, Admin moderation + private note, public `/announcements` (Active Offers, Daily Specials, Notices, Upcoming, signed WebP `naturalWidth > 0`, sold-out honesty, zero leakage), `/shops/[slug]` (`20% OFF`, `₹80` vs `₹100`, pinned notice, sold-out honesty), Homepage Caramel + Manrope/Bodoni Moda/Inter + NITR watermark + Liquid Pour regression, **0** console/runtime/hydration errors, **0** horizontal overflow across all 10 screenshots |
| Local fixture cleanup & Supabase shutdown | **PASS** — verified `0` users, `0` shops, `0` announcements, `0` announcement items, `0` admin events, `0` Storage objects; `npx supabase stop` succeeded cleanly |
| Complete unit test suite (`node --test tests/*.test.cjs`) | **PASS** — **105/105** (including 5/5 Step 26 unit tests) |
| TypeScript (`npm run typecheck`) | **PASS** — zero errors |
| ESLint (`npm run lint`) | **PASS** — zero warnings/errors (existing `next lint` deprecation notice remains) |
| Production build (`npm run build`) | **PASS** — all 57 routes compiled cleanly |
| Repository & build bundle secret scans (`repo-secret-scan.cjs`, `bundle-secret-scan.cjs`) | **PASS** — 416 repo files scanned (0 hits), 133 static JS bundles scanned (0 hits), `.env.local` gitignored |
| Git hygiene (`git diff --check`) | **PASS** — zero whitespace errors |

## Production Status & Remaining Holds

- **Not Yet Deployed to Production:** Migration `20261220001400_announcements_and_offers.sql` has **not** been applied to production Supabase (`ngfnzvtzlwimpspfsjzi`), and Step 26 has **not** been committed or pushed to `origin/main` (no Vercel deployment triggered). Production remains cleanly at Step 25 (`30284fe`, 15/15 migrations, 20/20 RLS+FORCE RLS tables).
- **Pre-Existing Platform Launch Holds (Carry-Forward):** Transitive `postcss` advisory under `next@15.5.31`, `next lint` deprecation notice, production SMTP configuration, Supabase Auth redirect allowlist confirmation, administrator MFA, and real campus shop onboarding remain documented separately.
- **Ready for Production Deployment Approval:** All mandatory Step 26 local database, security, regression, interactive browser, build, and secret-hygiene checks have passed. Awaiting explicit user approval to apply `20261220001400_announcements_and_offers.sql` to `ngfnzvtzlwimpspfsjzi` and commit/push Step 26 to `origin/main`.
