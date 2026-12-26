# Step 16 Report: Shopkeeper Verification, Approval and Assignment

**Status: STEP 16 COMPLETED AND VERIFIED (Production migration applied, legacy bypasses closed, and remote security verified)**

---

## 1. Repository Audit Findings

- Existing Step 10 `admin_review_shopkeeper_request(target, decision, reason)` supported basic existing-shop approval (`editor` role only) and rejection, but lacked:
  1. Proposed new-shop handling (linking an existing shop OR creating a minimal `draft` + `unverified` shop atomically without public publication).
  2. Choice of `manager` vs. `editor` assignment role and mandatory manual ownership verification confirmation.
  3. Transactional assignment of activated Step 15 invitation accounts and multi-shop assignment/revocation RPCs (since `profiles.role` and `shopkeeper_assignments.assigned_by` are protected columns).
  4. Append-only private administrative accountability history (`shopkeeper_admin_events`).
- `src/app/shopkeeper/layout.tsx` previously checked only `requireRole("shopkeeper")`. Updated it to also require at least one active, non-archived shop assignment so revoking a shopkeeper's last assignment immediately removes portal access.

---

## 2. Features & Routes Implemented

- **Admin Review Queue (`/admin/shopkeeper-requests`)**: Database-backed queue with live counts across `Pending`, `Approved`, `Rejected`, `Withdrawn`, and `All`, functional search (`?status=...&q=...`), and empty/error states.
- **Individual Application Review (`/admin/shopkeeper-requests/[requestId]`)**: Displays minimum necessary applicant details (name, confirmed email via narrow admin-only RPC, account status, current role, message, prior requests, existing assignments, accountability log) plus confirmation-guarded **Approve & assign shop** (with manual verification checkbox, private verification note, `manager`/`editor` role, and existing-shop or minimal hidden draft shop resolution for proposed requests) and **Reject application** panels.
- **Shopkeepers & Activated Invitations (`/admin/shopkeepers`, `/admin/shopkeepers/[userId]/assignments`)**: Lists activated Step 15 invitations awaiting manual verification alongside shopkeepers and their assignments; supports assigning additional shops (preventing duplicates), revoking active assignments with explicit confirmation while preserving history and unrelated assignments, and inspecting the private accountability log.
- **Applicant & Shopkeeper Integration (`/account`, `/shopkeeper`)**:
  - `/account` lists active assigned shops with links to `/shopkeeper/shops/[shopId]/media` for approved shopkeepers and omits management links when all assignments are revoked.
  - `/shopkeeper` lists active assigned shops with scoped media links and redirects to `/access-denied` when zero active non-archived assignments remain.

---

## 3. Transactional Database Architecture & Migration Status

- Created minimal migration `supabase/migrations/20261220000700_shopkeeper_approvals_and_assignments.sql` (preserving all 8 prior migrations):
  - `public.shopkeeper_admin_events`: append-only accountability table with `ENABLE RLS` + `FORCE RLS`, `SELECT` restricted to `campus_private.is_admin()`, zero direct write grants.
  - Five narrow `SECURITY DEFINER` RPCs (`owner = postgres`, `search_path = pg_catalog`, `authenticated`-only execute, independent `campus_private.is_admin()` checks):
    - `admin_get_user_auth_summary(target_user)`
    - `admin_approve_shopkeeper_request(...)` (row-level `FOR UPDATE` locking on request + profile, blocks self-approval, atomic rollback on error)
    - `admin_reject_shopkeeper_request(target_request, reason)`
    - `admin_assign_shopkeeper(...)` (enforces `status = 'activated'` + `auth_user_id = target_user` when linked to an invitation, blocks duplicate active assignments with `23505`)
    - `admin_revoke_shopkeeper_assignment(target_assignment, revocation_note)`
- Regenerated `src/types/database.generated.ts` from the local schema.
- **Pre-deployment security gap remediation**: Audited legacy Step 10 operations before deployment and closed two confirmed bypass paths directly inside `20261220000700_shopkeeper_approvals_and_assignments.sql` (no additional migration file required):
  - Revoked `EXECUTE` on legacy `public.admin_review_shopkeeper_request(uuid, public.request_status, text)` from `public`, `anon`, `authenticated`, and `service_role`.
  - Revoked direct `INSERT`/`UPDATE`/`DELETE` grants on `public.shopkeeper_assignments` and dropped `shopkeeper_assignments_insert` / `shopkeeper_assignments_update` policies so no caller can bypass manual verification, non-self rules, atomic role promotion, or `shopkeeper_admin_events` logging.
  - Verified `manager` and `editor` permissions remain consistent across `campus_private.manage_shop()`, `canManageShop()`, and `docs/AUTHORIZATION.md`.
