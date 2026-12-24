# Step 10 database security design

Step 11's local-only Storage security design is in
[STORAGE_ARCHITECTURE.md](STORAGE_ARCHITECTURE.md). Its private bucket policies
have not been applied to production; Step 10 remains verification pending.

`20261220000400_row_level_security.sql` and the approved follow-up
`20261220000410_weekly_span_execute.sql` are applied to the linked production
project. The latter grants authenticated callers EXECUTE on the table-free
function used by the business-hours generated column; anonymous callers remain
denied. Production authenticated and privileged API tests now pass. Step 10
remains verification pending for the browser/visual limitations documented below.

## Threat model and rules

Direct Supabase API callers may forge request bodies, shop IDs and user metadata.
Only the verified JWT identity (`auth.uid()`), database-controlled profile role /
account status and active shop assignments authorize writes. Anonymous users are
not a stored app role. All 14 tables retain enabled and FORCE RLS. Policy predicates
combine with column-level grants: RLS alone cannot protect role, approval or
publication fields. No table-level UPDATE grant is given to clients. Public browsing
requires a published and verified shop; closure status is not publication status.

The migration creates five narrow `campus_private` boolean/role helpers. They are
SECURITY DEFINER, owned by postgres, have fixed `pg_catalog` search paths and
fully qualified references. They derive caller identity from `auth.uid()` and
accept only a shop UUID where needed. They avoid recursive policies on profiles,
assignments and shops. The private schema receives USAGE for anon/authenticated;
only the five policy helpers receive EXECUTE. Existing timestamp/provisioning
helpers remain non-executable directly by clients. `current_authorization()` from
Step 9 remains the same narrow authenticated-only RPC. Four narrow admin RPCs
control shop state, account status, announcement state and
request review. Approval locks request/applicant rows and atomically records review,
promotes an eligible active applicant to shopkeeper and creates an active editor
assignment for an existing nonarchived shop. Rejection requires a reason. Admins
cannot review their own request or change their own account status through these
functions. No generic privileged SQL proxy is introduced.

## Policy inventory

All listed reads and writes below additionally pass table/column grants. “Manager”
means an active administrator or active shopkeeper with an active assignment to a
nonarchived shop. Ordinary users never receive management writes.

| Table | SELECT | INSERT | UPDATE | DELETE |
| --- | --- | --- | --- | --- |
| profiles | Own; admin all | Trigger only | Own active name/avatar only | Denied |
| campus_zones | Active public; admin all | Admin | Admin | Admin, FK-restricted |
| shop_categories | Active public; admin all | Admin | Admin | Admin, FK-restricted |
| shops | Published+verified public; manager all relevant | Admin draft creation | Manager permitted content fields; state via admin RPC | Denied |
| shop_category_assignments | Public shop+active category; manager | Manager | Manager, old/new shop checks | Manager |
| shopkeeper_assignments | Own; admin all | Admin | Admin role/status, immutable owner/shop | Denied |
| shopkeeper_access_requests | Own; admin all | Active own pending request | Admin review RPC only | Denied |
| catalog_categories | Active under public shop; manager | Manager | Manager, old/new shop checks | Manager |
| catalog_items | Active under active category/public shop; manager | Manager | Manager, old/new shop checks and composite FK | Manager |
| shop_business_hours | Public shop; manager | Manager | Manager, old/new shop checks | Manager |
| shop_hours_exceptions | Public shop; manager | Manager | Manager, old/new shop checks | Manager |
| shop_live_status | Unexpired override under public shop; manager | Manager | Manager status fields; shop ID immutable | Denied |
| shop_announcements | Published, started, unexpired under public shop; manager | Manager draft creation | Manager content/schedule; admin publication RPC | Manager |
| shop_media | Manager only pending Step 11 bucket design | Manager | Manager, old/new shop checks | Manager |

“Public” SELECT applies to anon and authenticated. Private tables are never
publicly readable. Profile role/status, assignment user/shop IDs, shop
publication/verification/featured state, request review metadata, announcement
publication, live-status updater and announcement creator are not client-writable.
Admin assignment status changes and transactional approval/role promotion are
available; no approval interface is implemented. The existing
constraints still enforce price bounds, same-shop catalog FKs, hour overlap,
assignment uniqueness and deletion restrictions. No Storage bucket or object policy
is created; media paths remain private until Step 11 settles bucket visibility.

## Verification and remaining work

