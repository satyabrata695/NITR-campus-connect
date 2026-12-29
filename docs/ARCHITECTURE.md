# NITR Campus Connect — System Architecture (Step 1)

Step 11 local-only private-image foundation is documented in
[STORAGE_ARCHITECTURE.md](STORAGE_ARCHITECTURE.md). It does not replace the
demonstration pages or enable production Storage; Step 10 remains verification
pending.

This document defines the architectural foundation for **NITR Campus Connect**, a centralized digital platform for NIT Rourkela. It establishes module boundaries, routing conventions, security patterns, and database entity relationships prior to UI/UX design (Step 2) and feature implementation.

---

## 1. Architectural Principles

- **Modular Monolith on Next.js App Router**: Avoids premature microservices while keeping domains strictly isolated under `src/features/*`.
- **Server-First Data Access**: Read paths default to React Server Components (RSC) with request-scoped Supabase server clients (`src/lib/supabase/server.ts`). Mutations flow through validated Server Actions (`src/actions/`) or Route Handlers (`src/app/api/`).
- **Strict Separation of Concerns**:
  - `src/app/` — Routing, layouts, loading/error boundaries, and page composition only.
  - `src/components/` — Reusable, domain-agnostic UI primitives (`ui/`), layout shells (`layout/`), and shared widgets (`shared/`).
  - `src/features/` — Domain-specific components, queries, hooks, and business logic per module.
  - `src/lib/` — Infrastructure clients (Supabase browser/server/admin), environment validation, and pure utilities.
- **Official vs. Community Data Isolation**: Official campus/shop records (menus, prices, operating hours, live status, verified facilities) are stored and managed separately from student-generated content (reviews, community posts, reports).
- **Defense-in-Depth Authorization**: UI checks are for UX only; actual enforcement happens via server-side role checks and PostgreSQL Row Level Security (RLS). The Supabase `service_role` key is strictly server-only (`server-only` guard).

---

## 2. Repository Folder Structure

```text
NITR campus connect/
├── docs/
│   ├── ARCHITECTURE.md          # System architecture reference
│   └── SUPABASE_SETUP.md        # Supabase dashboard, .env.local, and CLI migration guide
├── public/
│   └── images/                  # Static campus and brand assets
├── supabase/
│   └── migrations/              # Future PostgreSQL migrations and RLS policies
├── src/
│   ├── middleware.ts            # Next.js 15 middleware entry point (session refresh)
│   ├── app/                     # App Router routes, layouts, and boundaries
│   │   ├── (public)/            # Unauthenticated public routes (layout.tsx, page.tsx)
│   │   ├── (auth)/              # Authentication route group (layout.tsx)
│   │   ├── (student)/           # Authenticated student account group (layout.tsx)
│   │   ├── shopkeeper/          # Shopkeeper portal layout boundary (layout.tsx)
│   │   ├── admin/               # Admin dashboard layout boundary (layout.tsx)
│   │   ├── api/
│   │   │   ├── health/route.ts          # App health-check route
│   │   │   └── health/supabase/route.ts # Safe Supabase connection verification route
│   │   ├── layout.tsx           # Root layout
│   │   ├── globals.css          # Tailwind CSS v4 + design token entrypoint
│   │   ├── loading.tsx          # Global loading boundary
│   │   ├── error.tsx            # Global error boundary
│   │   └── not-found.tsx        # Global 404 boundary
│   ├── components/
│   │   ├── ui/                  # Reusable shadcn/ui primitives (Step 2)
│   │   ├── layout/              # Reusable headers, sidebars, footers, mobile nav
│   │   └── shared/              # Reusable cards, data tables, status/empty states
│   ├── features/                # Domain-isolated feature modules
│   │   ├── home/                # components/, data/ (isolated sample data for Step 3)
│   │   ├── shops/               # components/, data/, lib/, queries/, types/
│   │   ├── search/
│   │   ├── map/
│   │   ├── campus-live/
│   │   ├── services-facilities/
│   │   ├── events-announcements/
│   │   ├── community/
│   │   ├── notifications/
│   │   ├── auth/
│   │   ├── student/
│   │   ├── shopkeeper/
│   │   ├── admin/
│   │   └── ordering/            # Reserved module boundary for future food ordering
│   ├── lib/
│   │   ├── supabase/            # client.ts, server.ts, middleware.ts, admin.ts, health.ts
│   │   ├── utils/               # cn.ts, index.ts
│   │   ├── env.ts               # Validated public env vars (NEXT_PUBLIC_*)
│   │   └── env.server.ts        # Server-only secrets (`server-only` guard)
│   ├── config/                  # site.ts, routes.ts
│   ├── constants/               # modules.ts
│   ├── types/                   # roles.ts, database.ts
│   ├── hooks/                   # Reusable custom React hooks
│   ├── schemas/                 # Shared Zod validation schemas
│   ├── actions/                 # Server Actions boundary
│   └── styles/                  # tokens.css (design tokens for Step 2)
├── .env.example
├── .gitignore
├── components.json
├── eslint.config.mjs
├── next.config.ts
├── package.json
├── postcss.config.mjs
└── tsconfig.json
```

---

## 3. Planned Route Map (Next.js App Router)

### Public Routes (`src/app/(public)/`) — No Authentication Required
| Route | Module | Purpose |
| --- | --- | --- |
| `/` | Public Homepage | Campus discovery landing page, quick links, featured open shops, live highlights |
| `/shops` | Shop & Restaurant Directory | Filterable, searchable directory of all campus shops and eateries |
| `/shops/[slug]` | Individual Shop Page | Official shop details, menu, prices, hours, live status, and student reviews |
| `/categories` | Shop & Restaurant Directory | Browse shops grouped by category |
| `/map` | Campus Map | Interactive Leaflet + OpenStreetMap view of NITR shops, services, and facilities |
| `/live` | Campus Live | Real-time open/closed status, crowd/availability updates, urgent notices |
| `/services` | Campus Services & Facilities | Campus services directory (printing, laundry, medical, banking, transport, etc.) |
| `/facilities` | Campus Services & Facilities | Campus facilities directory (halls, sports, libraries, auditoriums, labs) |
| `/events` | Events & Announcements | Upcoming and ongoing campus events |
| `/announcements` | Events & Announcements | Official campus and shop announcements |
| `/community` | Student Community | Student discussions, tips, and community-contributed posts (publicly readable; posting requires Student auth) |
| `/contact` | Public Utility | Contact & feedback placeholder for reporting corrections or suggesting listings |

