# Administrator Dashboard

> **Status**: Implemented in Step 18 (`NITR Campus Connect`). Automated unit, local Supabase integration, build, and read-only production checks passed; live interactive browser visual verification of the Step 17 & Step 18 dashboards is pending Chrome DevTools availability.
> **Database Migration**: None required — reuses the existing 16-table schema, Step 10 RLS, Step 15 invitation records (`public.shopkeeper_invitations`), and Step 16 transactional RPCs and accountability log (`public.shopkeeper_admin_events`).

---

## 1. Dashboard Shell & Navigation

The administrator workspace (`/admin/*`) is wrapped in `AdminDashboardShell` (`src/features/admin/components/admin-dashboard-shell.tsx`), mounted inside `src/app/admin/layout.tsx`:

- **Desktop**: Persistent left sidebar (`w-72`) with NITR Campus Connect branding, signed-in administrator identity, grouped working navigation, light/dark `ThemeToggle` (`src/components/layout/theme-toggle.tsx`), public-site link, personal account link, and `LogoutButton`.
- **Mobile**: Compact sticky top bar with `ThemeToggle` and a slide-over navigation drawer (`Sheet`).
- **Navigation groups (working routes only)**:
  - **Overview**: Dashboard (`/admin`)
  - **Campus management**: Shops (`/admin/shops`), Shopkeepers (`/admin/shopkeepers`), Applications (`/admin/shopkeeper-requests`, with live pending count badge), Invite Shopkeeper (`/admin/shopkeepers/invite`)
  - **Account management**: Users & Accounts (`/admin/users`)
  - **Platform activity**: Activity History (`/admin/activity`)
  - **General**: Public website (`/`), Personal account (`/account`), Sign out
- Future modules (such as shop creation/publication management in Step 19, platform settings, or moderation tools) are not exposed as misleading fake buttons.

---

## 2. Exact Database-Backed Metrics (`/admin`)

`getAdminDashboardOverview()` (`src/features/admin/lib/dashboard-server.ts`, `server-only`, React `cache()`) queries exact database counts via the signed-in administrator's RLS-enforced `createSupabaseServerClient()` (never `service_role`):

| Metric | Exact Database Definition |
| --- | --- |
| **Registered accounts** | `count(*)` on `public.profiles` |
| **Active accounts** | `count(*)` on `public.profiles` where `account_status = 'active'` |
| **Authorized shopkeepers** | Count of **distinct** `user_id` values in `public.shopkeeper_assignments` where `assignment_status = 'active'`, joined inner to `public.shops` (`publication_status <> 'archived'`) and `public.profiles` (`role = 'shopkeeper'` and `account_status = 'active'`). **A historical `role = 'shopkeeper'` profile with zero active assignments is NOT counted as an authorized shopkeeper.** |
| **Shopkeeper role profiles** | `count(*)` on `public.profiles` where `role = 'shopkeeper'` (displayed separately in parentheses for transparency) |
| **Campus shops** | `count(*)` on `public.shops`, broken down by `publication_status = 'published'`, `publication_status = 'draft'`, `verification_status = 'verified'`, and `verification_status <> 'verified'` |
| **Pending applications** | `count(*)` on `public.shopkeeper_access_requests` where `request_status = 'pending'` |
| **Open invitations** | `count(*)` on `public.shopkeeper_invitations` where `status IN ('requested', 'sent')` |
| **Activated invitations** | `count(*)` on `public.shopkeeper_invitations` where `status = 'activated'` |
| **Active assignments** | Count of `public.shopkeeper_assignments` rows where `assignment_status = 'active'` on non-archived shops |

- Empty-database states (including current production with `0` shops, `0` requests, `0` invitations, and `0` events) render cleanly with zero fabricated analytics, revenue, ratings, or growth figures.
- Recent queues on `/admin` link directly to Step 15 (`/admin/shopkeepers/invite`) and Step 16 (`/admin/shopkeeper-requests/[requestId]`, `/admin/shopkeepers`) workflows without duplicating business logic.

---

## 3. Read-Only Administrative Directories & Pagination

All Step 18 directories perform **server-side filtering and bounded `.range(from, to)` pagination** using `computePagination()`, `parsePositivePage()`, and `sanitizeSearchQuery()` (`src/features/admin/lib/dashboard-helpers.ts`):

- **Users & Accounts (`/admin/users`)**:
  - Filters by name search (`q`), role (`student`, `contributor`, `shopkeeper`, `admin`), and account status (`active`, `suspended`, `disabled`).
  - Displays friendly role labels (never claiming an ordinary `student` account is a verified NITR student), account status, active shop assignment count (explicitly labeling revoked shopkeepers as `"No active shop assignments"`), join date, and a direct link to `/admin/shopkeepers/[userId]/assignments` for non-admin accounts.
  - **Strictly read-only**: exposes zero role-change, suspension, deletion, or password-modification controls.
- **Campus Shops (`/admin/shops`)**:
  - Filters by name/slug search (`q`), publication status (`draft`, `published`, `archived`), and verification status (`unverified`, `pending`, `verified`, `rejected`).
  - Displays private drafts alongside published listings, categories, campus location, active assigned shopkeepers (via disambiguated FK join `profiles!shopkeeper_assignments_user_id_fkey`), and links to the public shop page only when `published` + `verified`.
- **Activity History (`/admin/activity`)**:
  - Reads append-only accountability records from `public.shopkeeper_admin_events` and filters by `event_type` (`request_approved`, `request_rejected`, `invitation_assigned`, `assignment_created`, `assignment_revoked`), showing actor, target user, shop, assignment role, verification/revocation note, and `Asia/Kolkata` timestamp.

---

## 4. Security, Authorization & Caching

- Every route under `/admin/*` is guarded by `requireRole("admin")` in `src/app/admin/layout.tsx`, per-page `requirePermission("admin:access")`, and independent verification inside `requireAdminAccessContext()` before any database read.
- Anonymous visitors receive `307` → `/login`; authenticated `student`, `shopkeeper`, and `suspended` admin accounts are redirected to `/access-denied`.
- All `/admin/*` pages export `dynamic = "force-dynamic"`, and middleware emits `Cache-Control: private, no-store` so private administrative tables and draft shops never enter shared caches.
- Direct Supabase RLS remains enforced on all 16 public tables with `FORCE RLS`, and legacy Step 10 `admin_review_shopkeeper_request` / direct `shopkeeper_assignments` write privileges remain closed.

---

## 5. Step 19 Readiness

Step 19 (Admin Shop Creation, Editing, Verification & Publication Management) plugs directly into `/admin/shops` inside `AdminDashboardShell`, reusing the same layout, pagination helpers, `requirePermission("admin:access")` guard, and RLS-enforced server queries.
