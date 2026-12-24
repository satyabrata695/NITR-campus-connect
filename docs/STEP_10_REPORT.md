# Step 10 implementation report

**STEP 10 COMPLETED AND VERIFIED — production database and local-frontend browser checks**

Final outcome (2026-12-21): the remaining genuine browser test passed. A
temporary production Auth shopkeeper opened the assigned shop media route in
the same signed-in tab, its exact assignment was revoked by an authorized
administrative operation, and a refresh showed **Access denied** without the
uploader. A later authenticated production Storage API test also denied a
shopkeeper's protected upload and signed URL in its retained session after
assignment revocation. Both test batches were cleaned by exact IDs and
independently verified absent. Earlier mobile, dark-mode, cross-shop and
administrator-route browser checks remain valid. The frontend was tested
locally against production Supabase, not as a deployed public website. The
chronological notes below describe earlier pending states and are superseded
by this final outcome. The Next/PostCSS advisory remains an open security
issue with only temporary, conditional risk acceptance for controlled testing.

Current outcome (2026-12-21): the approved follow-up grant is deployed; the
second controlled production API run and exact-fixture cleanup passed. Genuine
browser role/route checks and desktop visual checks passed. Local phone-width
homepage/directory/sample-detail checks and a local `/design-system` dark-mode
check also passed. A temporary genuine production Auth account subsequently
passed assigned-shop and cross-shop browser checks, plus mobile/dark uploader
visual checks. Step 10 is **not** marked completed: permission revocation in
an open browser session remains unverified. The frontend is not
deployed; earlier browser checks used the local production build linked to
production Supabase.
The sections below retain the chronological audit trail, including the earlier
failed run that led to the grant correction.

The linked project has Steps 7–10 applied. Before Step 10 it had no public policies.
Step 8 live account tests covered basic auth; Step 9 isolated privileged-role
SQL tests passed, but no genuine privileged-browser account was used. Existing
14-table schema, FORCE RLS, grants, functions and generated types were audited.

New local files: `supabase/migrations/20261220000400_row_level_security.sql`,
`supabase/tests/row_level_security.sql`, `tests/rls-api-local.cjs`,
`tests/rls-api-production-readonly.cjs`, local `supabase/config.jsonc`,
regenerated `src/types/database.generated.ts`, and [DATABASE_SECURITY.md](DATABASE_SECURITY.md).
No earlier migration was edited. The local migration defines 50 policies across
all 14 tables, column-level grants, five private caller-derived helpers and four
narrow admin RPCs. It preserves default-deny private data, public
publication checks, active account/assignment checks and protected columns.

The copied Step 7–10 migrations executed in a fresh, offline, auto-removing
PostgreSQL 17.12 container. The rollback-only Step 10 suite passed as actual
anon/authenticated roles; Step 8 profile provisioning and Step 9 role tests passed
again. An initial test found that assigned shopkeepers could not update shops;
the migration was corrected before deployment and the clean run passed. A local
Supabase API stack applied the migration and direct
API tests passed for anonymous, student, shopkeeper and admin clients, including
cross-shop denial, protected publication fields and suspension. Temporary local
users/shops were confirmed absent after cleanup, and the stack was stopped. A real
privileged production-account browser test remains. The expanded SQL suite covers
two shopkeepers, multiple/revoked assignments,
disabled/missing profiles, hidden categories, future announcements, and admin-only
status/review operations. No administrative UI was added. See DATABASE_SECURITY.md for the full
policy matrix, limitations and deployment procedure.

After explicit approval, the CLI applied only
`20261220000400_row_level_security.sql` to production project
`NITR-campus-connect (ngfnzvtzlwimpspfsjzi)`. Migration history now lists Steps
7–10, and the next dry run is up to date. Read-only production catalog queries
confirmed 14 public tables, all with RLS and FORCE RLS, 50 operation-specific
policies, no anonymous write table grants, no authenticated table-level UPDATE
grants, denial of the checked protected columns, and expected ownership/search
paths/EXECUTE grants for the five helpers and four admin RPCs. A production
anonymous, read-only API smoke test passed public reads and denied private reads.
It created no accounts or records. No rollback-only fixture suite was run against
production. Local tests verified 14 tables with 50 policies and zero leftover
fixtures. TypeScript, ESLint and production build passed again after regenerating
types from the deployed schema.

Existing public UI still uses demonstration data. Authenticated and privileged
production direct-API tests, a genuine privileged-account browser test, and
production visual regression tests remain. No production test account was created.
Do not mark Step 10 fully verified or begin Step 11 until those checks are
appropriately authorized and completed.

## Controlled production verification attempt (pending)