### Authentication Routes (`src/app/(auth)/`)
| Route | Purpose |
| --- | --- |
| `/login` | Sign in for students, shopkeepers, contributors, and admins |
| `/register` | Student account registration |
| `/shopkeeper-request` | Shopkeeper onboarding / shop-claim request submission |
| `/forgot-password` | Password reset request |
| `/reset-password` | Password reset completion |

### Student Account Routes (`src/app/(student)/`) — Authenticated (`student`+)
| Route | Purpose |
| --- | --- |
| `/account` | Student profile and preferences |
| `/account/favourites` | Saved/favourite shops and items |
| `/account/notifications` | Notification center and preferences |

### Shopkeeper Portal (`src/app/shopkeeper/`) — Authenticated (`shopkeeper`, scoped to assigned shops)
| Route | Purpose |
| --- | --- |
| `/shopkeeper` | Shopkeeper overview dashboard |
| `/shopkeeper/shops` | List of shops assigned to the logged-in shopkeeper |
| `/shopkeeper/shops/[shopId]/info` | Edit shop profile, location, contact, and media |
| `/shopkeeper/shops/[shopId]/menu` | Manage menu categories and menu items |
| `/shopkeeper/shops/[shopId]/pricing` | Manage item pricing and availability toggles |
| `/shopkeeper/shops/[shopId]/hours` | Manage regular and holiday operating hours |
| `/shopkeeper/shops/[shopId]/status` | Toggle live open/closed and availability status (Realtime) |
| `/shopkeeper/shops/[shopId]/announcements` | Manage shop notices, scheduled publication, promotional offers, and private announcement images |

### Admin Dashboard (`src/app/admin/`) — Authenticated (`admin`)
| Route | Purpose |
| --- | --- |
| `/admin` | Platform metrics and moderation overview |
| `/admin/shops` | Create, verify, suspend, and manage all shops |
| `/admin/shops/[shopId]/announcements` | Review, unpublish, archive, and audit shop announcements and offers |
| `/admin/shopkeeper-requests` | Review, approve, or reject shopkeeper onboarding/assignment requests |
| `/admin/shopkeepers` | Manage shopkeeper accounts and shop assignments |
| `/admin/users` | Manage platform users and role assignments |
| `/admin/categories` | Manage shop categories and taxonomy |
| `/admin/services-facilities` | Manage campus services and facilities records |
| `/admin/events-announcements` | Manage official events and platform-wide announcements |
| `/admin/reports` | Moderation queue for user reports and flagged content |
| `/admin/settings` | Platform configuration and feature flags (including future ordering toggle) |

---

## 4. Module Dependency Overview

```mermaid
flowchart TD
  AppRoutes["src/app (Route Groups & Layouts)"]
  UI["src/components (ui, layout, shared)"]
  Core["src/lib + src/types + src/config + src/schemas"]

  PublicMod["Public Modules\n(shops, search, map, campus-live,\nservices-facilities, events-announcements)"]
  CommunityMod["Community & Student Modules\n(community, student, notifications)"]
  PortalMod["Management Portals\n(shopkeeper, admin)"]
  AuthMod["Auth & RBAC Module\n(auth)"]
  OrderingMod["Future Module\n(ordering)"]

  AppRoutes --> PublicMod
  AppRoutes --> CommunityMod
  AppRoutes --> PortalMod
  AppRoutes --> AuthMod

  PublicMod --> UI
  PublicMod --> Core
  CommunityMod --> UI
  CommunityMod --> Core
  CommunityMod --> AuthMod
  PortalMod --> UI
  PortalMod --> Core
  PortalMod --> AuthMod
  PortalMod --> PublicMod
  OrderingMod -. "Future phase" .-> PublicMod
  OrderingMod -. "Future phase" .-> AuthMod
  OrderingMod -. "Future phase" .-> Core
```

**Dependency rules:**
- Feature modules MUST NOT import from `src/app/`.
- `src/components/ui` MUST NOT import from `src/features/`.
- Cross-feature imports go through each feature's public barrel (`index.ts`), never deep internal files.
- `src/features/ordering/` is isolated so future cart, checkout, and payment flows can plug into `shops` and `auth` without refactoring existing modules.

---

## 5. Preliminary Database Entity Relationship Overview

> Step 7 supersedes this preliminary entity sketch. See [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md)
> for the implemented 14-table schema, unified catalogues, category join table,
> hours constraints and default-deny grants. Future entities below are planning
> context only: they are not created, and Realtime is not enabled by Step 7.

Official shop/campus entities are strictly separated from student-generated entities.

```mermaid
erDiagram
  PROFILES ||--o{ SHOPKEEPER_REQUESTS : submits
  PROFILES ||--o{ SHOPKEEPER_ASSIGNMENTS : holds
  SHOPS ||--o{ SHOPKEEPER_ASSIGNMENTS : assigned_to
  SHOP_CATEGORIES ||--o{ SHOPS : categorizes
  SHOPS ||--o{ MENU_CATEGORIES : contains
  MENU_CATEGORIES ||--o{ MENU_ITEMS : groups
  SHOPS ||--o{ SHOP_OPERATING_HOURS : defines
  SHOPS ||--|| SHOP_LIVE_STATUS : tracks
  SHOPS ||--o{ ANNOUNCEMENTS : publishes
  PROFILES ||--o{ REVIEWS : writes
  SHOPS ||--o{ REVIEWS : receives
  PROFILES ||--o{ FAVOURITES : saves
  SHOPS ||--o{ FAVOURITES : saved_in
  PROFILES ||--o{ NOTIFICATIONS : receives
  PROFILES ||--o{ REPORTS : files
  PROFILES ||--o{ AUDIT_LOGS : triggers
  PROFILES ||--o{ SERVICES : manages
  PROFILES ||--o{ FACILITIES : manages
  PROFILES ||--o{ EVENTS : manages
  PROFILES ||--o{ ORDERS_FUTURE : places
  SHOPS ||--o{ ORDERS_FUTURE : fulfills
  ORDERS_FUTURE ||--o{ PAYMENTS_FUTURE : settled_by
```

