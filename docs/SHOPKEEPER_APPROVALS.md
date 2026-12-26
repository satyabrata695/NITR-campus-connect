# Shopkeeper Verification, Approval, and Assignment

> **Status**: Implemented, hardened, and applied to production (`ngfnzvtzlwimpspfsjzi`).
> **Database Migration**: `supabase/migrations/20261220000700_shopkeeper_approvals_and_assignments.sql` — applied and synchronized remotely (all 9 migrations synced; all 16 tables have RLS + FORCE RLS).

---

## 1. Overview & Trust Model

Step 16 completes the bridge between onboarding (Step 14 self-service applications and Step 15 administrator-initiated invitations) and scoped shop management (Step 17+):

- **Manual ownership verification required**: No automated campus business verification is claimed. Every approval or shop assignment requires an active administrator to confirm manual verification (e.g., in-person check at the shop, confirmation from an existing owner, or confirmation via campus authority).
- **Least-privilege boundary**: Neither submitting a request nor activating an invitation grants shop-management permissions. Management access requires BOTH `profiles.role = 'shopkeeper'` (active) AND at least one active, non-archived `shopkeeper_assignments` row.
- **Public publication kept separate**: Approving a proposed new-shop request can create a minimal `draft` + `unverified` (`is_featured = false`) shop record that remains completely invisible to anonymous visitors and public directory routes until separately verified and published.

---

## 2. Administrative Routes

| Route | Guard | Purpose |
| --- | --- | --- |
| `/admin/shopkeeper-requests` | `requireRole("admin")` + `requirePermission("shopkeepers:review-requests")` | Filterable/searchable review queue (`Pending`, `Approved`, `Rejected`, `Withdrawn`, `All`) with live database counts |
| `/admin/shopkeeper-requests/[requestId]` | `requireRole("admin")` + `requirePermission("shopkeepers:review-requests")` | Individual evaluation view (applicant profile, confirmed email via narrow RPC, message, existing assignments, prior requests, approve/reject panels, accountability log) |
| `/admin/shopkeepers` | `requireRole("admin")` + `requirePermission("shopkeepers:manage-assignments")` | Activated administrator-invited accounts awaiting review + shopkeeper assignment overview |
| `/admin/shopkeepers/[userId]/assignments` | `requireRole("admin")` + `requirePermission("shopkeepers:manage-assignments")` | Assign additional shops, verify & assign activated invited users, revoke active assignments, inspect append-only administrative history |

---

## 3. Transactional Database Architecture

Migration `supabase/migrations/20261220000700_shopkeeper_approvals_and_assignments.sql` adds:

1. **`public.shopkeeper_admin_events` (private, append-only)**:
   - Records `request_approved`, `request_rejected`, `invitation_assigned`, `assignment_created`, and `assignment_revoked` with `actor_id`, `target_user_id`, `shop_id`, `request_id`, `invitation_id`, `assignment_id`, `assignment_role`, private `verification_note`, and `created_at`.
   - Enforces `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` with `SELECT` restricted strictly to `campus_private.is_admin()`, zero `anon` privileges, and zero direct client `INSERT`/`UPDATE`/`DELETE` grants (written exclusively by the transactional RPCs).
2. **`public.admin_get_user_auth_summary(target_user)`**:
   - Narrow `SECURITY DEFINER` (`search_path = pg_catalog`, owner `postgres`, `authenticated`-only execute) enforcing `campus_private.is_admin()` and returning only `{ email, email_confirmed_at }`.
3. **`public.admin_approve_shopkeeper_request(...)`**:
   - Enforces `campus_private.is_admin()`, `verification_confirmed = true`, and `requester_id <> auth.uid()` (blocks self-approval).
   - Locks the request row and applicant `profiles` row `FOR UPDATE` to serialize concurrent approve/reject races.
   - For existing-shop requests: verifies `req.shop_id` is non-archived and matches any supplied `assign_shop_id`.
   - For proposed new-shop requests: links an existing non-archived shop OR atomically inserts a minimal `draft` + `unverified` (`is_featured = false`) shop.
   - Atomically updates `shopkeeper_access_requests` (`approved`, `reviewed_by = auth.uid()`, `reviewed_at = now()`), promotes eligible `student`/`contributor` → `shopkeeper`, activates the `shopkeeper_assignments` row, and logs `request_approved`. Any failure rolls back the entire transaction cleanly.
4. **`public.admin_reject_shopkeeper_request(target_request, reason)`**:
   - Locks the request row `FOR UPDATE`, requires `pending` state, non-self reviewer, and non-empty reason (`<= 500` chars), records `rejected` + `reviewed_by` + `reviewed_at` + `rejection_reason`, logs `request_rejected`, and makes zero role or assignment changes.
5. **`public.admin_assign_shopkeeper(...)`**:
   - Supports both activated Step 15 invitations (`source_invitation` verified `status = 'activated'` and `auth_user_id = target_user` — rejecting `sent`, `existing_account`, `failed`, or `expired` invitations) and assigning additional shops to existing shopkeepers.
   - Blocks duplicate active assignments (`23505`), self-assignment, archived shops, and suspended/disabled/admin targets.
6. **`public.admin_revoke_shopkeeper_assignment(target_assignment, revocation_note)`**:
   - Locks the active assignment row `FOR UPDATE`, sets `assignment_status = 'revoked'` (preserving historical record), logs `assignment_revoked`, preserves all other active assignments and the underlying user account, and returns `remaining_active_assignments`.
7. **Legacy bypass closures (applied in the same migration)**:
   - Revoked `EXECUTE` on legacy Step 10 `public.admin_review_shopkeeper_request(uuid, public.request_status, text)` from `public`, `anon`, `authenticated`, and `service_role`.
   - Revoked direct `INSERT`, `UPDATE`, and `DELETE` grants on `public.shopkeeper_assignments` from `public`, `anon`, and `authenticated`, and dropped `shopkeeper_assignments_insert` / `shopkeeper_assignments_update` policies so all assignment writes must flow through the Step 16 transactional RPCs with mandatory verification and append-only `shopkeeper_admin_events` accountability logging.
   - Verified `manager` and `editor` assignment permissions remain consistent between PostgreSQL `campus_private.manage_shop()`, `src/features/authorization/permissions.ts`, and `docs/AUTHORIZATION.md`.

---

## 4. Revocation & Zero-Remaining-Assignment Behaviour

- Because `current_authorization()`, `campus_private.manage_shop()`, `SiteHeader`, `/account`, and `src/app/shopkeeper/layout.tsx` all evaluate **active, non-archived assignments** on every server request:
  - Revoking one assignment immediately denies subsequent requests to `/shopkeeper/shops/[revokedShopId]/*` while keeping other active shop assignments working.
  - Revoking a user's last remaining active assignment immediately redirects `/shopkeeper` to `/access-denied` and removes shopkeeper portal navigation from `/account` and `SiteHeader`—without deleting the user account or disrupting ordinary `/account` functionality.

---

## 5. Production Administrator Setup & Next Steps

- Production (`ngfnzvtzlwimpspfsjzi`) has all 9 migrations synchronized and currently has `0` active administrators (`profiles = 2`). Bootstrap the first production administrator using the documented SQL procedure in [AUTHORIZATION.md](AUTHORIZATION.md) after explicit approval.
- **Step 17 (Shopkeeper Dashboard)** will build out menu, price, operating-hours, and live-status management inside `/shopkeeper/shops/[shopId]/*` on top of these verified assignments.
- **Step 18 (Full Administrator Dashboard)** will unify Step 15–16 tools alongside full user, shop, category, and content administration.