Local rollback-only tests (`supabase/tests/row_level_security.sql`) pass as real
`anon` and `authenticated` PostgreSQL roles. They cover all 14 RLS/FORCE settings,
policy presence, key grants, public/draft visibility, private profiles, own profile
and request access, cross-shop denial, protected columns, admin shop/category and
assignment operations, suspension, multiple/revoked assignments and admin-only
publication/status/review RPCs. The Step 8 profile
trigger and Step 9 authorization role tests also pass with this migration present.
The test container had no network/ports and all fixtures rolled back. These are SQL
role tests, not production user tests. A local-only Supabase API stack then applied
the same migration and `tests/rls-api-local.cjs` passed direct anonymous, student,
shopkeeper and admin API calls, including cross-shop denial, protected publication
fields, admin publication and suspension. Temporary local users and shops were
confirmed removed; the local stack was stopped. The expanded suite includes shopkeeper B, disabled
accounts, archived rows, hidden categories and future announcements. Additional
adversarial permutations, especially duplicate approval and request impersonation,
remain recommended. After deployment, a read-only production anonymous API smoke
test passed; it confirmed public SELECT and denial of private table SELECT. Repeat
authenticated and privileged direct API tests against production only with
authorized controlled accounts; do not create privileged production accounts
without explicit authorization.

No broad grants were added for administrative operations. The current Step 9
service-role client remains server-only and is not used by normal reads/writes.
No application route was switched from demonstration data to database data.
Indexes from Step 7 support shop IDs, assignment shop/status, category and
announcement lookups; profile IDs are primary keys. No duplicate index was added.

Local `supabase/config.jsonc` was created for API testing; it is a local stack
configuration, not a production configuration change. The linked target and history
were inspected, only Step 10 was applied, all 14 RLS/FORCE settings and 50 policies
were confirmed, key grants and function ACLs were checked, and generated database
types were refreshed. Full production security verification still requires
authorized authenticated/privileged direct API tests and application regression
checks. Supabase's [RLS guide](https://supabase.com/docs/guides/database/postgres/row-level-security)
and [column security guide](https://supabase.com/docs/guides/database/postgres/column-level-security)
describe the two-layer enforcement used here.

The controlled production verification plan was approved. Initial fixture
creation was blocked while the local server-only credential was unconfigured;
the user subsequently configured it in ignored `.env.local`. Do not retrieve or
print project secrets through CLI output. The following paragraph records the
initial failed run, not the current outcome.

An approved controlled production run subsequently found a business-hours write
permission defect: `shop_business_hours.occupied_week` calls
`campus_private.weekly_span(...)` as a stored generation expression, but the
authenticated role has no EXECUTE on the function. An assigned shopkeeper's
direct API INSERT failed with `42501`. Student isolation, shopkeeper cross-shop
isolation, catalog and price checks passed before that failure. The runner
revoked and removed all test fixtures; independent read-only checks found none
remaining. No applied migration or security policy was modified. A new narrowly
scoped grant migration was then approved and applied before a repeated fixture
test.

## Current controlled production outcome (2026-12-21)

The grant was verified locally and in production. A second run with four new
temporary users, two unpublished draft/unverified shops and two assignments
passed genuine public-key authenticated API checks for student privacy and
escalation denial, both shopkeepers' own/cross-shop access and writes, catalog,
price and business-hours writes, administrator shop/RPC/assignment operations,
same-session assignment revocation and account suspension. No service-role
credential was used for permission assertions. The fixtures' exact identifiers
and cleanup state are in ignored
`supabase/.temp/step10-production-fixtures.json` (marker `7c51307ea2b3`).

Genuine browser logins on the local production build passed for student, both
shopkeepers and administrator, including auth-aware navigation, permitted and
denied placeholder routes, direct URL denial, refresh persistence and logout.
Desktop light-mode home, directory, sample detail, login, registration,
forgot-password, account and protected placeholders rendered correctly. No
shop-specific management route currently exists; browser revocation with an
open session, mobile/dark visual checks and deployed-frontend checks remain
unverified. Revocation with a retained session **did** pass at the API layer.

Cleanup revoked temporary privileges before deleting exact dependent rows,
assignments, shops and Auth users. Retained sessions were denied privileged
actions after cleanup. Independent read-only production SQL found zero fixture
users, profiles, shops, assignments, catalog categories/items and business-hours
rows. Final inspection confirmed 14/14 RLS+FORCE tables, 50 policies, protected
grants and synchronized migration history through `20261220000410`. No
existing legitimate users or shops were changed. See [STEP_10_REPORT.md](STEP_10_REPORT.md)
for the full result matrix and historical failure. Do not mark Step 10 fully
verified or begin Step 11 on the basis of the partial browser/visual checks.