### Entity Grouping
1. **Identity & Access**: `profiles` (1:1 with `auth.users`), `shopkeeper_requests`, `shopkeeper_assignments`, `audit_logs`.
2. **Official Shop Domain**: `shop_categories`, `shops`, `menu_categories`, `menu_items`, `shop_operating_hours`, `shop_live_status` (Supabase Realtime enabled).
3. **Official Campus Directory**: `services`, `facilities`, `events`, `announcements` (scoped by `platform` or `shop`).
4. **Student & Community Domain (Isolated)**: `reviews`, `favourites`, `community_posts` (when community module is built), `reports`, `notifications`.
5. **Future Ordering Domain (Deferred)**: `orders`, `order_items`, `payments`.

---

## 6. Authentication, Roles & Row Level Security (RLS) Design

- **Supabase Auth** manages credentials, sessions, email verification, and password recovery using HTTP-only cookies via `@supabase/ssr`.
- **Roles (`src/types/roles.ts`)**:
  - `visitor`: Unauthenticated. Read-only access to public tables (`shops`, `menu_items`, `shop_live_status`, `services`, `facilities`, `events`, `announcements`, public `reviews`).
  - `student`: Authenticated. Can manage own `profile`, `favourites`, `reviews`, `reports`, and community posts.
  - `shopkeeper`: Authenticated. Write access to `shops`, `menu_categories`, `menu_items`, `shop_operating_hours`, `shop_live_status`, and shop `announcements` **strictly restricted** via RLS to rows where an active record exists in `shopkeeper_assignments(user_id = auth.uid(), shop_id = target_shop_id)`.
  - `contributor` (extensible): Authenticated. Optional scoped permissions for `services`, `facilities`, or `events`.
  - `admin`: Authenticated. Full platform management, request approval, user/role administration, moderation, and audit logging.
- **Session & Route Protection Layers**:
  1. `src/middleware.ts` (active Next.js 15 entry point delegating to `src/lib/supabase/middleware.ts`): Refreshes Supabase session cookies when configured; role-based redirects for `/account/*`, `/shopkeeper/*`, and `/admin/*` will be wired here in the Auth step while leaving all `(public)` routes open.
  2. Server Layout / Server Action Guards: Re-verifies user role on the server—and for `/shopkeeper/shops/[shopId]/*`, verifies active `shopkeeper_assignments` membership for the target `shopId`—before rendering portal data or running mutations.
  3. PostgreSQL RLS Policies: Final source of truth at the database layer.

---

## 7. UI/UX Design System (Completed in Step 2)

The visual system is defined centrally so every future page and portal shares consistent colour, typography, spacing, motion, and accessibility rules without duplicating styles.

- **Colour & Theme Tokens ([`src/styles/tokens.css`](../src/styles/tokens.css), [`src/app/globals.css`](../src/app/globals.css))**:
  - Campus-grounded palette: Deep Forest Green (`--primary`), Warm Parchment (`--background`), Charcoal Ink (`--foreground`), Sage Sand (`--secondary`), and Laterite Terracotta (`--accent`).
  - Full semantic tokens (`--success`, `--warning`, `--destructive`, `--info`) and campus status tokens (`--status-open`, `--status-closed`, `--status-unavailable`, `--status-new`, `--status-featured`, `--status-live`).
  - Dark-mode parity defined under `.dark` with Tailwind CSS v4 `@theme inline` mappings.
- **Typography ([`src/app/layout.tsx`](../src/app/layout.tsx))**:
  - `Plus Jakarta Sans` (`--font-heading`) for headings, `Inter` (`--font-sans`) for body/UI copy, and `JetBrains Mono` (`--font-mono`) with `tabular-nums` for prices, hours, and counts.
- **Component Architecture**:
  - `src/components/ui/`: 23 curated, token-powered shadcn/ui + Radix primitives (`Button`, `Input`, `Textarea`, `Label`, `Badge`, `Card`, `Separator`, `Skeleton`, `Avatar`, `Tooltip`, `Dialog`, `Sheet`, `DropdownMenu`, `Select`, `Checkbox`, `RadioGroup`, `Switch`, `Tabs`, `Popover`, `Toaster`, `Breadcrumb`, `Table`, `Pagination`).
  - `src/components/layout/`: Shared layout foundations (`SiteHeader` with mobile drawer, `SiteFooter`, `PageContainer`, `SectionHeading`, `DashboardShell` + `SidebarNav`, `LoadingState`, `EmptyState`, `ErrorState`).
  - `src/components/shared/`: Reusable campus UI patterns decoupled from database queries (`OpeningStatusBadge`, `LiveStatusIndicator`, `ItemAvailabilityBadge`, `PriceDisplay`, `RatingDisplay`, `LocationBlock`, `ShopCard`, `CategoryCard`, `AnnouncementCard`, `EventCard`, `ServiceCard`).
- **Accessibility & Motion**:
  - Status indicators always pair semantic colour with an icon and readable text label.
  - Global `prefers-reduced-motion` guard disables transitions/pulse animations automatically.
- **Development Preview**: Available at `/design-system` (`src/app/design-system/page.tsx`) using clearly labelled demonstration data; kept separate from the public homepage (`src/app/(public)/page.tsx`).

---

## 8. Public Homepage Conventions (Completed in Step 3)