Migration history was rechecked and still lists Steps 7–10 as applied. An
existing, already signed-in ordinary account reached `/account`; direct browser
navigation to `/admin` redirected to `/access-denied`. The local production build
connected to the linked Supabase project rendered the desktop homepage and the
12-entry demonstration shop directory. No existing account was modified. The
local test server was stopped after this check. This is not a deployed-frontend
visual test.

At that point, no temporary production users, shops, assignments or other fixture
records had been created. The local server-only `SUPABASE_SERVICE_ROLE_KEY`
setting was empty.
A request to reveal all project API keys through the CLI was blocked by the safety
review; it was not retried or bypassed. The available Supabase integration is not
installed and does not expose Auth user administration tools. Fixture-backed
authenticated, shopkeeper, administrator, suspension, revocation and cleanup
verification was therefore pending local credential configuration by the user.
No passwords, tokens or privileged keys were added to this report.

## Controlled production API run: business-hours permission defect

The user configured the server-only credential locally; a masked presence check
confirmed it was recognized without revealing its value. The approved four
temporary Auth users, two draft/unverified shops and two active assignments were
created under marker `6b1708f8d514`. Exact UUIDs and dependent test-row IDs were
recorded in ignored `supabase/.temp/step10-production-fixtures.json` (no secrets).
The script `tests/step10-production-controlled.cjs` used that credential only for
fixture administration and public-key clients with genuine password sign-ins for
permission assertions.

Passed before the failure: student own-profile access; other-profile privacy;
role/status escalation, self-assignment, official-shop write and admin-RPC
denials; shopkeeper A/B own-shop reads and cross-shop read/write isolation;
assigned-shop content update; shop publication and admin-RPC denial; shopkeeper
catalog-category/item creation, own price update and cross-shop price denial.
The assigned shopkeeper's first `shop_business_hours` INSERT failed with SQLSTATE
`42501`. The production `occupied_week` stored generated column calls
`campus_private.weekly_span(...)`, and `authenticated` currently lacks EXECUTE
on that function. PostgreSQL checks privileges on generated-column functions
when they run on write. This is a genuine permission defect requiring an approved
new migration, not an edit to already applied migrations. Administrator,
revocation, suspension and temporary-role browser tests were not reached.

The test runner's failure handler revoked temporary assignments and privileged
profile roles before deleting exact dependent rows, assignments, shops and Auth
users. It tested retained admin/keeper sessions after revocation and admin RPC
denial after deletion. Cleanup reported no failures. Independent read-only SQL
confirmed zero remaining Auth users, profiles, shops, assignments, catalog
categories and catalog items for this marker/recorded IDs. A later read-only
audit confirmed 14/14 tables with RLS+FORCE RLS, 50 policies, zero anonymous
write table grants, zero authenticated table-level UPDATE grants, and synchronized
Steps 7–10 migration history. The project remained verification pending at that
point; no security policy or migration was changed during that failed run.

## Approved correction and repeat production run (2026-12-21)

With explicit approval, a new migration
`20261220000410_weekly_span_execute.sql` granted `authenticated` EXECUTE on
the immutable, table-free `campus_private.weekly_span` function used by the
business-hours generated column. It did not grant anonymous access or edit any
applied migration or policy. The grant and anonymous denial passed on the local
Supabase stack; the rollback-only SQL suite and expanded direct local API suite,
including business-hours insert/update, passed. The local stack was stopped.
The production dry run listed only this migration; it was then applied once.
Read-only production inspection confirmed authenticated EXECUTE and anonymous
denial.

The repeat controlled run used four new temporary Auth users (student,
shopkeepers A/B, administrator), two draft/unverified shops and two assignments.
Marker `7c51307ea2b3` and the exact UUIDs of every fixture/dependent record
are in the ignored `supabase/.temp/step10-production-fixtures.json`; the
earlier cleaned marker is archived beside it. The service-role credential was
used for fixture administration and cleanup only. Permission assertions used
genuine signed-in clients and the public publishable key. Both shops stayed
unpublished. No existing legitimate account or shop was modified.

Production direct API results: **PASS** for student own profile, other-profile
privacy, role/status escalation denial, self-assignment denial, shop write
denial and admin-RPC denial; both shopkeepers' assigned-shop access and
cross-shop read/write denial; permitted content, catalog, price and
business-hours writes; cross-shop catalog/price/hours denial; protected
publication-field and admin-RPC denial; administrator shop, assignment and
narrow shop-state RPC operations; same-session assignment revocation and
account suspension enforcement. Shop-state RPC testing kept fixtures draft.

