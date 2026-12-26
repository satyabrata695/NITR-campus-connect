# Multi-User Permission, Security & Integration Verification

> **Milestone**: Step 19 (`NITR Campus Connect`)
> **Scope**: Cross-module verification across public visitors, registered users, pending shopkeeper applicants, administrator-invited accounts, approved shopkeepers (single- and multi-shop), active administrators, suspended accounts, and revoked shopkeeper assignments.
> **Database Migration**: None required — all 9 migrations (`20261220000100`–`20261220000700`) remain synchronized with `16/16` public tables protected by `RLS` + `FORCE RLS`.

---

## 1. Role-Permission Verification Matrix

Verified across Next.js middleware, server-side authorization guards (`requireRole`, `requirePermission`, `requireShopAccess`, `canManageShop`), API route handlers, Server Actions, and PostgreSQL RLS + `SECURITY DEFINER` RPC boundaries:

| Capability / Resource | Visitor (Anon) | Student (Active) | Pending Applicant | Activated Invitee (Unassigned) | Shopkeeper (Assigned Shop) | Shopkeeper (Other / Revoked / Archived) | Admin (Active) | Suspended Account (Admin / Shopkeeper) |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Browse public `/`, `/shops`, published+verified `/shops/[slug]` | Allow (`200`) | Allow (`200`) | Allow (`200`) | Allow (`200`) | Allow (`200`) | Allow (`200`) | Allow (`200`) | Allow (`200`) |
| View draft or archived shop publicly (`/shops`, `/shops/[slug]`) | **Deny (`404`/0 rows)** | **Deny (`404`/0 rows)** | **Deny (`404`/0 rows)** | **Deny (`404`/0 rows)** | **Deny publicly** | **Deny (`404`/0 rows)** | **Deny publicly** (admin sees in `/admin/shops`) | **Deny (`404`/0 rows)** |
| Personal `/account`, own profile name edit, own avatar upload/delete | **Deny (`307`→`/login` / `401`)** | Allow | Allow | Allow | Allow | Allow | Allow | **Deny (`/access-denied` / `403`)** |
| Submit shopkeeper request (`/shopkeeper-request`) | **Deny** | Allow | Duplicate blocked (`23505`) | Allow | Allow (other shops) | Allow | Self-review blocked | **Deny** |
| Read another user's private application (`shopkeeper_access_requests`) | **Deny (0 rows)** | **Deny (0 rows)** | **Deny (0 rows)** | **Deny (0 rows)** | **Deny (0 rows)** | **Deny (0 rows)** | Allow (RLS) | **Deny (0 rows)** |
| Shopkeeper portal (`/shopkeeper`, `/shopkeeper/shops/[shopId]`) | **Deny (`307`→`/login`)** | **Deny (`/access-denied`)** | **Deny (`/access-denied`)** | **Deny (`/access-denied`)** | **Allow (`200`)** | **Deny (`/access-denied`)** | **Deny (`/access-denied`)** | **Deny (`/access-denied`)** |
| Shop media upload/replace/cover/delete (`/api/media/shop*`, `set_shop_cover_image`) | **Deny (`401`/`403`)** | **Deny (`403`)** | **Deny (`403`)** | **Deny (`403`)** | **Allow (`201`/`200`)** | **Deny (`403`)** | Allow (per policy) | **Deny (`403`)** |
| Admin dashboard (`/admin`, `/admin/users`, `/admin/shops`, `/admin/activity`) | **Deny (`307`→`/login`)** | **Deny (`/access-denied`)** | **Deny (`/access-denied`)** | **Deny (`/access-denied`)** | **Deny (`/access-denied`)** | **Deny (`/access-denied`)** | **Allow (`200`)** | **Deny (`/access-denied`)** |
| Admin invitations & Step 16 RPCs (`approve`, `reject`, `assign`, `revoke`, `auth_summary`) | **Deny** | **Deny (`42501`)** | **Deny (`42501`)** | **Deny (`42501`)** | **Deny (`42501`)** | **Deny (`42501`)** | **Allow (with manual verification & non-self checks)** | **Deny (`42501`)** |
| Legacy Step 10 `admin_review_shopkeeper_request` & direct `shopkeeper_assignments` writes | **Deny** | **Deny** | **Deny** | **Deny** | **Deny** | **Deny** | **DENY (`42501` — closed)** | **Deny** |

