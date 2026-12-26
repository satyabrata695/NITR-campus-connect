# Shopkeeper Registration and Onboarding

> **Status**: Implemented and verified in Step 14 (`NITR Campus Connect`).
> **Database Schema**: Reuses the existing `public.shopkeeper_access_requests`, `public.shops`, `public.profiles`, and `public.shopkeeper_assignments` tables with Step 10 RLS policies and column-level grants—**no new database migration was required**.

---

## 1. Onboarding Architecture

NITR Campus Connect uses a single shared authentication system (Supabase Auth) for students, campus members, shopkeepers, and administrators. There is no separate shopkeeper user table or password store.

Step 14 implements the **self-service shopkeeper access request** path:

1. Visitor opens `/shopkeeper-request` (*"Bring Your Campus Shop Online."*).
2. Visitor signs in (`/login?next=%2Fshopkeeper-request`) or registers (`/register?next=%2Fshopkeeper-request`) with any valid email address (no NIT Rourkela institutional email required).
3. Safe internal `next` redirects preserve `/shopkeeper-request` across registration, `/verify-email`, `/auth/confirm` (via a short-lived HttpOnly `nitr_auth_next` cookie sanitized with `safeAuthDestination`), and login.
4. Once signed in with an **email-confirmed**, **active** account, the applicant submits either:
   - **Existing listed shop request**: selects a publicly discoverable (`published` + `verified`) campus shop and explains their ownership/management role.
   - **Proposed new shop request**: provides a proposed shop name and campus details for an unlisted shop.
5. Submission inserts a row into `public.shopkeeper_access_requests` in the `pending` state. It **never** promotes `profiles.role`, **never** creates a `shopkeeper_assignments` record, and **never** creates an official `shops` row.

---

## 2. Routes & Components

| Route / File | Responsibility |
| --- | --- |
| `/shopkeeper-request` (`src/app/(public)/shopkeeper-request/page.tsx`) | Public onboarding explanation, auth/verification/active-account gates, and interactive request form |
| `/account/shopkeeper-requests` (`src/app/(student)/account/shopkeeper-requests/page.tsx`) | Authenticated applicant's own request history and status tracking (`force-dynamic`, `no-store`) |
| `/account` (`src/app/(student)/account/page.tsx`) | Dedicated *Shopkeeper access* card showing approved portal link, pending request summary, or request CTA |
| `src/features/shopkeeper/lib/validation.ts` | Zod input validation, message composition, and friendly status metadata |
| `src/features/shopkeeper/lib/submit-request-core.ts` | Pure, unit-testable submission logic enforcing auth, confirmation, active status, public shop verification, and duplicate handling |
| `src/features/shopkeeper/lib/requests-server.ts` | `server-only` RLS-scoped queries for discoverable public shops and the current user's requests |
| `src/features/shopkeeper/actions.ts` | `"use server"` `submitShopkeeperRequest` Server Action |
| `src/features/shopkeeper/components/shopkeeper-request-form.tsx` | Accessible client form with existing/new shop switcher, live shop search, validation, and confirmation view |

---

## 3. Request Status Lifecycle

Database enum `public.request_status`:

| Database Value | User-Facing Label | Meaning |
| --- | --- | --- |
| `pending` | **Pending review** | Newly submitted; awaiting administrator review (Step 16). Grants zero management access. |
| `approved` | **Approved** | Reviewed and approved by an administrator via `admin_review_shopkeeper_request` (Step 16). |
| `rejected` | **Rejected** | Reviewed and rejected with a required `rejection_reason` displayed to the applicant. |
| `withdrawn` | **Withdrawn** | Request withdrawn (supported by schema). |

---

## 4. Database Integration & Security Protections

All queries and mutations use the caller's request-scoped `createSupabaseServerClient()` (never `createSupabaseAdminClient()`):

- **Column-level INSERT grants**: `authenticated` may insert only `(requester_id, shop_id, proposed_shop_name, message)`.
- **RLS INSERT policy (`shopkeeper_access_requests_insert`)**: requires `requester_id = auth.uid()`, `campus_private.active_role() is not null`, `request_status = 'pending'`, and `reviewed_by / reviewed_at / rejection_reason` all `NULL`.
- **RLS SELECT policy (`shopkeeper_access_requests_read`)**: restricts visibility to `requester_id = auth.uid() or campus_private.is_admin()`. Anonymous users have zero privileges.
- **Target exclusivity (`access_request_target`)**: enforces `shop_id` XOR `proposed_shop_name`.
- **Duplicate prevention**: partial unique indexes `access_requests_pending_shop_idx` and `access_requests_pending_name_idx` reject duplicate pending requests (`23505`), which the Server Action maps to a friendly error with a link to `/account/shopkeeper-requests`.
- **Public shop discovery**: existing-shop selection filters explicitly on `publication_status = 'published'` and `verification_status = 'verified'` so draft/unverified/archived shops are never exposed.
- **No sensitive KYC collection**: the form never requests Aadhaar, bank details, government IDs, financial documents, or third-party passwords.

---

## 5. Integration Requirements for Steps 15 & 16

- **Step 15 (Administrator-Created Shopkeeper Accounts)**:
  - Administrators will be able to provision or invite shopkeeper accounts directly without requiring self-service requests, reusing the same `profiles` and `shopkeeper_assignments` tables.
- **Step 16 (Administrator Approval & Shop Assignment)**:
  - Existing-shop requests can be reviewed via the already-deployed `public.admin_review_shopkeeper_request(target, decision, reason)` RPC, which atomically approves the request, promotes `student`/`contributor` → `shopkeeper`, and upserts an active `shopkeeper_assignments` row.
  - Proposed new-shop requests (`shop_id IS NULL`) will require an administrator to create/link the official `shops` record first (since `admin_review_shopkeeper_request` requires an existing non-archived `shop_id` for approval) or reject with a reason.

---

## 6. Verification

- **Unit tests**: `node --test tests/step14-shopkeeper-requests.test.cjs`
- **Local integration tests**: `node tests/step14-integration-local.cjs` (runs against local Supabase stack with isolated fixtures and full cleanup)
- **Static & build checks**: `npm run typecheck`, `npm run lint`, `npm run build`