- **Shared Public Shell**: `src/app/(public)/layout.tsx` mounts `SiteHeader` (with active-route awareness, search/login actions, and mobile drawer) and `SiteFooter` (including shopkeeper onboarding link and non-affiliation notice).
- **Modular Sections**: Homepage sections live under `src/features/home/components/` as React Server Components by default, with `hero-search-form.tsx` isolated as the single Client Component for interactive search navigation (`/shops?q=...`).
- **Demonstration Data Isolation**: All illustrative homepage data is isolated in `src/features/home/data/sample-homepage-data.ts` and explicitly labelled as sample data in the UI so it can be replaced cleanly with Supabase queries later.
- **No Broken Links**: Planned destinations linked from the homepage and navigation render `src/components/shared/route-placeholder.tsx` until their dedicated steps are implemented.

---

## 9. Shop & Restaurant Directory Conventions (Completed in Step 4)

- **Supabase-Ready Data Boundary**: `src/features/shops/types/shop.ts` defines the canonical `Shop`, `ShopCategory`, `ShopAvailability`, `PriceRange`, `ShopLocation`, and `DirectoryFilterState` types. Demonstration data is isolated in `src/features/shops/data/sample-shops.ts` so future database queries in `src/features/shops/queries/` can replace it without modifying UI components.
- **URL-Synced Filtering & Sorting**: `src/features/shops/lib/filter-shops.ts` handles parsing (`parseDirectorySearchParams`), serialization (`buildDirectoryQueryString`), and pure client/server filtering & sorting (`filterAndSortShops`) across `q`, `category`, `status`, `price`, `location`, `type`, and `sort`.
- **Responsive Discovery Layout**: `src/app/(public)/shops/page.tsx` renders the Server Component header and hydrates `ShopDirectoryClient` with URL-parsed `initialFilters`, pairing a desktop filter sidebar with a mobile filter `Sheet`, horizontally scrollable category pills, and `loading.tsx`/`error.tsx` route boundaries.

---

## 10. Individual Shop Detail Conventions (Completed in Step 5)

- **Extended Domain Model**: `ShopDetail` in `src/features/shops/types/shop.ts` extends `Shop` with `catalogMode` (`menu` | `products` | `services`), `catalogCategories`, `catalogItems` (with INR pricing, unit labels, dietary tags for food items, and item-level availability), `operatingHours` (`OperatingDaySchedule[]` supporting multi-session and overnight hours), `locationDescription`, and `announcements`.
- **No Data Duplication**: `src/features/shops/data/sample-shop-details.ts` composes detail profiles directly onto `SAMPLE_SHOPS` by slug via `getShopDetailBySlug(slug)` so future Supabase queries can swap cleanly into `src/features/shops/queries/`.
- **Dynamic Route & 404 Handling**: `src/app/(public)/shops/[slug]/page.tsx` resolves each shop server-side with `generateMetadata` and invokes `notFound()` for unknown slugs, rendering `src/app/(public)/shops/[slug]/not-found.tsx`.
- **Interactive Catalog Isolation**: Only `src/features/shops/components/shop-catalog-section.tsx` is a Client Component (for category tabs, within-shop search, and available-only filtering); header, shop info, operating hours, location, and announcements remain Server Components.

---

## 11. Supabase Integration, Verification & Migration Workflow (Completed in Step 6)

- **Client Separation (`src/lib/supabase/`)**:
  - `client.ts`: Singleton browser client (`createSupabaseBrowserClient`) using only the public anon/publishable key; intended for Client Components and Realtime subscriptions.
  - `server.ts`: Request-scoped server client (`createSupabaseServerClient`, `server-only`) reading/writing supported SSR session cookies via `@supabase/ssr`; these are not claimed to be HTTP-only.
  - `middleware.ts`: Session refresh helper invoked by `src/middleware.ts`; safely no-ops when env vars are unconfigured or during transient network failures so public pages stay available.
  - `admin.ts`: Privileged server-only client (`createSupabaseAdminClient`, `server-only`) using `SUPABASE_SERVICE_ROLE_KEY`; never imported by Client Components and never used for routine public reads.
