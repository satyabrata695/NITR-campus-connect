# Student Registration and Account Management

> **Status**: Implemented and verified in Step 13 (`NITR Campus Connect`).
> **Database Schema**: Reuses the existing `public.profiles` table and Step 10/11 RLS, column grants, and private Storage architecture—no new database migration was required.

---

## 1. Product Decisions & Scope

- **Open registration**: Registration at `/register` accepts any valid email address. Students, faculty, staff, and campus visitors can create an account without an institutional domain restriction.
- **Optional institutional email guidance**: The registration form encourages NIT Rourkela students to use their institutional email address if they have one, without hardcoding an unverified domain or claiming institutional verification is active.
- **Public browsing unchanged**: All public campus discovery routes (`/`, `/shops`, `/shops/[slug]`, `/categories`, etc.) remain accessible without signing in.
- **Least-privileged default role**: Public registration provisions a `public.profiles` row with `role = 'student'` and `account_status = 'active'` via the trusted database trigger (`handle_new_user`), ignoring any client-supplied role or status metadata.
- **General account vs. verified student**: An ordinary registered account is displayed in the UI as **Campus Member** (never "Verified NITR Student"). Institutional student verification is a separate, future capability.
- **Shopkeeper registration distinction**: `/register` displays a distinct secondary card (*"Own a shop on campus?"*) linking to `/shopkeeper-request`, honestly labelled as a preview until Step 14 implements shopkeeper onboarding.
- **Deferred personal fields**: Roll number, department, hostel/hall, and graduation year are intentionally not collected in Step 13.

---

## 2. Registration & Email Verification Flow

1. Visitor submits `fullName`, `email`, `password`, and `confirmPassword` on `/register` (`AuthForm mode="register"`).
2. Client-side and server-side validation (`src/features/auth/lib/validation.ts`) normalize email, trim `fullName` (`1–120` chars), and enforce password length (`8–128` chars) and confirmation match.
3. `submitAuth("register", formData)` (`src/features/auth/actions.ts`) calls `supabase.auth.signUp` passing **only** `{ full_name }` in `options.data` (never `role` or `account_status`) and redirects to `/verify-email`.
4. `/verify-email` guides the user to check their inbox and spam folder, supports resending confirmation emails with a 60-second cooldown, surfaces clear messaging when `?error=...` indicates an expired or invalid link, and provides a return-to-login link.
5. Clicking the confirmation link completes verification via `/auth/confirm` or `/auth/callback` and lands on `/account?verified=1`.

---

## 3. Profile Retrieval & Account Page (`/account`)

- **Route protection**:
  - `src/lib/supabase/middleware.ts` redirects unauthenticated requests for `/account` (`307`) to `/login?next=%2Faccount` and sets `Cache-Control: private, no-store` on dynamic responses.
  - `src/app/(student)/account/page.tsx` (`force-dynamic`) enforces `requireUser()` and, when `AUTHORIZATION_CONTEXT_READY === "true"`, `requireActiveAccount("/account")`, redirecting suspended or disabled accounts to `/access-denied`.
