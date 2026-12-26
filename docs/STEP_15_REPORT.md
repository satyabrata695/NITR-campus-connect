# Step 15 Report: Administrator-Created Shopkeeper Accounts

**Status: STEP 15 COMPLETED AND VERIFIED**

---

## 1. Repository Audit Findings

- Existing Step 8–10 authentication, server-side authorization (`requireRole("admin")`, `requirePermission`), and `createSupabaseAdminClient()` (`server-only`) provided the foundation for privileged invitations.
- Existing `public.shopkeeper_access_requests` is strictly for self-service applicant requests (Step 14) and should not be overloaded for administrator invitations.
- Added `"shopkeepers:invite"` permission exclusively to the `admin` role in `src/features/authorization/permissions.ts`.
- Created minimal private migration `supabase/migrations/20261220000600_shopkeeper_invitations.sql` for durable, admin-only invitation tracking (`requested`, `sent`, `failed`, `activated`, `existing_account`, `expired`, `revoked`), enforced by FORCE RLS, a unique active-email partial index, and a narrow `mark_own_shopkeeper_invitation_activated()` RPC. Applied and verified locally; **not yet applied to production pending explicit user approval**.

---

## 2. Invitation Mechanism & Authorization

- **Admin UI (`/admin/shopkeepers/invite`)**: Protected by both `AdminLayout` (`requireRole("admin")`) and explicit `requirePermission("shopkeepers:invite")`. Includes full name, email, optional internal onboarding note, required shopkeeper consent checkbox, loading/validation states, structured outcome banners, and a private *Recent invitations* tracker.
- **Privileged Server Action (`inviteShopkeeper` in `src/features/admin/actions.ts`)**:
  - Independently verifies `getCurrentUser()`, `AUTHORIZATION_CONTEXT_READY === "true"`, `getCurrentAuthorizationContext()`, `role === "admin"`, `account_status === "active"`, and `hasPermission(context, "shopkeepers:invite")`.
  - **Step A (Reserve)**: Inserts a `requested` row via the admin's RLS-enforced `createSupabaseServerClient()` to prevent duplicate or simultaneous active invitations (`23505`) before calling Supabase Auth.
  - **Step B (Dispatch)**: Invokes `createSupabaseAdminClient().auth.admin.inviteUserByEmail(email, { data: { full_name }, redirectTo: "${origin}/auth/invite" })`. Administrators never choose, view, or store shopkeeper passwords; no tokens or links are returned or logged.
  - **Step C (Reconcile)**: Updates the row to `sent` (with `auth_user_id`, `sent_at`, `expires_at`), `existing_account` (leaving existing accounts completely untouched), or `failed` (with sanitized `failure_code`, releasing the active lock for safe retry). Partial failures between Auth and DB are reported honestly (`sent_partial`).
- **Invitation Acceptance (`/auth/invite` & `/accept-invite`)**:
  - Verifies token-hash (`verifyOtp`), PKCE (`exchangeCodeForSession`), or default GoTrue implicit redirect (same-origin `POST /auth/invite` verifying `user.invited_at` + immediate URL hash scrubbing).
  - Sets a short-lived HttpOnly `nitr_invite_session=1` marker (`Cache-Control: private, no-store`, `Referrer-Policy: no-referrer`).
  - `completeInvitePassword()` validates password confirmation, updates the password, consumes the marker, calls `mark_own_shopkeeper_invitation_activated()`, and redirects to `/account?welcome=invited` (never `/shopkeeper`).
  - Invited accounts remain least-privileged (`role = 'student'`, zero `shopkeeper_assignments`, zero `shops` created) until Step 16 verification and assignment.

---

## 3. Verification Results

