# Step 15 Report: Administrator-Created Shopkeeper Accounts

**Status: STEP 15 COMPLETED AND VERIFIED (Production migration applied and verified; production email delivery not tested per authorization scope)**

---

## 1. Repository Audit & Pre-Deployment Hardening

- Reused Step 8–10 authentication, server-side authorization (`requireRole("admin")`, `requirePermission`), and server-only `createSupabaseAdminClient()`.
- Added `"shopkeepers:invite"` permission exclusively to the `admin` role in `src/features/authorization/permissions.ts`.
- Hardened invitation acceptance prior to production migration so the HttpOnly cookie marker is **never sufficient on its own**:
  - `nitr_invite_session` is bound directly to the verified recipient's `user.id`.
  - Both `/auth/invite`, `/accept-invite`, and `completeInvitePassword()` independently verify: (1) `supabase.auth.getUser()`, (2) `Boolean(user.invited_at)`, (3) `nitr_invite_session === user.id`, and (4) PostgreSQL `public.has_active_shopkeeper_invitation()` confirming an active, non-expired `sent` row in `public.shopkeeper_invitations` matching `auth.uid()` and the verified JWT email.
  - `public.mark_own_shopkeeper_invitation_activated()` transitions only the caller's own live `sent` row matching their JWT email to `activated`, blocking replay (`has_active_shopkeeper_invitation()` immediately returns `false`).

---

## 2. Production Migration Results (`ngfnzvtzlwimpspfsjzi`)

- **Pre-deployment checks**:
  - Confirmed linked production project: `NITR-campus-connect` (`ngfnzvtzlwimpspfsjzi`).
  - Confirmed remote dry run (`npx supabase db push --remote --dry-run`) showed **only** `20261220000600_shopkeeper_invitations.sql` pending.
- **Migration execution**:
  - Applied `20261220000600_shopkeeper_invitations.sql` via `npx supabase db push --remote --yes`.
  - Confirmed all 8 migrations (`20261220000100` through `20261220000600`) are synchronized between local and remote (`npx supabase migration list --remote`).
- **Read-only catalog & security verification (`npx supabase db query --remote --read-only`)**:
  - All 15 public tables (including `public.shopkeeper_invitations`) have **both** `rls = true` and `force_rls = true`.
  - `shopkeeper_invitations` policies (`shopkeeper_invitations_read`, `shopkeeper_invitations_insert`, `shopkeeper_invitations_update`) restrict all access to `campus_private.is_admin()`.
  - Unique active-email index `shopkeeper_invitations_active_email_idx` and supporting indexes are present.
  - Privileges confirmed: `anon` has `SELECT = false`, `INSERT = false`; `authenticated` has `DELETE = false`.
  - Both RPCs (`has_active_shopkeeper_invitation`, `mark_own_shopkeeper_invitation_activated`) confirmed `owner = postgres`, `security_definer = true`, `search_path = pg_catalog`, `anon_exec = false`, `public_exec = false`, `auth_exec = true`.
  - Existing private Storage bucket `campus-images` (`public = false`) confirmed intact.
  - Production row counts confirmed zero unintended changes: `profiles = 2` (pre-existing), `active_admins = 0`, `shopkeeper_invitations = 0`, `shopkeeper_assignments = 0`, `shops = 0`.

---

## 3. Local & Read-Only Production Verification Results

| Check | Result | Details |
| --- | --- | --- |
| Unit tests (`node --test`) | **PASS (44/44)** | `step15-invitations.test.cjs` + Step 8, 9, 12, 13, 14 suites |
| TypeScript (`npm run typecheck`) | **PASS** | `tsc --noEmit` — 0 errors (with regenerated `src/types/database.generated.ts`) |
| ESLint (`npm run lint`) | **PASS** | `next lint` — 0 warnings, 0 errors |
| Production build (`npm run build`) | **PASS** | All 26 routes compiled cleanly |
| Genuine local Mailpit E2E (`tests/step15-integration-local.cjs`) | **PASS** | Fresh `supabase db reset` applied all 8 migrations; verified admin/student/shopkeeper/suspended-admin access control, real invitation email delivery to local Mailpit, parsing and following the real GoTrue `/auth/v1/verify` link through `/auth/invite` → `/accept-invite`, forged cookie rejection on ordinary student, recipient password establishment, `activated` transition, replay prevention, fresh sign-in with chosen password, `/account?welcome=invited` rendering, `/shopkeeper` denial, and full fixture + Mailpit cleanup; local stack stopped |
| Post-migration read-only production route check | **PASS** | `/`, `/shops`, `/register`, `/verify-email`, `/shopkeeper-request`, `/accept-invite`, `/design-system` (`200`); `/account`, `/account/shopkeeper-requests`, `/admin`, `/admin/shopkeepers/invite`, `/shopkeeper` (`307` → `/login` with `no-store`); `/api/health/supabase` (`200`, `status: connected`). **Zero production users, invitations, or assignments were created.** |

---

## 4. Required Manual Configuration (Before Sending Production Invitations)

1. **Supabase Auth Redirect URL Allowlist** (exact URLs, no wildcards):
   - Local development: `http://localhost:3000/auth/invite`
   - Future deployed application: `https://<actual-deployed-origin>/auth/invite` (once your production domain is provisioned and configured in `NEXT_PUBLIC_APP_URL`)
2. **Invite User Email Template (optional, recommended for cross-browser acceptance)**:
   - `<a href="{{ .SiteURL }}/auth/invite?token_hash={{ .TokenHash }}&amp;type=invite">Accept invitation</a>`
3. **Custom SMTP**: Configure a verified custom SMTP sender in Supabase Auth before sending invitations to real campus shopkeepers. (Production email delivery has **not** been tested.)
4. **Administrator Bootstrap**: Production currently has `0` active administrators (`profiles = 2`). Follow `docs/AUTHORIZATION.md` to unambiguously verify the target user's UUID and promote exactly one row after explicit approval.

---

## 5. Remaining Limitations & Ongoing Advisory

- **Production email delivery**: Not verified (sending real production invitations was outside authorization scope).
- **Step 16 (Approval & Shop Assignment)**, **Step 17 (Shopkeeper Dashboard)**, and **Step 18 (Full Admin Dashboard)**: Not started.
- **Unresolved Next.js 15 / PostCSS advisory (public-launch hold)**: Remains under documented temporary risk acceptance (only reviewed repository CSS with trusted plugins; no user-supplied CSS or untrusted source maps; no unapproved major Next.js upgrade). Reassess before public launch.
