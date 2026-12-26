# Administrator-Created Shopkeeper Accounts (Invitations)

> **Status**: Implemented and verified locally; migration applied and verified on production (`ngfnzvtzlwimpspfsjzi`).
> **Database Migration**: `supabase/migrations/20261220000600_shopkeeper_invitations.sql` — applied and synchronized remotely on `ngfnzvtzlwimpspfsjzi`.

---

## 1. Invitation Architecture

NITR Campus Connect supports two shopkeeper onboarding paths that converge on the same Supabase Auth identity, `public.profiles` role model, and `public.shopkeeper_assignments` authorization architecture:

1. **Self-service onboarding (Step 14)**: Shopkeepers register independently and submit a request at `/shopkeeper-request`.
2. **Administrator-initiated invitation (Step 15)**: An active administrator invites a consenting shopkeeper at `/admin/shopkeepers/invite` using Supabase Auth (`supabaseAdmin.auth.admin.inviteUserByEmail`).

Core principles:
- **No admin-chosen passwords**: Administrators never choose, view, or store shopkeeper passwords. Recipients establish their own password through the invitation acceptance flow.
- **Least-privilege initial account**: Accepting an invitation provisions a `public.profiles` row with `role = 'student'` and `account_status = 'active'` via `provision_auth_profile()`. No shopkeeper role, shop assignment, or official shop listing is created automatically.
- **Separate from self-service requests**: Invitations are tracked in the private `public.shopkeeper_invitations` table, never conflated with `public.shopkeeper_access_requests`.

---

## 2. Administrator Authorization

Every entry point independently verifies active administrator privileges:

- `src/app/admin/layout.tsx` enforces `requireRole("admin")` before streaming any `/admin/*` route.
- `src/app/admin/shopkeepers/invite/page.tsx` enforces `requirePermission("shopkeepers:invite")`.
- `inviteShopkeeper()` (`src/features/admin/actions.ts` → `inviteShopkeeperCore`) independently verifies `getCurrentUser()`, `AUTHORIZATION_CONTEXT_READY === "true"`, `getCurrentAuthorizationContext()`, `role === "admin"`, `account_status === "active"`, and `hasPermission(context, "shopkeepers:invite")`.
- PostgreSQL RLS (`shopkeeper_invitations_read`, `shopkeeper_invitations_insert`, `shopkeeper_invitations_update`) independently restricts all direct database access to `campus_private.is_admin()`.

---

## 3. New-Account vs. Existing-Account Behaviour

### New recipient email
1. **Reserve**: Inserts a `requested` row into `public.shopkeeper_invitations` via the admin's RLS-enforced client. A unique partial index (`shopkeeper_invitations_active_email_idx`) blocks duplicate or simultaneous active invitations (`requested` / `sent`) with Postgres `23505` before calling Supabase Auth.
2. **Dispatch**: Calls `createSupabaseAdminClient().auth.admin.inviteUserByEmail(email, { data: { full_name }, redirectTo: "${origin}/auth/invite" })`. Only `full_name` is passed in metadata.
3. **Reconcile**: Updates the tracking row to `sent` with `auth_user_id`, `sent_at`, and `expires_at` (`+24h`).

### Existing registered email
- Supabase Auth rejects duplicate creation (`email_exists` / `user_already_exists` / `422`).
- Existing credentials, email address, role, account status, profile fields, and shop assignments are **never modified**.
- The tracking row is updated to `existing_account` (releasing the active-email lock) and the administrator receives sanitized guidance to direct the user to `/shopkeeper-request` or proceed with Step 16 enrollment.

### Failure recovery & partial failures
- **Provider / SMTP / rate-limit failure**: The tracking row is updated to `failed` with a sanitized `failure_code` (`rate_limited`, `invalid_recipient`, `provider_unavailable`, `delivery_failed`, `network_error`), releasing the active-email lock so the administrator can safely retry.
- **Partial failure (Auth succeeded, tracking update failed)**: Because Supabase Auth and PostgreSQL writes are separate operations, `inviteShopkeeperCore` explicitly returns `outcome: "sent_partial"` advising the administrator to reconcile before retrying rather than silently hiding the discrepancy.

