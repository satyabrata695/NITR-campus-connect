# Step 8 authentication foundation

## Architecture and scope

Email/password authentication uses the existing Supabase SSR server, browser and
middleware clients. Forms call Next.js Server Actions; Zod validates on the client
and again on the server. There is no custom JWT, password hash or reset-token system.
Public browsing and demonstration shop data remain available anonymously.

`getCurrentUser()` calls Supabase `getUser()` on the server, with request-local
React caching. `requireUser()` protects `/account`; middleware also rejects anonymous
account requests before streaming begins. Login/register redirect authenticated
users to a validated destination. Role/assignment authorization remains Step 9.
Existing admin/shopkeeper layout placeholders expose no privileged data or actions.

The public layout passes a validated signed-in boolean to the existing header.
Desktop and mobile share account/sign-out controls. Auth metadata is never used for
privileged navigation. Server-rendered state avoids an anonymous-to-signed-in flash.
Public pages are now dynamically rendered because their header depends on cookies.
Responses processed by configured session middleware use `private, no-store`.

## Routes and flows

| Route | Purpose |
| --- | --- |
| /register | Generic account registration; fixed student profile default, no institutional email requirement |
| /login | Email/password login; safe `next` or /account |
| /verify-email | Confirmation instructions and resend with 60-second UI cooldown |
| /forgot-password | Generic recovery email request response |
| /reset-password | Password/confirmation form; Supabase recovery token or verified PKCE recovery session required |
| /auth/recovery | Exchanges the hosted default recovery email's PKCE code after a same-browser request |
| /auth/confirm | Token-hash email confirmation; fixed /account destination |
| /auth/callback | PKCE code exchange compatibility; validated internal destination |
| /account | Validated Auth identity, email verification state, safe display name and logout |

```mermaid
flowchart TD
  Registration["Registration form"] --> Validation["Server validation and registration launch gate"]
  Validation --> Supabase["Supabase Auth creates user"]
  Supabase --> Profile["Database trigger creates student profile"]
  Supabase --> Email["Confirmation email"]
  Email --> Confirm["/auth/confirm verifies Supabase token hash"]
  Confirm --> Account["SSR session and protected account page"]
  Recovery["Forgot-password request"] --> ResetEmail["Recovery email"]
  ResetEmail --> ResetForm["/reset-password form"]
  ResetForm --> Verify["Server verifies recovery token with Supabase"]
  Verify --> Update["Supabase password update, global sign-out, login"]
```

The selected email flow is **token-hash verification**, supporting confirmation in
another browser/device without a PKCE verifier from the initiating browser.
`/auth/callback` remains a separate compatibility route for supported PKCE codes;
configured confirmation/recovery templates do not use it. Missing/invalid callback
parameters produce generic error pages, never provider error text.

Recovery with a custom token-hash template verifies the Supabase-issued token at
form submission using `verifyOtp({type: 'recovery'})`. The hosted default template
instead returns a PKCE `code` to `/reset-password`; this redirects to `/auth/recovery`,
which exchanges it only if a short-lived, HttpOnly recovery-request cookie exists.
The resulting recovered session has a separate short-lived, HttpOnly marker; the
server validates `getUser()` again before changing the password. This default flow
requires opening the link in the same browser used to request recovery because its
PKCE verifier is stored there. Cookies are consumed before the password write.
An existing ordinary login session or a `type=recovery` query parameter is insufficient.
Without a valid token hash or recovered PKCE session, the form is disabled. Invalid
credentials fail before a password write. Supabase consumes the link once. If a
subsequent password update fails, the user needs a fresh recovery link. The app uses
only short-lived HttpOnly flow markers, not a custom recovery credential.

Recovery links contain the Supabase token hash, which remains a sensitive bearer
credential until consumed. Reset/confirmation responses use `no-referrer` and
`no-store`. Do not enable analytics on these routes. Redact query strings for
`/auth/confirm`, `/auth/callback` and `/reset-password` in hosting/access logs.
Application code never logs tokens, codes, credentials or provider error objects.