Genuine-account browser results on the local production build: student,
shopkeepers A/B and administrator sign-in, authentication-aware navigation,
permitted `/account`, `/shopkeeper` and `/admin` placeholders, direct-URL
denial/redirection for unauthorized roles, refresh session persistence and
logout **passed**. An isolated Incognito window kept the user's ordinary
browser session untouched. There is no shop-specific management route yet;
therefore that browser-route protection could not be tested. Same-session
revocation was verified at the API layer, not again through a browser page.

Desktop light-mode visual checks passed for home, demonstration shop directory,
one sample shop detail, login, registration, forgot-password, account and the
role-protected placeholders. The sample data remains illustrative and no
production fixture was published. Mobile layout, dark mode and a deployed
frontend remain unverified; no claim is made for them.

Cleanup **PASS**: the runner revoked temporary privileged access before deleting
exact dependent records, assignments, shops and Auth users, then confirmed
retained signed-in sessions could not perform privileged actions. Independent
read-only production SQL confirmed zero remaining Auth users, profiles, shops,
assignments, catalog categories, catalog items and business-hours rows for the
recorded fixture IDs. Final catalog checks confirmed 14/14 RLS+FORCE-protected
public tables, 50 policies, no anonymous write table grants, no authenticated
table-level UPDATE grants, and denied updates on checked protected columns.
Local and remote migration history both list `20261220000410` after Steps 7–10.
No local Supabase stack remains running. No Step 11 work began.

## Step 11 conditional-deployment prerequisite update

The user conditionally approved Step 11 deployment, but required final Step 10
browser checks first: assigned-shop route access, cross-shop denial, revocation
while a browser session remains active, protected administrator routes, mobile
responsiveness and dark mode. The earlier student/shopkeeper/admin browser
checks in this report remain valid, but none of these outstanding checks is
newly claimed as passed. No shop-specific management route existed at the
time of inspection. The in-app browser runtime and desktop browser-control
runtime were unavailable during this follow-up, so manual one-action-at-a-time
verification was requested. The user confirmed the local homepage loads and
reported no sideways overflow or unreadable content at phone width. Other
responsive/dark and privileged-route checks remain pending. No new production
test identity/shop has been
created under the conditional Step 11 approval. Step 10 remains **verification
pending**; Step 11 production migration has not been applied.

A narrow `/shopkeeper/shops/[shopId]/media` route was subsequently added in
Step 11, guarded by `requireShopAccess`. Genuine **local** Auth-cookie HTTP
tests passed own-shop access, cross-shop denial and same-session assignment
revocation. Next streamed the denial as a `200` response containing a
`NEXT_REDIRECT`/refresh to `/access-denied`, with no protected media content;
the test verifies that behavior. This is not a production browser result.
Manual checks reported the local homepage, shop directory and sample eatery
detail remain readable without sideways overflow at phone width (roughly
360–400 px). The user also inspected the local `/design-system` page in dark
mode: text, cards, buttons, inputs, icons and navigation remained readable,
and switching between light and dark worked. This is a local visual pass for
that page, not a claim that every route or production deployment was checked.
At that point, production shop-route and same-session revocation browser checks
were pending; the later partial results are recorded below.

The user explicitly accepted the documented Next 15/PostCSS exposure-reduction
measures as a temporary risk for continuing production verification, **not** as
a vulnerability fix. The audit finding remains open, with no major framework
upgrade or audit suppression. Step 11 migration history and read-only dry run
confirmed only `20261220000500` and `20261220000510` pending on project
`ngfnzvtzlwimpspfsjzi`; neither has been applied. Genuine production-account
live-session revocation browser verification still gates that deployment.

Under the approved temporary fixture plan, a dedicated test Auth user was
created via a private local password prompt and assigned only to temporary
shop A. Shops A and B were kept draft/unverified; their IDs and the account ID
are recorded in the ignored fixture manifest. In a genuine browser session
linked to production Auth, the user reported that shop A's media page loaded
and shop B's corresponding route showed **Access denied** without the uploader.
Assigned-shop access and cross-shop denial therefore **PASS**. The user also
confirmed the protected uploader's text, file picker, alt-text field and
buttons remain readable without sideways overflow at phone width and in dark
mode. The same shopkeeper session was denied `/admin` access. The exact
temporary shop A assignment was revoked while that browser session was open.
The local frontend then stopped unexpectedly, and no reliable browser result
was received after it restarted. **Same-session browser revocation is NOT
verified**; a later denial after deleting the account cannot establish it.
The temporary assignment, both draft shops, and the test Auth user were
removed by exact IDs. A separate read-only verification confirmed zero
remaining Auth users, profiles, shops, assignments, media and storage objects
for this fixture. The user's pre-existing account was inspected read-only and
not modified or included in fixture cleanup. The temporary password was never
printed or stored. Step 10 remains verification pending.