- **Server-side profile loading (`src/features/student/lib/profile-server.ts`)**:
  - `getCurrentUserProfile()` (wrapped in React `cache()`) queries `public.profiles` using `createSupabaseServerClient()` (the authenticated user's session under RLS—**never** `createSupabaseAdminClient()`).
  - Selects explicit columns: `id, full_name, role, account_status, avatar_storage_path, created_at, updated_at`.
  - Distinguishes database query errors (`ErrorState`), missing profile records (warning notice), and valid profiles.
  - Signs `avatar_storage_path` via `getAuthorizedImageUrl()` (60-second TTL, caller-scoped JWT, graceful `null` fallback).
- **Authority boundaries**:
  - Supabase Auth (`auth.getUser()`) is the authority for authentication state, verified email address, and `email_confirmed_at`.
  - `public.profiles` (and `current_authorization()` RPC) is the authority for application `role` and `account_status`.
- **Workspace sections**:
  1. **Profile overview**: Avatar (or initials), full name, email, friendly role label, account status badge, email verification badge, and member-since date.
  2. **Personal information**: `AvatarManager` and `ProfileNameForm`.
  3. **Account security**: Email verification status (with link to `/verify-email` when unverified), password recovery link (`/forgot-password`), and `LogoutButton`.
  4. **Campus experience**: Honest preview of planned personalized modules (Favourite shops, Recently viewed, Reviews & feedback, Notifications, Lost & found, Student marketplace) labelled `Coming soon` without fabricated counts or inert controls.

---

## 4. Full-Name Editing

- **Validation**: `profileNameSchema` (`src/features/student/lib/validation.ts`) trims whitespace, rejects empty strings, and enforces a maximum of 120 characters.
- **Server Action (`src/features/student/actions.ts` → `updateProfileName`)**:
  - Reads **only** `formData.get("fullName")`; ignores any extra fields (such as `role`, `account_status`, `id`, or `avatar_storage_path`).
  - Independently verifies the authenticated user and active account status.
  - Executes `profiles.update({ full_name }).eq("id", user.id)` using the caller's request-scoped `createSupabaseServerClient()`.
  - Calls `revalidatePath("/", "layout")` and `revalidatePath("/account")` so both `/account` and the shared `SiteHeader` update immediately.
- **Database permissions (Step 10 RLS & column grants)**:
  - `authenticated` holds `SELECT` on `profiles` (restricted by `profiles_read`: `id = auth.uid() or campus_private.is_admin()`).
  - `authenticated` holds `UPDATE (full_name)` **only** (restricted by `profiles_update`: `id = auth.uid() and campus_private.active_role() is not null`).
  - Attempts to modify `role`, `account_status`, `avatar_storage_path`, or another user's row are rejected by PostgreSQL independently of frontend code.

---

## 5. Profile Avatar Integration

- Reuses the Step 11 private image infrastructure without creating new buckets or storage policies:
  - `POST /api/media/avatar` — validates same-origin, active account, JPEG/PNG/WebP format, `<= 2 MiB` size and decoded pixel limits, normalizes to `<= 512px` WebP with metadata stripped, stores at `campus-images/users/{userId}/avatar/{uuid}.webp`, updates `profiles.avatar_storage_path`, and cleans up the previous owned object.
  - `DELETE /api/media/avatar` — verifies same-origin and active account, clears `profiles.avatar_storage_path`, and deletes the exact owned object.
- **Client UI (`AvatarManager` & `UserAvatar`)**:
  - Displays local `blob:` preview before upload, upload/remove loading states, validation feedback, and an accessible Radix `Dialog` confirmation before deletion.
  - Renders signed URLs via plain `<img>` with `referrerPolicy="no-referrer"` (never the Next.js image optimizer) and falls back cleanly to initials if the 60-second signed URL expires or fails to load.

---

## 6. Header Integration

- `getHeaderAccountSummary()` (`src/features/student/lib/profile-server.ts`) supplies `{ signedIn, account: { displayName, initials, avatarUrl }, managementArea }` to `SiteHeader` in both `src/app/(public)/layout.tsx` and `src/app/(student)/layout.tsx`.
- Signed-in users see their avatar/initials and display name linking to `/account`, alongside `LogoutButton` and any server-authorized management link (`/admin` or `/shopkeeper`).
- Visitors continue seeing `Sign in` and full public navigation on desktop and mobile.

---

## 7. Future Student Verification Design (Deferred)

When institutional student verification is introduced in a later roadmap step, it should remain **decoupled from ordinary authentication and `profiles.role`**:

- **Dedicated verification attributes/table** (e.g., `student_verifications` or server-managed verification columns) storing:
  - Verified institutional email address (checked against an administrator-approved institutional domain policy, with domain-specific OTP/link verification).
  - Optional academic metadata: roll number, department, hostel/hall, and graduation year.
  - Verification state (`unverified | pending | verified | revoked`), verified timestamp, and verification method.
- **Eligibility**: Future student-only community features (such as campus marketplace posting or verified student reviews) will check the trusted verification status rather than assuming every `role = 'student'` account is a verified NITR student.
- **Open access preserved**: General registration and public campus browsing will remain open to non-institutional visitors, parents, and alumni.

---

## 8. Verification Procedures

- **Unit tests**: `node --test tests/step13-account.test.cjs tests/auth-foundation.test.cjs tests/authorization.test.cjs tests/step12-status-and-filters.test.cjs`
- **Local integration tests** (against local Supabase stack): `node tests/step13-integration-local.cjs`
- **Static & build checks**: `npm run typecheck`, `npm run lint`, `npm run build`
