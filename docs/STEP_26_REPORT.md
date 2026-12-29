# Step 26 — Announcements, Offers and Promotional Management

## Handover and Implementation Summary

Step 26 was implemented on `main` (base commit `30284fe`, repository
`https://github.com/satyabrata695/NITR-campus-connect.git`) and completed
across a handover where Codex finished static verification/documentation and
Antigravity resumed and executed all local database, regression, interactive
Chrome browser, and approved production deployment verification checks.

Step 26 was deployed to production Supabase (`ngfnzvtzlwimpspfsjzi`), pushed to
`origin/main` at commit `edf0197`, and verified live on Vercel at
`https://campus-connect-teal-eta.vercel.app`.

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

## Production Deployment & Live Verification Results

| Production Check | Result |
| --- | --- |
| Linked Supabase project & dry run | **PASS** — confirmed `NITR-campus-connect` (`ngfnzvtzlwimpspfsjzi`), only `20261220001400_announcements_and_offers.sql` pending; `0` incompatible announcements |
| Production migration apply & synchronization (`npx supabase db push --remote`) | **PASS** — `20261220001400_announcements_and_offers.sql` applied cleanly; **16/16** migrations synchronized (`20261220000100`–`20261220001400`) |
| Production RLS + FORCE RLS & security audit (`ngfnzvtzlwimpspfsjzi`) | **PASS** — **21/21** `public` tables have `RLS` + `FORCE RLS`; `0` leaked private columns to `anon`; `0` client write grants on announcement tables; **3/3** `SECURITY DEFINER` RPCs (`authenticated`-only); legacy `admin_set_announcement_state` revoked (`anon=false`, `authenticated=false`); `shop_announcements` constraints (4/4), `23P01` overlap guard, `shop_admin_events` moderation audit type, and private `campus-images` bucket (`public = false`) + `can_read_image` verified |
| Production data integrity (zero temporary fixtures created) | **PASS** — existing production records unchanged before and after migration (`profiles=3`, `active_admins=1`, `shops=1`, `assignments=1`, `catalog_items=0`, `announcements=0`, `storage_objects=0`) |
| GitHub push (`origin/main`) | **PASS** — commit `edf0197` pushed exclusively to `https://github.com/satyabrata695/NITR-campus-connect.git` |
| Live Vercel deployment (`https://campus-connect-teal-eta.vercel.app`) | **PASS** — Step 26 deployed live; `GET /api/health/supabase` returned HTTP `200` (`"status": "connected"`); `/announcements` and `/shops` returned HTTP `200` |
| Live protected route & Storage API enforcement | **PASS** — unauthenticated `/shopkeeper/shops/[id]/announcements` and `/admin/shops/[id]/announcements` redirect to `/login`; unauthenticated `POST /api/media/announcement` rejected (`401`/`403`) |
| Live Caramel UI & Mobile `PourReveal` hydration check (Chrome CDP) | **PASS** — Warm Cream (`#f3e9d7`), Burnt Amber/Caramel (`#92501f`), Inter/Manrope/Bodoni Moda typography, NITR watermark, Liquid Pour SVG, and Step 26 bulletin intact; Desktop Light (`1440×900`) and Mobile Dark (`390×844`) on `/` and `/announcements` confirmed **0** console/runtime/hydration errors and **0** horizontal overflow |

## Remaining Carry-Forward Launch Holds

- **Pre-Existing Platform Launch Holds:** Transitive `postcss` advisory under `next@15.5.31`, `next lint` deprecation notice, production SMTP configuration, Supabase Auth redirect allowlist confirmation, administrator MFA, and real campus shop onboarding remain documented separately.
- **Next Step:** Step 26 is complete and production-verified. Step 27 has not been started and awaits separate user instruction.
