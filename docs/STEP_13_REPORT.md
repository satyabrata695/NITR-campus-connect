# Step 13 Report: Dedicated Student Registration and Account Management

**Status: Step 13 completed and verified locally; production read-only checks passed (no production accounts or avatars created).**

---

## 1. Summary of Changes

Implemented the dedicated student/member registration polish and personal account workspace on top of the existing Step 7–12 database, authentication, authorization, RLS, and private Storage foundations—with **zero new database migrations** and **zero new npm dependencies**.

### Registration & Verification Experience
- Updated `src/features/auth/components/auth-form.tsx`:
  - Set `/register` heading to *"Your Campus, One Account."* with supporting text *"Create an account to personalize your Campus Connect experience and access upcoming campus community features."*
  - Added optional institutional-email guidance (`aria-describedby="email-help"`) encouraging NIT Rourkela students to use their institutional email if they have one, without restricting email domains or claiming verified student status exists.
  - Refined `/verify-email` instructions to mention checking inbox and spam/junk folders while preserving the 60-second resend cooldown, expired/invalid link messaging, and return-to-login link.
- Updated `src/app/(auth)/register/page.tsx`:
  - Added a visually distinct secondary card (*"Own a shop on campus?"*) linking to `/shopkeeper-request` with an honest `Preview` badge, clearly distinguishing ordinary registration from Step 14 shopkeeper onboarding.
- Updated `src/app/(auth)/verify-email/page.tsx` with clearer expired/invalid link messaging.

### Student Profile Data Access & Name Editing
- Created `src/features/student/lib/validation.ts`:
  - `profileNameSchema` (trims whitespace, rejects empty names, enforces max 120 chars).
  - `getFriendlyRoleLabel()` mapping the default `student` role to **Campus Member** (never presenting an ordinary account as a verified NIT Rourkela student).
  - `getFriendlyAccountStatus()` and `getUserInitials()`.
- Created `src/features/student/lib/profile-server.ts` (`server-only`, React `cache()`):
  - `getCurrentUserProfile()` queries `public.profiles` using `createSupabaseServerClient()` under Step 10 RLS (never `createSupabaseAdminClient()`), distinguishes DB errors from missing profile rows, and signs `avatar_storage_path` via `getAuthorizedImageUrl()` (60-second TTL).
  - `getHeaderAccountSummary()` builds the navigation summary (`displayName`, `initials`, `avatarUrl`, and server-authorized `managementArea`).
- Created `src/features/student/lib/update-profile-name.ts` and `src/features/student/actions.ts`:
  - `updateProfileName(formData)` validates and persists **only** `profiles.full_name` for the active authenticated user under RLS and column-level grants (`UPDATE (full_name)`), ignores any client-injected privileged fields (`role`, `account_status`, `id`, `avatar_storage_path`), and revalidates both `/` layout and `/account`.

### Redesigned `/account` Workspace & Avatar Management
- Created `src/features/student/components/user-avatar.tsx`: renders private 60-second signed avatar URLs via plain `<img>` (`referrerPolicy="no-referrer"`, never the Next.js image optimizer) with automatic fallback to initials if missing or expired.
- Created `src/features/student/components/profile-name-form.tsx`: prepopulated editable full-name form with client/server validation, duplicate-submission lock, loading indicator, inline feedback + Sonner toast, and `router.refresh()`.
- Created `src/features/student/components/avatar-manager.tsx`: integrates existing Step 11 routes (`POST /api/media/avatar`, `DELETE /api/media/avatar`) with local `blob:` preview, JPEG/PNG/WebP `<= 2 MiB` validation, upload/replace/cancel controls, and an accessible Radix `Dialog` confirmation before removal.
- Updated `src/app/(student)/layout.tsx`: enforces `requireUser("/account")` and `requireActiveAccount("/account")` before streaming child routes, and mounts `SiteHeader` and `SiteFooter`.
- Redesigned `src/app/(student)/account/page.tsx` (`force-dynamic`): 4 structured sections (**Profile overview**, **Personal information**, **Account security**, **Campus experience** with honest `Coming soon` cards and zero fake counts or inert buttons), plus distinct `ErrorState` vs. missing-profile handling.
- Created `src/app/(student)/account/loading.tsx`: skeleton loading state matching the account layout.