---

## 2. End-to-End Onboarding Flows Verified (`tests/step19-multiuser-integration-local.cjs`)

1. **Self-Service Onboarding**:
   - Public `signUp` with adversarial `{ role: "admin" }` metadata injection → database trigger ignores client metadata and assigns least-privileged `role = 'student'`.
   - Password-recovery Mailpit delivery verified (`type=recovery` link).
   - Authenticated applicant submits pending `shopkeeper_access_requests` row → confirmed `request_status = 'pending'` and denied `/shopkeeper` (`/access-denied`).
   - Active admin approves via `admin_approve_shopkeeper_request` with `verification_confirmed = true` → user promoted to `role = 'shopkeeper'`, active assignment created, accountability event recorded.
   - Newly approved shopkeeper accesses `/shopkeeper/shops/[assignedShopId]` (`200`) and is denied unrelated `/shopkeeper/shops/[otherShopId]` (`/access-denied`).
2. **Administrator Invitation Onboarding**:
   - Active admin reserves `shopkeeper_invitations` row and sends genuine Supabase Auth invitation email to local Mailpit.
   - Script extracts real `/auth/v1/verify` link from Mailpit, exchanges tokens through `POST /auth/invite`, verifies user-bound `nitr_invite_session=<userId>` cookie and `Referrer-Policy: no-referrer` on `/accept-invite`.
   - Recipient sets their own password and calls `mark_own_shopkeeper_invitation_activated`.
   - Replayed invitation acceptance fails (`has_active_shopkeeper_invitation` → `false`, `POST /auth/invite` → `401`); forged `nitr_invite_session` on an ordinary account fails `/accept-invite`.
   - Activated recipient remains least-privileged and denied `/shopkeeper` until an active admin runs `admin_assign_shopkeeper(..., source_invitation, verification_confirmed = true)`.
   - Assigned recipient signs in with their chosen password, opens their assigned draft shop in `/shopkeeper`, and is denied unrelated shops.

---

## 3. Authentication, Session, Database Security & Transactional Consistency

- **Authentication & Sessions**: Invalid password rejected; corrupted `sb-*-auth-token` cookies redirected `307` → `/login` on `/account`, `/shopkeeper`, and `/admin`; post-logout token immediately redirected `307` → `/login`; `/accept-invite`, `/reset-password`, and `/auth/*` emit `Referrer-Policy: no-referrer` and `Cache-Control: private, no-store`.
- **Database Security Regression**:
  - Verified `16/16` public tables have `relrowsecurity = true` AND `relforcerowsecurity = true` both locally and on linked production (`ngfnzvtzlwimpspfsjzi`).
  - Confirmed revoked legacy Step 10 `admin_review_shopkeeper_request` and direct `INSERT`/`UPDATE`/`DELETE` on `shopkeeper_assignments` fail even for active admins.
  - Verified denial of self-promotion (`profiles.update({ role })`), forged `requester_id`, approval with `verification_confirmed = false`, admin self-assignment (`target_user = auth.uid()`), non-admin & suspended-admin RPC calls, and cross-user reads on `shopkeeper_access_requests`, `shopkeeper_invitations`, and `shopkeeper_admin_events`.