- **Migration status (Production `ngfnzvtzlwimpspfsjzi`)**:
  - Remote dry run confirmed only `20261220000700_shopkeeper_approvals_and_assignments.sql` was pending.
  - Applied via `npx supabase db push --remote --yes`; all **9 migrations** (`20261220000100` through `20261220000700`) are synchronized.
  - Read-only production catalog audit (`npx supabase db query --remote --read-only`) verified:
    - All **16 public tables** have `rls = true` AND `force_rls = true`.
    - `shopkeeper_admin_events` has admin-only `SELECT` policy (`campus_private.is_admin()`), zero `anon` privileges, and zero direct `INSERT`/`UPDATE`/`DELETE` grants.
    - `shopkeeper_assignments` has zero direct client `INSERT`/`UPDATE`/`DELETE` grants and retains only `shopkeeper_assignments_read`.
    - All 5 Step 16 RPCs have `owner = postgres`, `security_definer = true`, `search_path = pg_catalog`, `anon_exec = false`, `public_exec = false`, `auth_exec = true`; legacy `admin_review_shopkeeper_request` has `auth_exec = false`, `anon_exec = false`, `public_exec = false`.
    - Private Storage bucket `campus-images` (`public = false`) intact.
    - Production row counts unchanged: `profiles = 2`, `active_admins = 0`, `shops = 0`, `requests = 0`, `invitations = 0`, `assignments = 0`, `admin_events = 0`.

---

## 4. Verification Results

| Check | Result | Details |
| --- | --- | --- |
| Unit tests (`node --test`) | **PASS (47/47)** | `step16-approvals.test.cjs` + Step 8, 9, 12, 13, 14, 15 suites |
| TypeScript (`npm run typecheck`) | **PASS** | `tsc --noEmit` — 0 errors |
| ESLint (`npm run lint`) | **PASS** | `next lint` — 0 warnings, 0 errors |
| Production build (`npm run build`) | **PASS** | All 25 routes compiled cleanly |
| Local transactional & adversarial suite (`tests/step16-integration-local.cjs`) | **PASS** | Verified anon/student/suspended-admin/self-approval denial, manual-verification requirement, existing-shop approval + scoped access + cross-shop isolation, proposed-shop atomic rollback on invalid slug + hidden `draft`/`unverified` shop creation invisible to public `/shops`, concurrent `Promise.all([approve, reject])` locking (exactly 1 wins), rejection without privilege grant, activated vs. non-activated invitation assignment, multi-shop assignment + `23505` duplicate rejection, live session revocation of 1 shop (other preserved) and final shop (`/shopkeeper` denied, `/account` preserved), private `shopkeeper_admin_events` RLS, and full cleanup; local Supabase stopped |
| Remote DB history & read-only route checks (`ngfnzvtzlwimpspfsjzi`) | **PASS** | Confirmed all 9 remote migrations synchronized, all 16 public tables with RLS + FORCE RLS, legacy bypasses closed, private Storage intact, zero unintended rows created; verified all public routes (`200`), all protected routes including `/admin/shopkeeper-requests` and `/admin/shopkeepers` (`307` → `/login` with `no-store`), and `/api/health/supabase` (`200`, `status: connected`). |
| Live Vercel website verification | **NOT RUN (URL not in workspace)** | No `.vercel` directory, `vercel.json`, or deployed Vercel URL is stored in the repository; therefore the live Vercel deployment status for Step 15 could not be probed automatically. Provide the deployed Vercel URL if you want read-only live checks executed. |

---

## 5. Files Created & Modified

### Created
- `supabase/migrations/20261220000700_shopkeeper_approvals_and_assignments.sql`
- `src/features/admin/lib/approval-validation.ts`
- `src/features/admin/lib/approvals-core.ts`
- `src/features/admin/lib/approvals-server.ts`
- `src/features/admin/approval-actions.ts`
- `src/features/admin/components/request-review-panel.tsx`
- `src/features/admin/components/assignment-manager-panel.tsx`
- `src/app/admin/shopkeeper-requests/page.tsx`
- `src/app/admin/shopkeeper-requests/[requestId]/page.tsx`
- `src/app/admin/shopkeepers/page.tsx`
- `src/app/admin/shopkeepers/[userId]/assignments/page.tsx`
- `tests/step16-approvals.test.cjs`
- `tests/step16-integration-local.cjs`
- `docs/SHOPKEEPER_APPROVALS.md`
- `docs/STEP_16_REPORT.md`

### Modified
- `src/app/admin/page.tsx`
- `src/app/shopkeeper/layout.tsx`
- `src/app/shopkeeper/page.tsx`
- `src/app/(student)/account/page.tsx`
- `src/features/shopkeeper/lib/requests-server.ts`
- `src/types/database.generated.ts`
- `docs/ARCHITECTURE.md`
- `docs/AUTHORIZATION.md`

---

## 6. Manual Actions Required & Remaining Limitations

1. **Bootstrap initial production administrator**: Production still has `0` active administrators (`profiles = 2`). Follow `docs/AUTHORIZATION.md` after identifying the exact user UUID.
2. **Commit, push, and confirm Vercel deployment**: Authorize committing/pushing Step 16 (and share your Vercel deployment URL if you want read-only live checks run against the deployed site).
3. **Deferred roadmap steps**: Step 17 (Full Shopkeeper Dashboard) and Step 18 (Complete Administrator Dashboard) are intentionally not started.
4. **Unresolved Next.js 15 / PostCSS advisory (public-launch hold)**: Remains under conditional temporary mitigation (process only reviewed repository CSS with trusted plugins; no user-supplied CSS or untrusted source maps). Reassess before public launch.
