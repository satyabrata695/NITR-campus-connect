# Step 9 implementation report

**STEP 9 IMPLEMENTED — AUTHORIZATION VERIFICATION PENDING**

## Audit and prerequisites

The existing database has database-controlled profile roles (student,
contributor, shopkeeper, admin), account status (active, suspended, disabled),
shopkeeper assignments (manager/editor; pending/active/revoked) and access requests.
Step 7 and 8 migrations were verified in remote history. The Step 8 live signup,
login, refresh, logout, password reset and replay checks were user-observed; full
visual/accessibility and time-based expiry remain unverified. No Git metadata was
available. Public browsing and demo data remain unchanged.

## Implementation

Added a centralized typed permission matrix and `hasPermission`/`canManageShop`.
Server-only utilities validate Auth identity, call a caller-derived authorization
function, validate the result, and fail closed on missing/invalid data. Guards for
active account, role, permission and shop access are reusable. Admin/shopkeeper
placeholder layouts now require their respective role; no management mutation or
dashboard was added. Account status enforcement is gated until the new function is
deployed. Trusted navigation additions are likewise gated. Access denied has a
publicly safe explanatory page. See [AUTHORIZATION.md](AUTHORIZATION.md) for the
permission matrix, trust model, assignment semantics and bootstrap procedure.

## Migration and security

`supabase/migrations/20261220000300_authorization_context.sql` was approved and
applied remotely. It adds only a narrow authenticated RPC function deriving
identity from `auth.uid()`. No table grants, generic proxy or RLS weakening.
`AUTHORIZATION_CONTEXT_READY` defaults false and was enabled only in the verified
local environment. No administrator
promotion, production privileged account, commit or push occurred. Step 10's
comprehensive RLS remains separate. Direct protected server operations do not
exist yet; any future operation must independently call authorization guards.

## Verification and blockers

Four local permission unit tests pass: nonactive accounts, student/contributor
denial, assigned/unassigned/archived shop behavior, and admin status enforcement.
Both rollback-only SQL test files **passed** after Docker became available. An
offline PostgreSQL 17.12 container received all three migrations. Tests invoked
the RPC as the actual authenticated database role and checked pending/active/revoked
assignments, metadata resistance, active admin, suspension and direct self-promotion/
self-assignment denial. Fixture counts were zero after rollback; the temporary
container was removed. No remote role/profile mutation or privileged
account test was attempted. Catalog verification confirmed the function exists,
owner postgres, fixed search path, SECURITY DEFINER, authenticated-only EXECUTE,
and unchanged forced RLS/direct-client-grant denial. CLI read-only role could not
call the RPC, but the user's signed-in student account loaded `/account`. Types were
regenerated from the remote schema. Typecheck, ESLint and production build passed.
Anonymous HTTP checks: `/` and `/shops` returned 200; `/account`, `/admin` and
`/shopkeeper` returned 307 to login. The user then signed in with the existing
controlled account: `/account` loaded, while `/admin` and `/shopkeeper` both showed
Access denied. This live test verifies the student path, not admin/shopkeeper
allow paths or assignment revocation behavior.

Database-level privileged-role verification is complete. A genuine privileged
browser account was not created, promoted or assigned, so admin/shopkeeper allow
routes are not end-to-end verified. Do not begin Step 10 without explicit approval.