| Check | Result | Details |
| --- | --- | --- |
| Unit tests (`node --test`) | **PASS (44/44)** | `step15-invitations.test.cjs` + Step 8, 9, 12, 13, 14 suites |
| TypeScript (`npm run typecheck`) | **PASS** | `tsc --noEmit` — 0 errors (with regenerated `src/types/database.generated.ts`) |
| ESLint (`npm run lint`) | **PASS** | `next lint` — 0 warnings, 0 errors |
| Production build (`npm run build`) | **PASS** | All 26 routes compiled cleanly |
| Local Supabase + Mailpit integration (`tests/step15-integration-local.cjs`) | **PASS** | Verified local migration apply, anonymous/student/shopkeeper/suspended-admin denial on `/admin/shopkeepers/invite` and RLS, active admin invite + genuine Mailpit email delivery, duplicate `23505` block, least-privileged `student` profile + zero assignments, existing-account safety (no overwrite/duplicate), activation RPC isolation, `/shopkeeper` denial after activation, expired `/accept-invite` state, and full cleanup of temporary users, invitations, and Mailpit messages; local Supabase stopped cleanly |
| Read-only production check (`ngfnzvtzlwimpspfsjzi`) | **PASS** | Verified `/`, `/shops`, `/register`, `/verify-email`, `/shopkeeper-request`, `/accept-invite`, `/design-system` (`200`), `/account`, `/account/shopkeeper-requests`, `/admin`, `/admin/shopkeepers/invite`, `/shopkeeper` (`307` → `/login` with `no-store`), and `/api/health/supabase` (`200`, `status: connected`). **Zero production invitations or accounts were created.** |

---

## 4. Files Created & Modified

### Created
- `supabase/migrations/20261220000600_shopkeeper_invitations.sql`
- `src/features/admin/lib/invitation-validation.ts`
- `src/features/admin/lib/invite-shopkeeper-core.ts`
- `src/features/admin/lib/invitations-server.ts`
- `src/features/admin/actions.ts`
- `src/features/admin/components/invite-shopkeeper-form.tsx`
- `src/app/admin/shopkeepers/invite/page.tsx`
- `src/app/admin/shopkeepers/invite/loading.tsx`
- `src/app/auth/invite/route.ts`
- `src/features/auth/invite-actions.ts`
- `src/features/auth/components/accept-invite-form.tsx`
- `src/app/(auth)/accept-invite/page.tsx`
- `tests/step15-invitations.test.cjs`
- `tests/step15-integration-local.cjs`
- `docs/SHOPKEEPER_INVITATIONS.md`
- `docs/STEP_15_REPORT.md`

### Modified
- `src/features/authorization/permissions.ts`
- `src/app/admin/layout.tsx`
- `src/app/admin/page.tsx`
- `src/app/(student)/account/page.tsx`
- `src/types/database.generated.ts`
- `docs/ARCHITECTURE.md`
- `docs/AUTHENTICATION.md`

---

## 5. Required Manual Actions (Before Production Invitations)

1. Review and approve applying `supabase/migrations/20261220000600_shopkeeper_invitations.sql` to the linked production Supabase project (`ngfnzvtzlwimpspfsjzi`).
2. Add `<your-app-origin>/auth/invite` to Supabase Auth **Redirect URLs** (and optionally configure the custom token-hash Invite template documented in `docs/SHOPKEEPER_INVITATIONS.md`).
3. Ensure a verified custom SMTP sender is configured in Supabase Auth before inviting real campus shopkeepers.
4. Bootstrap an initial production administrator via the documented SQL procedure in `docs/AUTHORIZATION.md` if not already configured.

---

## 6. Remaining Limitations & Ongoing Advisory

- **Step 16 (Approval & Shop Assignment)**, **Step 17 (Shopkeeper Dashboard)**, and **Step 18 (Full Admin Dashboard)** remain out of scope for Step 15.
- **Unresolved Next.js 15 / PostCSS advisory (public-launch hold)**: Remains under documented temporary risk acceptance (only reviewed repository CSS with trusted plugins; no user-supplied CSS or untrusted source maps; no unapproved major Next.js upgrade). Reassess before public launch.