- **Transactional Consistency**:
  - Simultaneous `admin_approve_shopkeeper_request` + `admin_reject_shopkeeper_request` on the same pending request: `FOR UPDATE` row locking serializes execution so exactly `1` succeeds, `1` fails cleanly, and exactly `1` event row is logged in `shopkeeper_admin_events`.
  - Duplicate active assignment rejected with `23505`.
  - Proposed-shop approval failure (duplicate slug collision) rolls back atomically: `request_status` remains `'pending'` and applicant `profiles.role` remains `'student'`.
  - Repeated revocation of an already-revoked assignment fails cleanly.

---

## 4. Revocation, Suspension & Private Storage Isolation

- **Live Session Revocation**:
  - Multi-shop keeper holding `shopA` + `shopShared` had `shopShared` revoked by an active admin without signing out: `/shopkeeper/shops/[shopShared]` immediately denied while `/shopkeeper/shops/[shopA]` remained `200`.
  - Final assignment (`shopA`) revoked: `/shopkeeper` and `POST /api/media/shop` (`403`) immediately denied while ordinary `/account` stayed `200`.
  - `/admin/users` accurately labeled the historical shopkeeper `"No active shop assignments"` rather than reporting active management access.
- **Private Storage (`campus-images`, `public = false`)**:
  - Own avatar upload & deletion verified; suspended users denied `403` on `/api/media/avatar` and `/api/media/shop`; assigned shop upload (`201`), cover selection (`set_shop_cover_image`), replacement (`PUT`), and deletion (`DELETE`) verified; cross-shop deletion denied (`403`); draft & archived shops never appear in public `/shops` or `/shops/[slug]`; zero orphan Storage objects left after cleanup.

---

## 5. Genuine Interactive Browser Visual Verification (Step 17 + Step 18)

Executed using installed Google Chrome in isolated `--headless=new` mode with a temporary `--user-data-dir` and native CDP (no browser/OS security weakening, zero new npm dependencies), visually inspecting rendered PNG screenshots:

- **Desktop (`1440×900`) & Mobile (`390×844`), Light & Dark Modes**:
  - **Step 17 Shopkeeper Dashboard**: verified light & dark overview, real metrics & catalogue preview, interactive shop switcher switching to draft shop + amber `"Not publicly visible yet"` banner (hiding public link), `/shopkeeper/shops`, `/shopkeeper/shops/[shopId]/media`, mobile `Sheet` drawer with shop switcher & links, interactive Sign out, and `0` horizontal overflow (`scrollWidth <= innerWidth`).
  - **Step 18 Administrator Dashboard**: verified light & dark `/admin` overview (metrics, attention banner, pending applications, invitations, recent activity), `/admin/users`, `/admin/shops` (including private drafts & assigned shopkeepers), `/admin/activity`, `/admin/shopkeeper-requests/[id]`, live interactive assignment revocation via Radix `Dialog` (confirming active assignments dropped from `2` to `1` and shop card updated to `"Unassigned"`), mobile table-to-card conversion & mobile drawer, and live browser post-revocation redirect to `/access-denied`.
  - **Runtime integrity**: `0` uncaught exceptions and `0` console errors across all tested flows.

---

## 6. Production, Vercel & Security Advisory Status

- **Production Supabase (`ngfnzvtzlwimpspfsjzi`, read-only verified)**: `9/9` migrations synchronized; `16/16` public tables have `RLS` + `FORCE RLS`; `campus-images` bucket `public = false`; row counts unchanged (`profiles = 2`, `active_admins = 0`, `shops = 0`, `requests = 0`, `invitations = 0`, `assignments = 0`, `admin_events = 0`). Zero production writes performed.
- **Vercel Deployment**: No `.vercel` directory, `vercel.json`, or deployed Vercel URL exists in the repository; live Vercel verification awaits the user supplying the deployed URL and authorizing deployment of Steps 17–19.
- **Security Advisory (Public-Launch Hold)**: Audit of `src/` confirmed zero user-controlled CSS processing or untrusted source-map processing added in Steps 12–18. The transitive high-severity `postcss@8.4.31` advisory under `next@15.5.31` remains accurately documented under conditional temporary mitigation and must be reassessed before campus-wide public launch.
