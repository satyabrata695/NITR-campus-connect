# Announcements and Offers (Step 26)

## Scope

Step 26 adds shop-managed notices and promotional offers to the existing NITR
Campus Connect application. It reuses `shop_announcements`, the private
`campus-images` bucket, Step 22 catalogue pricing, the established authorization
context, and `shop_admin_events`. It adds `shop_announcement_items` to associate
offers or notices with items owned by the same shop.

## Shopkeeper workspace

- Routes: `/shopkeeper/shops/[shopId]/announcements` and
  `/admin/shops/[shopId]/announcements`.
- Supports general and important notices, temporary closures, opening-hour
  updates, new products, restocks, daily specials, discount offers, and festival
  offers.
- Supports drafts, publication, unpublication, archive, restore, pinning,
  scheduled starts, expiry, search, filtering, and a public preview.
- Offers support percentage, fixed INR, and special-price discounts, with up to
  50 linked items. Item-level special prices are supported.
- Optional photos are normalized to WebP and stored in the private
  `campus-images` bucket at announcement-scoped paths. Upload and metadata
  changes use server authorization and a transactional RPC.

## Price and overlap rules

Monetary input is limited to two decimal places and calculations use paise
integers in application code. Percentage and fixed discounts are calculated
from the item's regular price (`original_price` when present, otherwise `price`).
Special prices may be defined per linked item or as the offer default. A
promotional price must be nonnegative and strictly below the regular price.

On a shop page, an active Step 26 offer can lower the current Step 22 catalogue
price; it never raises that price. The database rejects overlapping published
promotions that target the same item in the same shop. Shop-row locking
serializes announcement mutations for this check.

## Public visibility

The public `/announcements` feed includes active entries and entries explicitly
marked for upcoming public preview, provided their shop is published and
verified. Draft, archived, expired, and non-public scheduled entries are
excluded. The homepage and shop pages show current published entries. Public
queries omit moderation notes and actor identities. Signed image URLs are only
issued after the Storage authorization helper confirms visibility.

Linked items retain their availability state. Sold-out and temporarily
unavailable items are labeled, and offer validity is displayed. Shop status is
shown independently so a closed shop is not represented as an available place
to visit.

## Authorization and audit

All new public tables use RLS and FORCE RLS. Direct client writes to announcement
tables are revoked; authenticated users use narrowly granted RPCs. RPCs check
the current active account and assigned-shop authority. Student and anonymous
writes, cross-shop item links, archived-shop writes, and non-admin moderation
are rejected. Admin moderation requires a private reason and writes the
moderation fields and `shop_admin_events` record in the same transaction.

## Migration and verification state

Migration `20261220001400_announcements_and_offers.sql` has passed clean local
PostgreSQL replay (`16/16` migrations, `21/21` public tables under RLS + FORCE
RLS), local PostgREST/RPC/Storage integration testing, Steps 21–25 regression
suites, interactive Chrome light/dark/responsive verification, unit tests
(`105/105`), typecheck, lint, production build, and secret scans.

It remains local-only and has **not** yet been applied to production
(`ngfnzvtzlwimpspfsjzi`) or pushed to `origin/main`. Production deployment
awaits explicit user approval. See [STEP_26_REPORT.md](STEP_26_REPORT.md) for
the full verification matrix and carry-forward launch holds.