---

## 4. Invitation Acceptance & Password Establishment

1. Recipient clicks the invitation link in their email pointing to `/auth/invite`.
2. `src/app/auth/invite/route.ts` verifies either:
   - Custom token-hash template (`?token_hash=...&type=invite` via `verifyOtp`),
   - PKCE code (`?code=...` via `exchangeCodeForSession`), or
   - Default GoTrue implicit redirect (`#access_token=...&refresh_token=...&type=invite`, verified via same-origin `POST /auth/invite` after confirming `user.invited_at` and immediately scrubbing the URL hash via `window.history.replaceState`).
3. On verification, `/auth/invite` confirms both `Boolean(user.invited_at)` and `public.has_active_shopkeeper_invitation()` (matching `auth.uid()`, JWT email, `status = 'sent'`, non-expiry, and active account status), binds the short-lived HttpOnly `nitr_invite_session` cookie to `user.id` (`maxAge: 600`, `Cache-Control: private, no-store`, `Referrer-Policy: no-referrer`), and redirects to `/accept-invite`.
4. On `/accept-invite`, the recipient sets and confirms an 8–128 character password via `completeInvitePassword()`. The Server Action independently re-verifies all four conditions (`getUser()`, `user.invited_at`, `nitr_invite_session === user.id`, and `has_active_shopkeeper_invitation()`), updates the password, consumes the cookie, invokes `public.mark_own_shopkeeper_invitation_activated()` (narrow `SECURITY DEFINER` RPC transitioning only the caller's own live `sent` row to `activated`), and redirects to `/account?welcome=invited` (never `/shopkeeper`).
5. The HttpOnly cookie alone is never sufficient to authorize password setup or activation, and once activated, `has_active_shopkeeper_invitation()` returns `false` to prevent replay. Invalid or expired links render an accessible error state with guidance to request a fresh invitation or sign in.

---

## 5. Required Supabase Email & Redirect Configuration (Production)

The database migration `20261220000600_shopkeeper_invitations.sql` is now applied to `ngfnzvtzlwimpspfsjzi`. Before sending real shopkeeper invitations:

1. **Exact Supabase Auth Redirect Allowlist** (do not use wildcards):
   - **Local development**: `http://localhost:3000/auth/invite` (alongside existing `/auth/confirm`, `/auth/callback`, `/reset-password`).
   - **Future deployed application**: `https://<actual-deployed-origin>/auth/invite` (using your real HTTPS deployment origin once provisioned, matching `NEXT_PUBLIC_APP_URL`; do not invent a domain or add `*` wildcards).
2. **Custom Invite User Email Template (optional, recommended for cross-browser reliability)**:
   ```html
   <a href="{{ .SiteURL }}/auth/invite?token_hash={{ .TokenHash }}&amp;type=invite">Accept invitation</a>
   ```
   The hosted default Supabase invite template is also supported via `/auth/invite` (PKCE code or implicit hash bootstrap with immediate URL hash scrubbing).
3. **Custom SMTP**: Configure a verified custom SMTP sender in Supabase Auth before inviting real campus shopkeepers (built-in email delivery has strict development limits and has **not** been tested on production).
4. **Initial Production Administrator Bootstrap**: Read-only production inspection confirmed `0` active administrators exist on `ngfnzvtzlwimpspfsjzi`. Follow the documented bootstrap procedure in [AUTHORIZATION.md](AUTHORIZATION.md) (unambiguously identify an existing registered user's UUID and promote exactly one row after explicit approval; never promote by email domain or client metadata).

---

## 6. Integration with Step 16

Once an invited shopkeeper activates their account (`status = 'activated'`), their profile remains `role = 'student'` with zero shop assignments. In Step 16, administrators will verify business ownership, promote eligible users to `shopkeeper`, and create scoped `shopkeeper_assignments` records.
