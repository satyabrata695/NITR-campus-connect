# Step 14 Report: Shopkeeper Registration and Login

**Status: STEP 14 COMPLETED AND VERIFIED**

---

## 1. Repository Audit Findings

- `public.shopkeeper_access_requests` (from Step 7) already supports both existing-shop (`shop_id`) and proposed new-shop (`proposed_shop_name`) requests via `access_request_target`, enforces pending/review state integrity via `access_request_review`, and prevents duplicate pending requests via `access_requests_pending_shop_idx` and `access_requests_pending_name_idx` (`23505`).
- Step 10 RLS (`shopkeeper_access_requests_read`, `shopkeeper_access_requests_insert`) and column-level grants (`INSERT (requester_id, shop_id, proposed_shop_name, message)`) already enforce self-only reads/inserts, active-account checks, and non-modifiable `request_status` / reviewer columns. **No new database migration was required.**
- Safe redirect preservation needed minor enhancements on `/register`, `/verify-email`, `/login`, and `/auth/confirm` so shopkeepers registering from `/shopkeeper-request` return to `/shopkeeper-request` after email confirmation without weakening redirect validation or changing the allowlisted `/auth/confirm` redirect URL.

---

## 2. Features Implemented

- **Shopkeeper Onboarding Page (`/shopkeeper-request`)**:
  - Replaced the old placeholder under `(auth)` with a full onboarding page at `src/app/(public)/shopkeeper-request/page.tsx` mounted in `PublicLayout` (`SiteHeader` + `SiteFooter`).
  - Displays *"Bring Your Campus Shop Online."*, a clear 4-step process, honest disclosure that administrator review arrives in Step 16, and auth/verification/active-account gates.
  - Supports both **existing listed shop** selection (live client-side search over `published` + `verified` public shops from Supabase, never exposing draft/unverified shops, gracefully handling an empty directory) and **proposed new shop** requests.
  - Displays a clear post-submission confirmation screen with `Pending review` status and links to `/account/shopkeeper-requests`, `/account`, and `/`.
- **Shared Authentication & Safe Redirect Integration**:
  - Reuses Supabase Auth (`/register`, `/login`, `/verify-email`, `/auth/confirm`) with any valid email address (no institutional email requirement).
  - Preserves validated internal `next` destinations across registration, verification, and login via `safeAuthDestination` and a short-lived HttpOnly `nitr_auth_next` cookie.
  - Existing authorized shopkeepers see a direct link to `/shopkeeper`; pending applicants remain blocked from `/shopkeeper`.
- **Application Status Tracking (`/account/shopkeeper-requests` & `/account`)**:
  - Created `src/app/(student)/account/shopkeeper-requests/page.tsx` (+ `loading.tsx`) displaying only the authenticated user's own requests under RLS (`Pending review`, `Approved`, `Rejected`, `Withdrawn`, submission date, optional review date, and permitted rejection reason).
  - Added a dedicated *Shopkeeper access* card on `src/app/(student)/account/page.tsx` showing approved portal access, pending application counts, or an onboarding link—kept strictly separate from personal profile details and never labeling a pending applicant as an approved shopkeeper.

---

## 3. Security Protections Verified

- All queries and inserts run under `createSupabaseServerClient()` (never `createSupabaseAdminClient()`).
- Server Action derives `requester_id` from `getCurrentUser()`, enforces `email_confirmed_at` and active `account_status`, verifies existing shops are `published` + `verified`, and ignores any client-supplied `requester_id`, `request_status`, `reviewed_by`, `role`, or `account_status`.
- Submitting a request never changes `profiles.role`, never creates `shopkeeper_assignments`, and never inserts into `shops`.
- Protected routes (`/account`, `/account/shopkeeper-requests`, `/shopkeeper`, `/admin`) emit `Cache-Control: private, no-store` and redirect unauthorized users cleanly.
- No sensitive KYC documents (Aadhaar, bank details, government IDs, financial documents) are requested.

---

## 4. Verification Results

| Check | Result | Details |
| --- | --- | --- |
| Unit tests (`node --test`) | **PASS (41/41)** | `step14-shopkeeper-requests.test.cjs` + Step 8, 9, 12, 13 suites |
| TypeScript (`npm run typecheck`) | **PASS** | `tsc --noEmit` — 0 errors |
| ESLint (`npm run lint`) | **PASS** | `next lint` — 0 warnings, 0 errors |
| Production build (`npm run build`) | **PASS** | All 26 routes compiled cleanly |
| Local Supabase integration (`tests/step14-integration-local.cjs`) | **PASS** | Verified anonymous onboarding, protected `/account/shopkeeper-requests`, public shop selector & draft-shop privacy, existing-shop & proposed-shop submission, `23505` duplicate rejection, zero role/assignment/shop side effects, impersonation/self-approval/reviewer/suspension denial, cross-user privacy, pending `/shopkeeper` denial, persistence on `/account` & `/account/shopkeeper-requests`, and full cleanup of all temporary users, shops, and requests; local Supabase stopped cleanly |
| Read-only production check (`ngfnzvtzlwimpspfsjzi`) | **PASS** | Verified `/`, `/shops`, `/register`, `/verify-email`, `/shopkeeper-request`, `/design-system` (`200`), `/account`, `/account/shopkeeper-requests`, `/admin`, `/shopkeeper` (`307` → `/login` with `no-store`), and `/api/health/supabase` (`200`, `status: connected`). **Zero production users, shops, assignments, or requests were created.** |

---

## 5. Files Created & Modified

### Created
- `src/features/shopkeeper/lib/validation.ts`
- `src/features/shopkeeper/lib/submit-request-core.ts`
- `src/features/shopkeeper/lib/requests-server.ts`
- `src/features/shopkeeper/actions.ts`
- `src/features/shopkeeper/components/shopkeeper-request-form.tsx`
- `src/app/(public)/shopkeeper-request/page.tsx`
- `src/app/(student)/account/shopkeeper-requests/page.tsx`
- `src/app/(student)/account/shopkeeper-requests/loading.tsx`
- `tests/step14-shopkeeper-requests.test.cjs`
- `tests/step14-integration-local.cjs`
- `docs/SHOPKEEPER_REGISTRATION.md`
- `docs/STEP_14_REPORT.md`

### Modified
- `src/features/auth/actions.ts`
- `src/features/auth/components/auth-form.tsx`
- `src/app/auth/confirm/route.ts`
- `src/app/(auth)/login/page.tsx`
- `src/app/(auth)/register/page.tsx`
- `src/app/(auth)/verify-email/page.tsx`
- `src/app/(student)/account/page.tsx`
- `docs/ARCHITECTURE.md`
- `docs/AUTHENTICATION.md`

### Removed
- `src/app/(auth)/shopkeeper-request/page.tsx` (replaced by `src/app/(public)/shopkeeper-request/page.tsx`)

---

## 6. Remaining Limitations & Ongoing Advisory

- **Administrator-created shopkeeper accounts**: Scheduled for Step 15.
- **Administrator approval & shop assignment UI**: Scheduled for Step 16 (applications remain `Pending review` until reviewed).
- **Production authenticated write test**: Not executed because creating production users/requests requires explicit authorization.
- **Unresolved Next.js 15 / PostCSS dependency advisory (public-launch hold)**: Remains under documented temporary risk acceptance (only reviewed repository CSS with trusted plugins; no user-supplied CSS or untrusted source maps; no unapproved major Next.js upgrade). Reassess before public launch.
- **No manual actions required** for Step 14 (no new migrations or environment variables).