- **Environment Validation & Secret Rules**:
  - Public keys (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`) are validated in `src/lib/env.ts` with placeholder detection (`getSupabasePublicConfigStatus`).
  - Server-only secrets (`SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`) are isolated in `src/lib/env.server.ts` behind `import "server-only"`.
  - `.env.local` is ignored by Git; `.env.example` documents every variable without real secrets.
- **Safe Connection Verification**:
  - `src/lib/supabase/health.ts` (`server-only`) and `GET /api/health/supabase` verify configuration, URL validity, server client initialization, project reachability, and API key acceptance against Supabase Auth settings (`/auth/v1/settings`)—works with zero application tables, supports both legacy `anon` and `sb_publishable_...` keys, and exposes zero credentials.
- **Migration Workflow**:
  - Step 7 adds `supabase/migrations/20261220000100_campus_foundation.sql`, read-only preflight SQL and rollback-only database tests. It was manually applied remotely and its history reconciled. SQL tests subsequently passed in isolated PostgreSQL during Step 8. Public routes still use samples. Database types are now CLI-generated from the remote public schema in `src/types/database.generated.ts`, re-exported through `src/types/database.ts`.

## 12. Step 8 authentication implementation

The earlier route map describes the roadmap, not completed authorization. Registration
is generic; `/account` currently requires a validated Auth user, not a particular role.
Role enforcement and comprehensive database policies remain Steps 9 and 10.

`src/features/auth/actions.ts` owns validated authentication mutations, with shared
schemas/error mapping in `lib/validation.ts` and request-cached user validation/guards
in `lib/server.ts`. Existing SSR clients provide session cookies and refresh.
Middleware redirects anonymous account requests before streaming; account rendering
also validates identity. Public browsing remains anonymous, with dynamic session-aware
navigation. Authenticated responses are not publicly cached.

Confirmation uses Supabase token-hash verification at `/auth/confirm`; recovery tokens
are verified on submission of `/reset-password`. `/auth/callback` separately supports
PKCE code exchange. All redirects use a configured origin and validated internal paths.

The profile-provisioning migration passed isolated tests, was applied remotely after
approval, and passed read-only trigger/profile checks. The local server-only
registration gate is enabled. No Step 7 grants or RLS settings are relaxed.
See [AUTHENTICATION.md](AUTHENTICATION.md) and [STEP_8_REPORT.md](STEP_8_REPORT.md).

## 13. Step 9 authorization foundation

Server-only role, account-status and assignment checks are centralized under
`src/features/authorization/`. The narrow caller-derived database function is
deployed; `AUTHORIZATION_CONTEXT_READY=true` enables it in the verified local setup.
Admin/shopkeeper placeholder layouts deny unauthorized access. Step 10 policies
are deployed, but no real management UI is implemented. See [AUTHORIZATION.md](AUTHORIZATION.md)
and [STEP_9_REPORT.md](STEP_9_REPORT.md).

## 14. Step 10 RLS foundation

All 14 tables have reviewed operation-specific policies and least-privilege
grants in `20261220000400_row_level_security.sql` plus `20261220000410_weekly_span_execute.sql`.
Both migrations are tested locally and applied remotely. See
[DATABASE_SECURITY.md](DATABASE_SECURITY.md) and [STEP_10_REPORT.md](STEP_10_REPORT.md).

## 15. Step 12 frontend/backend data integration

Public discovery routes (`/`, `/categories`, `/shops`, `/shops/[slug]`) now
query the linked Supabase database directly through the `server-only`
`src/features/shops/queries/public-shops.ts` module using `createSupabaseServerClient()`
exclusively (never `service_role`). Public queries apply explicit publication,
verification, active, and expiry filters on top of RLS so signed-in managers do
not expose draft/hidden data on public routes. Operating status is evaluated in
`Asia/Kolkata` via `src/features/shops/lib/effective-status.ts`, and private
`campus-images` media uses 60-second batch-signed URLs via
`getAuthorizedImageUrls` + `AuthorizedImage`. Dynamic responses emit
`Cache-Control: private, no-store`. Legacy sample datasets remain isolated for
reference and `/design-system` only; no silent fallback occurs on empty or
failing database reads. See [DATA_INTEGRATION.md](DATA_INTEGRATION.md) and
[STEP_12_REPORT.md](STEP_12_REPORT.md).

## 16. Step 13 student registration and account management

Dedicated student/member account management is implemented under
`src/features/student/` without adding a new database migration:

- `/register` preserves open email/password registration with optional
  institutional-email guidance and a visually distinct *"Own a shop on campus?"*
  preview card linking to `/shopkeeper-request` (Step 14).
- `/account` (`src/app/(student)/account/page.tsx`) is wrapped in the shared
  `SiteHeader`/`SiteFooter` shell (`src/app/(student)/layout.tsx`) and reads the
  authenticated user's real `public.profiles` record via
  `getCurrentUserProfile()` (`createSupabaseServerClient()` under Step 10 RLS,
  never `service_role`).
- Full-name editing (`updateProfileName` Server Action) updates only
  `profiles.full_name` for the active authenticated user under existing RLS and
  column-level grants (`UPDATE (full_name)`), ignoring any client-injected
  privileged fields.
- Profile picture upload, preview, replacement, and removal reuse the Step 11
  `/api/media/avatar` routes and private `campus-images` bucket (60-second
  signed URLs rendered via `UserAvatar` with initials fallback).
- `SiteHeader` receives `getHeaderAccountSummary()` (avatar/initials, display
  name, and server-authorized management link) across public and student layouts.
- The default `student` role is displayed as **Campus Member** (never presented
  as a verified NIT Rourkela student). See [STUDENT_ACCOUNTS.md](STUDENT_ACCOUNTS.md)
  and [STEP_13_REPORT.md](STEP_13_REPORT.md).

## 17. Step 14 shopkeeper registration and onboarding

Self-service shopkeeper onboarding is implemented under `src/features/shopkeeper/`
on top of the existing `public.shopkeeper_access_requests` table and Step 10 RLS
without a new database migration:

- `/shopkeeper-request` (`src/app/(public)/shopkeeper-request/page.tsx`) replaces
  the earlier placeholder with an accessible onboarding page mounted in
  `PublicLayout`. Anonymous visitors can read the onboarding flow and continue
  through `/register?next=%2Fshopkeeper-request` or `/login?next=%2Fshopkeeper-request`.
- Safe internal `next` destinations are preserved across registration,
  `/verify-email`, `/auth/confirm` (via a short-lived HttpOnly `nitr_auth_next`
  cookie validated by `safeAuthDestination`), and login.
- Authenticated, email-confirmed, active users can submit either an
  existing-shop request (selecting from `published` + `verified` public shops)
  or a proposed new-shop request via `submitShopkeeperRequest`
  (`src/features/shopkeeper/actions.ts`), using `createSupabaseServerClient()`
  under Step 10 RLS and column-level INSERT grants (never `service_role`).
- Submitting a request never promotes `profiles.role`, never creates
  `shopkeeper_assignments`, and never creates official `shops` records.
- `/account/shopkeeper-requests` (`src/app/(student)/account/shopkeeper-requests/page.tsx`)
  and the new *Shopkeeper access* section on `/account` display only the
  authenticated user's own requests and statuses under RLS. See
  [SHOPKEEPER_REGISTRATION.md](SHOPKEEPER_REGISTRATION.md) and
  [STEP_14_REPORT.md](STEP_14_REPORT.md).

## 18. Step 15 administrator-created shopkeeper accounts

Administrator-initiated shopkeeper invitations are implemented under
`src/features/admin/` and `src/app/admin/shopkeepers/invite/`:

- Private tracking migration `supabase/migrations/20261220000600_shopkeeper_invitations.sql`
  adds `public.shopkeeper_invitations` (strict admin-only RLS + unique active
  email index) and `public.mark_own_shopkeeper_invitation_activated()`
  (narrow `SECURITY DEFINER` activation helper). Verified locally; pending
  explicit user approval before remote production application.
- `inviteShopkeeper` (`src/features/admin/actions.ts`) independently enforces
  active administrator privileges (`shopkeepers:invite`), reserves the tracking
  row via `createSupabaseServerClient()`, dispatches the invitation email via
  `createSupabaseAdminClient().auth.admin.inviteUserByEmail` (passing only
  `full_name`), handles existing accounts without mutating them, and reconciles
  delivery/failure outcomes.
- `/auth/invite` (`src/app/auth/invite/route.ts`) and `/accept-invite`
  (`src/app/(auth)/accept-invite/page.tsx`) let recipients establish their own
  passwords via a short-lived HttpOnly `nitr_invite_session` marker and land on
  `/account?welcome=invited` with least-privileged `student` role until Step 16
  approval and assignment. See [SHOPKEEPER_INVITATIONS.md](SHOPKEEPER_INVITATIONS.md)
  and [STEP_15_REPORT.md](STEP_15_REPORT.md).

## 19. Step 16 shopkeeper verification, approval, and assignment

Transactional verification, approval, rejection, assignment, and revocation are
implemented under `src/features/admin/` and `/admin/shopkeeper-requests`,
`/admin/shopkeepers`:

- Migration `supabase/migrations/20261220000700_shopkeeper_approvals_and_assignments.sql`
  adds append-only admin accountability table `public.shopkeeper_admin_events`
  (admin-only FORCE RLS) plus narrowly scoped `SECURITY DEFINER` transactional
  RPCs (`admin_approve_shopkeeper_request`, `admin_reject_shopkeeper_request`,
  `admin_assign_shopkeeper`, `admin_revoke_shopkeeper_assignment`,
  `admin_get_user_auth_summary`). Verified locally; pending explicit user
  approval before remote production application.
- `src/app/shopkeeper/layout.tsx` enforces both active `shopkeeper` role AND at
  least one active non-archived shop assignment, immediately revoking portal
  access when no active assignments remain while preserving ordinary `/account`
  access. See [SHOPKEEPER_APPROVALS.md](SHOPKEEPER_APPROVALS.md) and
  [STEP_16_REPORT.md](STEP_16_REPORT.md).

## 20. Step 17 shopkeeper dashboard

The shopkeeper management workspace is mounted under `/shopkeeper/*` using the
responsive `ShopkeeperDashboardShell` (`src/features/shopkeeper/components/shopkeeper-dashboard-shell.tsx`)
without any new database migration:

- Working routes: `/shopkeeper` (primary assigned shop overview),
  `/shopkeeper/shops` (My Shops grid), `/shopkeeper/shops/[shopId]` (per-shop
  read-only overview), and `/shopkeeper/shops/[shopId]/media` (Step 11 private
  gallery manager with upload, replace, delete, and cover selection via
  `setShopCoverImage` / `set_shop_cover_image`).
- All dashboard reads run through `src/features/shopkeeper/lib/dashboard-server.ts`
  using `createSupabaseServerClient()` under Step 10 RLS (never `service_role`),
  reuse Step 12's `resolveEffectiveShopStatus()` in `Asia/Kolkata`, and batch-sign
  private `campus-images` URLs (60s TTL).
- Future editing modules (Steps 20–26) are presented as non-interactive `Soon`
  indicators until implemented. See [SHOPKEEPER_DASHBOARD.md](SHOPKEEPER_DASHBOARD.md)
  and [STEP_17_REPORT.md](STEP_17_REPORT.md).

## 21. Step 18 administrator dashboard

The centralized administrator management workspace is mounted under `/admin/*`
using `AdminDashboardShell` (`src/features/admin/components/admin-dashboard-shell.tsx`)
without any new database migration or npm dependency:

- Working routes: `/admin` (exact database-backed overview metrics, prioritized
  quick actions, recent pending applications, recent invitations, and recent
  admin events), `/admin/users` (read-only server-filtered & paginated user
  directory), `/admin/shops` (read-only server-filtered & paginated shop
  directory including private drafts and assigned shopkeepers), and
  `/admin/activity` (read-only server-filtered & paginated audit history from
  `public.shopkeeper_admin_events`), integrated alongside Step 15's
  `/admin/shopkeepers/invite` and Step 16's `/admin/shopkeeper-requests` and
  `/admin/shopkeepers` workflows.
- All dashboard reads run through `src/features/admin/lib/dashboard-server.ts`
  using `createSupabaseServerClient()` under Step 10 RLS (never `service_role`),
  explicitly distinguish active authorized shopkeepers from historical
  `role = 'shopkeeper'` profiles with zero active assignments, and emit
  `Cache-Control: private, no-store`.
- Shared light/dark `ThemeToggle` (`src/components/layout/theme-toggle.tsx`)
  is integrated into both `AdminDashboardShell` and `ShopkeeperDashboardShell`.
  See [ADMIN_DASHBOARD.md](ADMIN_DASHBOARD.md) and [STEP_18_REPORT.md](STEP_18_REPORT.md).

## 22. Step 20 shop creation and lifecycle management

Complete administrator and shopkeeper shop-management workflows were added
alongside migration `supabase/migrations/20261220000800_shop_management_and_audit.sql`
(verified locally; pending explicit user approval before production application):

- **Admin shop routes**: `/admin/shops` (full management table/cards with search,
  category/visibility/verification filters, pagination, and confirmation-guarded
  lifecycle controls), `/admin/shops/new` (draft+unverified by default, automatic
  collision-safe slugging, optional Step 11 cover/gallery upload), `/admin/shops/[shopId]/edit`
  (unsaved-changes guard, embedded `ShopGalleryManager`, lifecycle controls, assigned
  shopkeepers, and shop audit log), and `/admin/activity?scope=shops` (`public.shop_admin_events`).
- **Shopkeeper shop-info route**: `/shopkeeper/shops/[shopId]/info` (promoted from
  `Soon` to active workspace navigation), strictly bounded to permitted business
  fields by both Zod schema (`shopkeeperUpdateShopInfoSchema`) and PostgreSQL
  column-level grants.
- **Audited database RPCs & bypass closure**: Revoked legacy Step 10
  `admin_set_shop_state` and direct `shops` `INSERT`; routed all admin creation,
  updates, and lifecycle transitions (`verify`, `unverify`, `publish`, `unpublish`,
  `archive`, `restore`) through transactional `SECURITY DEFINER` RPCs logging to
  `public.shop_admin_events`. See [STEP_20_REPORT.md](STEP_20_REPORT.md).

## 23. Step 21 catalogue management (menus, products & services)

Complete per-shop menu, product, and service catalogue management was added
alongside migration `supabase/migrations/20261220000900_catalogue_management.sql`
(applied and verified on production `ngfnzvtzlwimpspfsjzi`):

- **Adaptive catalogue workspace**: `src/features/catalog/` provides shared
  validation (`catalog-validation.ts`), pure testable authorization/mutation
  cores (`catalog-cores.ts`), RLS-scoped workspace loader (`catalog-server.ts`),
  server actions (`catalog-actions.ts`), and responsive client dialogs
  (`CatalogWorkspace`, `CatalogCategoryManager`, `CatalogItemFormDialog`) that
  adapt terminology, default item types, and dietary controls across restaurants,
  cafes, retail stores, and campus services.
- **Active routes**: Promoted `/shopkeeper/shops/[shopId]/menu` from `Soon` to
  active navigation in `ShopkeeperDashboardShell` (plus overview shortcut), and
  added `/admin/shops/[shopId]/menu` linked from `/admin/shops/[shopId]/edit`.
- **Lifecycle, Storage & Public integration**: Added `catalog_items.is_archived`
  (Active / Draft / Archived), `'vegan'` dietary support (food-only), active-item
  category-archive guard trigger (`23514`), `shop_id` immutability grants & triggers,
  permanent `DELETE` revocation (`42501`), Step 11 private item-photo integration
  (`shops/{shopId}/items/{itemId}/*.webp`), atomic DB-level administrator audit
  triggers (`catalog_categories`, `catalog_items`, item `shop_media` ->
  `public.shop_admin_events`), and real public `/shops/[slug]` rendering with
  `"Menu or product information has not been added yet."` empty state. See
  [CATALOGUE_MANAGEMENT.md](CATALOGUE_MANAGEMENT.md) and [STEP_21_REPORT.md](STEP_21_REPORT.md).

## 24. Step 22 advanced price management and price history

Dedicated per-shop price management, discount controls, atomic bulk price
updates, and append-only price history were added alongside migration
`supabase/migrations/20261220001000_price_management_and_history.sql`
(applied and verified on production `ngfnzvtzlwimpspfsjzi`):

- **Pricing feature module**: `src/features/pricing/` provides exact paise-based
  INR validation and bulk preview arithmetic (`pricing-validation.ts`), pure
  testable authorization cores (`pricing-cores.ts`), RLS-scoped server loaders
  (`pricing-server.ts`), RPC-backed Server Actions (`pricing-actions.ts`), and
  responsive management UI (`PricingWorkspace`, `PriceEditDialog`,
  `BulkPriceDialog`, `PriceHistoryDialog` with inline SVG price trend chart)
  styled with the Warm Cream, Golden Caramel, and Dark Espresso palette.
- **Active routes & navigation**: Promoted `/shopkeeper/shops/[shopId]/pricing`
  from `Soon` to active workspace navigation in `ShopkeeperDashboardShell`
  (preserving `/pricing` on shop switch), added overview shortcut, and added
  `/admin/shops/[shopId]/pricing` linked from `/admin/shops/[shopId]/edit`.
- **Atomic history, concurrency & public display**: Added `catalog_items.price_updated_at`,
  tightened `catalog_items_valid_discount_check`, created immutable RLS-protected
  `public.catalog_price_history` populated atomically by `AFTER INSERT OR UPDATE`
  triggers across single RPC, bulk RPC, catalogue editor, and direct API updates,
  enforced optimistic concurrency (`40001`) + full bulk rollback, and updated
  public `/shops/[slug]` (`PriceDisplay` + `PublicShopCatalogSection`) to display
  discounted prices, savings badges, `₹0 · Free` vs `Price on enquiry`, and
  confirmed `price_updated_at` timestamps without leaking private history or
  internal reasons. See [PRICE_MANAGEMENT.md](PRICE_MANAGEMENT.md) and
  [STEP_22_REPORT.md](STEP_22_REPORT.md).

## 25. Step 23 opening hours and special schedule management

Complete weekly opening hours, overnight/24-hour scheduling, dated holiday &
special-schedule overrides, and extended Asia/Kolkata (IST) status calculation
were added alongside migration `supabase/migrations/20261220001100_opening_hours_management.sql`
(applied and verified on production `ngfnzvtzlwimpspfsjzi`):

- **Opening hours feature module**: `src/features/hours/` provides 7-day
  wraparound overlap validation & copy helpers (`hours-validation.ts`), pure
  testable authorization cores (`hours-cores.ts`), RLS-scoped server loaders
  (`hours-server.ts`), RPC-backed Server Actions (`hours-actions.ts`), and
  responsive management UI (`HoursWorkspace`, `CopyHoursDialog`,
  `SpecialScheduleDialog`) preserving the Warm Cream, Golden Caramel, Dark
  Espresso, and Deep Coffee palette.
- **Active routes & navigation**: Promoted `/shopkeeper/shops/[shopId]/hours`
  from `Soon` to active workspace navigation in `ShopkeeperDashboardShell`
  (preserving `/hours` on shop switch), added `"Manage hours"` shortcuts on
  `ShopOverviewView` and `/admin/shops/[shopId]/edit`, and added
  `/admin/shops/[shopId]/hours`.
- **Extended IST evaluation & public display**: Extended
  `src/features/shops/lib/effective-status.ts` with 24-hour formatting,
  `schedulePhase` (`open`, `between_sessions`, `closed`, `unknown`),
  `nextOpeningLabel` (14-day IST lookahead across exceptions & weekly hours),
  `nextClosingLabel`, and `nextTransitionLabel`, integrated into
  `PublicShopOperatingHours` and `PublicShopDetailHeader` alongside server-managed
  `shops.schedule_updated_at` without overriding active manual live statuses.
  See [OPENING_HOURS_MANAGEMENT.md](OPENING_HOURS_MANAGEMENT.md) and
  [STEP_23_REPORT.md](STEP_23_REPORT.md).

## 26. Step 24 live shop status management

Complete manual live shop status overrides, quick shopkeeper status controls,
expiry-bounded temporary statuses, append-only private status history, and
enhanced public status presentation were added alongside migration
`supabase/migrations/20261220001200_live_status_management.sql` (applied and
verified on production `ngfnzvtzlwimpspfsjzi`):

- **Live status feature module**: `src/features/status/` provides expiry preset
  and 72-hour/12-hour confirmation validation (`status-validation.ts`), pure
  testable authorization cores (`status-cores.ts`), RLS-scoped server loader
  (`status-server.ts`), RPC-backed Server Actions (`status-actions.ts`),
  prominent 1-tap `QuickStatusBar` embedded on `ShopOverviewView` with explicit
  multi-shop target identification, and `LiveStatusWorkspace` shared across
  shopkeeper and administrator routes.
- **Active routes & navigation**: Promoted `/shopkeeper/shops/[shopId]/status`
  from `Soon` to active workspace navigation in `ShopkeeperDashboardShell`
  (preserving `/status` on shop switch), embedded `QuickStatusBar` + `"Live status"`
  shortcut on `/shopkeeper/shops/[shopId]`, and added `/admin/shops/[shopId]/status`
  linked from `/admin/shops/[shopId]/edit`.
- **Extended status engine & public presentation**: Extended
  `src/features/shops/lib/effective-status.ts` with `campusDateTimeToUtcIso`,
  `nextTransitionIso` (for deterministic "Until next scheduled transition"
  overrides), `formatRelativeFreshness`, and explicit confirmed-vs-scheduled
  `statusSummaryLine`, surfacing confirmed freshness and public messages cleanly
  across homepage Campus Live, Featured Shops, `/shops` (including Open-now
  filtering), and `/shops/[slug]` while keeping private actor identities hidden.
  See [LIVE_STATUS_MANAGEMENT.md](LIVE_STATUS_MANAGEMENT.md) and
  [STEP_24_REPORT.md](STEP_24_REPORT.md).

## 27. Step 25 item availability and sold-out management

Complete per-item availability tracking, sold-out management, atomic bulk
availability updates, optional expected restock timestamps, and append-only
availability history were added alongside migration
`supabase/migrations/20261220001300_item_availability_management.sql` (applied
and verified on production `ngfnzvtzlwimpspfsjzi`):

- **Availability feature module**: `src/features/availability/` provides
  adaptive terminology across food/retail/service catalogues and IST restock
  validation (`availability-validation.ts`), pure testable authorization cores
  (`availability-cores.ts`), RLS-scoped workspace loader
  (`availability-server.ts`), RPC-backed Server Actions
  (`availability-actions.ts`), and responsive mobile-friendly management UI
  (`AvailabilityWorkspace`, `ItemAvailabilityDialog`, `BulkAvailabilityDialog`).
- **Active routes & navigation**: Promoted `/shopkeeper/shops/[shopId]/availability`
  from `Soon` to active navigation in `ShopkeeperDashboardShell` (preserving
  `/availability` on shop switch), added `"Item availability"` shortcut on
  `ShopOverviewView`, added inline quick availability toggles + link inside
  `CatalogWorkspace`, and added `/admin/shops/[shopId]/availability` linked from
  `/admin/shops/[shopId]/edit`.
- **Public catalogue integration**: Updated `PublicShopCatalogSection` and
  `getPublicShopBySlug` to render all 4 states (`Available`, `Sold out`,
  `Temporarily unavailable`, `Availability unknown`), keep sold-out items visible
  with full price & description, enforce strict **Available only** filtering,
  show expected restock estimates and confirmed IST timestamps, and display an
  explicit separation banner whenever the shop itself is closed or unavailable.
  See [ITEM_AVAILABILITY_MANAGEMENT.md](ITEM_AVAILABILITY_MANAGEMENT.md) and
  [STEP_25_REPORT.md](STEP_25_REPORT.md).

## 28. Step 26 announcements, offers and promotional management

Shop notices, daily specials, promotional offers, private announcement photos,
public `/announcements` discovery, and administrator moderation were added
alongside migration `supabase/migrations/20261220001400_announcements_and_offers.sql`
(applied and verified on production `ngfnzvtzlwimpspfsjzi`, 21 public tables).
See [ANNOUNCEMENTS_AND_OFFERS.md](ANNOUNCEMENTS_AND_OFFERS.md) and
[STEP_26_REPORT.md](STEP_26_REPORT.md).

## 29. Step 27 Supabase Realtime integration and core functionality milestone

Database-triggered scoped invalidation broadcasts (`realtime.send` +
`realtime.messages` RLS), centralized singleton subscription management
(`src/features/realtime/`), server-authoritative time-based transition
scheduling (`/api/time` + `time-transitions.ts`), live permission revocation
checks (`/api/realtime/session-check`), and unsaved-edit conflict protection
were added alongside pending migration
`supabase/migrations/20261220001500_realtime_broadcast_foundation.sql`.

- **Zero raw table exposure:** Zero tables are added to `supabase_realtime`
  publication; only minimal 5-field invalidation envelopes are broadcast, and
  clients refetch authoritative server-rendered data via `router.refresh()`.
- **Public & management wiring:** Mounted `PublicRealtimeSync` on `/`, `/shops`,
  `/shops/[slug]`, and `/announcements` (1 channel per page, never per card) and
  `ManagementRealtimeSync` + `RealtimeEditGuardProvider` inside
  `ShopkeeperDashboardShell` and `AdminDashboardShell`.
- **Milestone completion:** Concludes Phase D — Shop Management. See
  [REALTIME_ARCHITECTURE.md](REALTIME_ARCHITECTURE.md),
  [CORE_FUNCTIONALITY_MILESTONE.md](CORE_FUNCTIONALITY_MILESTONE.md), and
  [STEP_27_REPORT.md](STEP_27_REPORT.md).