## Registration and profile provisioning

New migration: `supabase/migrations/20261220000200_auth_profile_provisioning.sql`.
Step 7's applied migration is unchanged. The private `provision_auth_profile()`
AFTER INSERT trigger on `auth.users` inserts the actual user UUID with literal
`student` and `active` values. Only a string full_name is accepted from metadata,
trimmed and limited to 120 characters; blank/non-string values become null.
No role, approval or account-status metadata is trusted.

The trigger runs in the Auth insertion transaction. A profile failure rolls back
user creation rather than silently leaving a missing profile. The UUID primary key
prevents duplicates. A backfill inserts missing profiles for existing Auth users;
`ON CONFLICT DO NOTHING` preserves existing profiles, names, roles and statuses.
It does not add an update trigger or synchronize arbitrary later user metadata.

The narrow SECURITY DEFINER function is necessary because profiles has forced RLS
and no public insert grants/policies. It has a fixed pg_catalog search path,
fully qualified objects, no dynamic SQL, trusted postgres ownership and revoked
execution for PUBLIC/anon/authenticated/service_role. The migration verifies that
postgres has superuser/BYPASSRLS capability, otherwise it aborts. No RLS protection,
client table grants or policy is weakened. Trigger execution does not require
callers to have direct function execution permission.

`AUTH_PROFILE_PROVISIONING_READY=false` is the default server-only launch gate.
Registration Server Actions refuse to call signUp until it is true. Set it true
only after the migration is applied and verified on the same project as the app.
This is a deployment prerequisite, not a replacement for Supabase provider security:
direct calls to the public Supabase Auth API are controlled by Supabase settings.
The existing `.env.local` has not been edited.

## Sessions, logout and error handling

The SDK persists sessions in cookies and middleware refreshes them. Cookies updated
by the SDK are copied onto redirect responses. `getSession()` is not used as proof
of identity. The account page repeats server-side identity validation.

SSR cookies use the supported Supabase SSR model; because the existing browser
client can use them, they are not advertised as HTTP-only. Never expose service
credentials or copy access tokens into app storage. Passwords are kept only in
form inputs/action requests, never logs or browser persistent storage.

Normal logout uses `scope: 'local'`, revoking the current session and updating
cookies. A full navigation discards client router state; protected content is
validated again on later requests. Other sessions remain signed in.
Password recovery requests `scope: 'global'` after a successful update. This revokes
refresh sessions globally; existing access JWTs can remain usable until expiry.
If global sign-out fails, the user sees that limitation instead of a false success.

Registration returns the same confirmation destination for existing-account cases.
Forgot-password/resend return a generic eligibility message. Invalid credentials,
unverified email, weak passwords, rate limits, token expiry, missing configuration
and network failures are mapped to friendly text. Unknown provider internals are
never rendered. Client duplicate-submission locks and resend cooldowns improve UX;
Supabase's server-side limits are the production abuse control.

## Redirect and origin security

Email links and callback redirects use validated `NEXT_PUBLIC_APP_URL`, never the
request Host/forwarded headers or browser location. It must be an origin without
credentials, a path, query or fragment. HTTPS is required outside localhost/127.0.0.1.
`safeAuthDestination` rejects external/protocol-relative URLs, percent-encoded
destinations, backslashes, whitespace/control characters and auth-route loops.
Valid internal paths are normalized and default to `/account`.
Next.js Server Actions provide origin checks for action submissions. There is no
GET logout or password-mutating endpoint.

## Required Supabase configuration

Current app origin: **http://localhost:3000**. Local verification may use another
port, but generated email links intentionally use the configured origin. Use the
normal app port for manual email tests; no production domain has been invented.

In Authentication configuration:

1. Enable Email/password and keep **Confirm email** enabled. Require at least
   8 password characters. Stronger provider rules are allowed and reported by the UI.
2. Set Site URL to `http://localhost:3000` for this development deployment.
3. Allow exact redirects `http://localhost:3000/auth/confirm`,
   `http://localhost:3000/auth/callback`, and `http://localhost:3000/reset-password`.
   Do not add unrestricted wildcard origins. For production, replace localhost with
   the real HTTPS deployment origin in both dashboard and NEXT_PUBLIC_APP_URL.