### Header Integration
- Updated `src/components/layout/site-header.tsx` and `src/app/(public)/layout.tsx`: signed-in users now see their `UserAvatar` (or initials) and display name linking to `/account` alongside `LogoutButton` and any server-authorized management link (`/admin` or `/shopkeeper`) on both desktop and mobile; public visitors continue seeing `Sign in` and full anonymous browsing.

---

## 2. Files Created & Modified

### Created
- `src/features/student/lib/validation.ts`
- `src/features/student/lib/profile-server.ts`
- `src/features/student/lib/update-profile-name.ts`
- `src/features/student/actions.ts`
- `src/features/student/components/user-avatar.tsx`
- `src/features/student/components/profile-name-form.tsx`
- `src/features/student/components/avatar-manager.tsx`
- `src/app/(student)/account/loading.tsx`
- `tests/step13-account.test.cjs`
- `tests/step13-integration-local.cjs`
- `docs/STUDENT_ACCOUNTS.md`
- `docs/STEP_13_REPORT.md`

### Modified
- `src/features/auth/components/auth-form.tsx`
- `src/app/(auth)/register/page.tsx`
- `src/app/(auth)/verify-email/page.tsx`
- `src/app/(student)/layout.tsx`
- `src/app/(student)/account/page.tsx`
- `src/app/(public)/layout.tsx`
- `src/components/layout/site-header.tsx`
- `docs/ARCHITECTURE.md`
- `docs/AUTHENTICATION.md`

---

## 3. Verification Results

| Check | Result | Details |
| --- | --- | --- |
| Unit tests (`node --test`) | **PASS (37/37)** | `step13-account.test.cjs`, `auth-foundation.test.cjs`, `authorization.test.cjs`, `step12-status-and-filters.test.cjs` |
| TypeScript (`npm run typecheck`) | **PASS** | `tsc --noEmit` — 0 errors |
| ESLint (`npm run lint`) | **PASS** | `next lint` — 0 warnings, 0 errors |
| Production build (`npm run build`) | **PASS** | All 27 routes compiled cleanly |
| Local Supabase integration (`tests/step13-integration-local.cjs`) | **PASS** | Verified non-institutional registration, role-injection immunity, `/account` real profile & `no-store`, name editing + header reflection, RLS/column-grant denial for role/status/cross-user writes, avatar upload/signed-URL/cross-user denial/invalid-type & oversized rejection/replacement/suspended denial/deletion, and full fixture cleanup; local stack stopped cleanly |
| Read-only production check (`ngfnzvtzlwimpspfsjzi`) | **PASS** | Verified `/`, `/shops`, `/register`, `/verify-email`, `/design-system` (`200`), `/account`, `/admin`, `/shopkeeper` (`307` → `/login` with `no-store`), and `/api/health/supabase` (`200`, `status: connected`). **Zero production accounts, avatars, or fixtures were created.** |

---

## 4. Known Limitations & Ongoing Security Advisory

- **Unresolved Next.js 15 / PostCSS advisory (public-launch hold)**: The documented high-severity transitive `postcss@8.4.31` advisory under `next@15.5.31` remains under conditional temporary mitigation (process only reviewed repository CSS with trusted plugins; no user-supplied CSS or untrusted source maps). No unapproved major Next.js upgrade was performed; reassess before public launch.
- **Institutional student verification**: Intentionally deferred; ordinary accounts use the **Campus Member** label and remain distinct from future verified-student eligibility.
- **Shopkeeper registration (`/shopkeeper-request`)**: Remains an honestly labelled preview placeholder until Step 14.
- **Production authenticated write test**: Not executed because creating production test accounts/avatars requires explicit authorization.