4. If custom SMTP and template editing are available, set the **Confirm signup** email link to:
   ```html
   <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=email">Confirm email</a>
   ```
5. If custom SMTP and template editing are available, set the **Reset password** email link to:
   ```html
   <a href="{{ .SiteURL }}/reset-password?token_hash={{ .TokenHash }}">Reset password</a>
   ```
   The reset form verifies `type: recovery` on the server when submitted. The hosted
   default templates do not require editing: Supabase verifies confirmation first,
   then the app offers sign-in; recovery exchanges a PKCE code in the same browser.
   Do not send recovery links to the signup confirmation endpoint.
6. Review email send limits and token expiry. The UI cooldown is 60 seconds; it
   does not override project limits. Configure a verified custom SMTP sender for
   production; the built-in mail service has development/delivery restrictions.
7. Plan CAPTCHA integration before public launch if required by abuse risk. Merely
   enabling CAPTCHA in Supabase without passing a challenge token in the forms will
   block submissions; CAPTCHA UI is not implemented here. No OAuth/phone/MFA added.

Supabase references: [SSR email confirmation](https://supabase.com/docs/guides/getting-started/tutorials/with-nextjs),
[email templates](https://supabase.com/docs/guides/auth/auth-email-templates),
[password authentication](https://supabase.com/docs/guides/auth/passwords).

## Migration application and testing

The new migration was first tested in isolated PostgreSQL 17.12 and then applied
to the linked project after explicit user approval. History shows version
`20261220000200` applied. Read-only aggregate checks confirmed the trigger,
function ownership/security and zero missing profiles. The local server-only
registration gate is now enabled. Step 7 was not reapplied. No privileged key is
needed in UI. Do not run the migration or history repair again.

Run `node --test tests/auth-foundation.test.cjs` for validation/mocked action tests,
then `npm run typecheck`, `npm run lint`, `npm run build`.
For isolated SQL tests use psql with `-X -v ON_ERROR_STOP=1` and
`supabase/tests/auth_profile_provisioning.sql`. It wraps fixtures in BEGIN/ROLLBACK.
Step 7's old test must run before Step 8 because it manually inserts profiles and
would conflict with the new automatic provisioning trigger.

After approved migration/template setup, use a controlled authorized account to
test registration, confirmation/resend, duplicate/invalid login, refresh persistence,
account access, recovery expiry/success, new-password login and logout. Do not create
persistent production test users without permission. Test mobile navigation,
keyboard focus and dark mode in the same session.

> **Step 13 Update**: `/account` and `SiteHeader` now read the authenticated user's
> real `public.profiles` record (via `getCurrentUserProfile()` under Step 10 RLS),
> support full-name editing (`updateProfileName`) and private avatar management
> (`/api/media/avatar`), and display friendly non-verified role labels (e.g.
> **Campus Member**). See [STUDENT_ACCOUNTS.md](STUDENT_ACCOUNTS.md) for details.

> **Step 14 Update**: `/register`, `/login`, `/verify-email`, and `/auth/confirm`
> now preserve validated internal `next` destinations (such as
> `/shopkeeper-request`) via `safeAuthDestination` and a short-lived HttpOnly
> `nitr_auth_next` cookie, allowing shopkeeper applicants to register or sign in
> with any valid email address through the shared authentication flow. See
> [SHOPKEEPER_REGISTRATION.md](SHOPKEEPER_REGISTRATION.md).

> **Step 15 Update**: Added `/auth/invite` and `/accept-invite` for
> administrator-invited shopkeepers to verify their invitation link and
> establish their own password (guarded by a short-lived HttpOnly
> `nitr_invite_session` cookie and landing on `/account?welcome=invited`).
> Allowlist `<origin>/auth/invite` in Supabase Auth Redirect URLs. See
> [SHOPKEEPER_INVITATIONS.md](SHOPKEEPER_INVITATIONS.md).
