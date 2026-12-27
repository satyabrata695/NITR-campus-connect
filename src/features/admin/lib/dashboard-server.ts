import "server-only";
import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { hasPermission } from "@/features/authorization/permissions";
import { serverEnv } from "@/lib/env.server";
import type { Enums } from "@/types/database.generated";
import type { InvitationStatus } from "./invitation-validation";
import {
  ADMIN_EVENT_TYPES,
  computePagination,
  parsePositivePage,
  sanitizeSearchQuery,
  type AdminEventType,
  type PaginationMeta,
} from "./dashboard-helpers";

async function requireAdminAccessContext() {
  const user = await getCurrentUser();
  if (!user || serverEnv.AUTHORIZATION_CONTEXT_READY !== "true") return null;
  const context = await getCurrentAuthorizationContext();
  if (
    !context ||
    context.user_id !== user.id ||
    context.role !== "admin" ||
    context.account_status !== "active" ||
    !hasPermission(context, "admin:access")
  ) {
    return null;
  }
  return { user, context };
}

/** Fast exact count of pending shopkeeper applications for sidebar badges. */
export const getAdminPendingRequestCount = cache(async (): Promise<number> => {
  const auth = await requireAdminAccessContext();
  if (!auth) return 0;
  try {
    const client = await createSupabaseServerClient();
    const { count } = await client
      .from("shopkeeper_access_requests")
      .select("id", { count: "exact", head: true })
      .eq("request_status", "pending");
    return count ?? 0;
  } catch {
    return 0;
  }
});

export interface AdminDashboardMetrics {
  totalAccounts: number;
  activeAccounts: number;
  /** Distinct active users with `role = 'shopkeeper'` AND >= 1 active non-archived shop assignment. */
  authorizedShopkeepers: number;
  /** Total profiles with `role = 'shopkeeper'` (including accounts whose assignments were revoked). */
  shopkeeperRoleProfiles: number;
  totalShops: number;
  publishedShops: number;
  draftShops: number;
  verifiedShops: number;
  unverifiedShops: number;
  pendingApplications: number;
  pendingOrSentInvitations: number;
  activatedInvitations: number;
  activeAssignments: number;
}

export interface AdminOverviewData {
  metrics: AdminDashboardMetrics;
  recentPendingApplications: Array<{
    id: string;
    requesterName: string;
    shopName: string;
    isNewShopRequest: boolean;
    createdAt: string;
  }>;
  recentInvitations: Array<{
    id: string;
    recipientName: string;
    recipientEmail: string;
    status: InvitationStatus;
    expiresAt: string | null;
    createdAt: string;
  }>;
  recentEvents: Array<{
    id: string;
    eventType: string;
    actorName: string;
    targetUserName: string;
    shopName: string | null;
    createdAt: string;
  }>;
}

/**
 * Loads exact database-backed platform counts and recent administrative items
 * using the admin's RLS-enforced Supabase client (never `service_role`).
 */
export const getAdminDashboardOverview = cache(
  async (): Promise<
    | { status: "unauthorized" }
    | { status: "ok"; data: AdminOverviewData }
    | { status: "error"; errorMessage: string }
  > => {
    const auth = await requireAdminAccessContext();
    if (!auth) return { status: "unauthorized" };

    try {
      const client = await createSupabaseServerClient();

      const [
        totalAccountsRes,
        activeAccountsRes,
        shopkeeperRoleRes,
        activeAssignmentsRowsRes,
        totalShopsRes,
        publishedShopsRes,
        draftShopsRes,
        verifiedShopsRes,
        unverifiedShopsRes,
        pendingAppsCountRes,
        pendingInvitesCountRes,
        activatedInvitesCountRes,
        recentAppsRes,
        recentInvitesRes,
        recentEventsRes,
      ] = await Promise.all([
        client.from("profiles").select("id", { count: "exact", head: true }),
        client
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("account_status", "active"),
        client
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("role", "shopkeeper"),
        client
          .from("shopkeeper_assignments")
          .select(
            "id, user_id, shops!inner(publication_status), profiles!shopkeeper_assignments_user_id_fkey!inner(role, account_status)"
          )
          .eq("assignment_status", "active")
          .neq("shops.publication_status", "archived"),
        client.from("shops").select("id", { count: "exact", head: true }),
        client
          .from("shops")
          .select("id", { count: "exact", head: true })
          .eq("publication_status", "published"),
        client
          .from("shops")
          .select("id", { count: "exact", head: true })
          .eq("publication_status", "draft"),
        client
          .from("shops")
          .select("id", { count: "exact", head: true })
          .eq("verification_status", "verified"),
        client
          .from("shops")
          .select("id", { count: "exact", head: true })
          .neq("verification_status", "verified"),
        client
          .from("shopkeeper_access_requests")
          .select("id", { count: "exact", head: true })
          .eq("request_status", "pending"),
        client
          .from("shopkeeper_invitations")
          .select("id", { count: "exact", head: true })
          .in("status", ["requested", "sent"]),
        client
          .from("shopkeeper_invitations")
          .select("id", { count: "exact", head: true })
          .eq("status", "activated"),
        client
          .from("shopkeeper_access_requests")
          .select(
            "id, requester_id, shop_id, proposed_shop_name, created_at, shops(name)"
          )
          .eq("request_status", "pending")
          .order("created_at", { ascending: false })
          .limit(5),
        client
          .from("shopkeeper_invitations")
          .select(
            "id, recipient_name, recipient_email, status, expires_at, created_at"
          )
          .order("created_at", { ascending: false })
          .limit(5),
        client
          .from("shopkeeper_admin_events")
          .select("id, event_type, actor_id, target_user_id, shop_id, created_at")
          .order("created_at", { ascending: false })
          .limit(5),
      ]);

      if (totalAccountsRes.error || totalShopsRes.error) {
        return {
          status: "error",
          errorMessage:
            "We could not load platform dashboard metrics right now.",
        };
      }

      type ActiveAsgnRow = {
        id: string;
        user_id: string;
        profiles: {
          role: Enums<"profile_role">;
          account_status: Enums<"account_status">;
        } | null;
      };
      const activeAsgnRows = (activeAssignmentsRowsRes.data ??
        []) as unknown as ActiveAsgnRow[];
      const authorizedShopkeeperIds = new Set(
        activeAsgnRows
          .filter(
            (r) =>
              r.profiles?.role === "shopkeeper" &&
              r.profiles?.account_status === "active"
          )
          .map((r) => r.user_id)
      );

      // Batch resolve names for recent pending applications and recent events
      type RawRecentApp = {
        id: string;
        requester_id: string;
        shop_id: string | null;
        proposed_shop_name: string | null;
        created_at: string;
        shops: { name: string } | null;
      };
      const rawApps = (recentAppsRes.data ?? []) as unknown as RawRecentApp[];

      type RawRecentEvent = {
        id: string;
        event_type: string;
        actor_id: string;
        target_user_id: string;
        shop_id: string | null;
        created_at: string;
      };
      const rawEvents = (recentEventsRes.data ??
        []) as unknown as RawRecentEvent[];

      const userIdsToResolve = Array.from(
        new Set([
          ...rawApps.map((a) => a.requester_id),
          ...rawEvents.flatMap((e) => [e.actor_id, e.target_user_id]),
        ])
      );
      const shopIdsToResolve = Array.from(
        new Set(rawEvents.map((e) => e.shop_id).filter(Boolean) as string[])
      );

      const [resolvedProfiles, resolvedShops] = await Promise.all([
        userIdsToResolve.length > 0
          ? client
              .from("profiles")
              .select("id, full_name")
              .in("id", userIdsToResolve)
          : Promise.resolve({ data: [] }),
        shopIdsToResolve.length > 0
          ? client.from("shops").select("id, name").in("id", shopIdsToResolve)
          : Promise.resolve({ data: [] }),
      ]);

      const nameMap = new Map<string, string>();
      for (const p of (resolvedProfiles.data ?? []) as Array<{
        id: string;
        full_name: string | null;
      }>) {
        nameMap.set(p.id, p.full_name?.trim() || "Unnamed user");
      }
      const shopNameMap = new Map<string, string>();
      for (const s of (resolvedShops.data ?? []) as Array<{
        id: string;
        name: string;
      }>) {
        shopNameMap.set(s.id, s.name);
      }

      const rawInvites = (recentInvitesRes.data ?? []) as Array<{
        id: string;
        recipient_name: string;
        recipient_email: string;
        status: InvitationStatus;
        expires_at: string | null;
        created_at: string;
      }>;

      return {
        status: "ok",
        data: {
          metrics: {
            totalAccounts: totalAccountsRes.count ?? 0,
            activeAccounts: activeAccountsRes.count ?? 0,
            authorizedShopkeepers: authorizedShopkeeperIds.size,
            shopkeeperRoleProfiles: shopkeeperRoleRes.count ?? 0,
            totalShops: totalShopsRes.count ?? 0,
            publishedShops: publishedShopsRes.count ?? 0,
            draftShops: draftShopsRes.count ?? 0,
            verifiedShops: verifiedShopsRes.count ?? 0,
            unverifiedShops: unverifiedShopsRes.count ?? 0,
            pendingApplications: pendingAppsCountRes.count ?? 0,
            pendingOrSentInvitations: pendingInvitesCountRes.count ?? 0,
            activatedInvitations: activatedInvitesCountRes.count ?? 0,
            activeAssignments: activeAsgnRows.length,
          },
          recentPendingApplications: rawApps.map((a) => ({
            id: a.id,
            requesterName: nameMap.get(a.requester_id) ?? "Unnamed user",
            shopName:
              a.shop_id === null
                ? (a.proposed_shop_name?.trim() || "Proposed shop")
                : (a.shops?.name ?? "Campus shop"),
            isNewShopRequest: a.shop_id === null,
            createdAt: a.created_at,
          })),
          recentInvitations: rawInvites.map((inv) => ({
            id: inv.id,
            recipientName: inv.recipient_name,
            recipientEmail: inv.recipient_email,
            status: inv.status,
            expiresAt: inv.expires_at,
            createdAt: inv.created_at,
          })),
          recentEvents: rawEvents.map((e) => ({
            id: e.id,
            eventType: e.event_type,
            actorName: nameMap.get(e.actor_id) ?? "Administrator",
            targetUserName: nameMap.get(e.target_user_id) ?? "Unnamed user",
            shopName: e.shop_id ? (shopNameMap.get(e.shop_id) ?? null) : null,
            createdAt: e.created_at,
          })),
        },
      };
    } catch {
      return {
        status: "error",
        errorMessage: "Unable to connect to load administrator dashboard data.",
      };
    }
  }
);

export interface AdminUserDirectoryItem {
  id: string;
  fullName: string;
  role: Enums<"profile_role">;
  accountStatus: Enums<"account_status">;
  createdAt: string;
  activeAssignmentCount: number;
  pendingRequestCount: number;
}

/** Server-side filtered and paginated read-only administrator user directory. */
export const getAdminUsersDirectory = cache(
  async (params: {
    q?: string;
    role?: string;
    status?: string;
    page?: string;
    pageSize?: number;
  }): Promise<
    | { status: "unauthorized" }
    | {
        status: "ok";
        users: AdminUserDirectoryItem[];
        pagination: PaginationMeta;
      }
    | { status: "error"; errorMessage: string }
  > => {
    const auth = await requireAdminAccessContext();
    if (!auth) return { status: "unauthorized" };

    const pageSize = params.pageSize ?? 20;
    const requestedPage = parsePositivePage(params.page);
    const search = sanitizeSearchQuery(params.q);
    const roleFilter =
      params.role &&
      ["student", "contributor", "shopkeeper", "admin"].includes(params.role)
        ? (params.role as Enums<"profile_role">)
        : null;
    const statusFilter =
      params.status &&
      ["active", "suspended", "disabled"].includes(params.status)
        ? (params.status as Enums<"account_status">)
        : null;

    try {
      const client = await createSupabaseServerClient();

      // Count total matching rows first for accurate bounded pagination.
      let countQuery = client
        .from("profiles")
        .select("id", { count: "exact", head: true });
      if (search) countQuery = countQuery.ilike("full_name", `%${search}%`);
      if (roleFilter) countQuery = countQuery.eq("role", roleFilter);
      if (statusFilter)
        countQuery = countQuery.eq("account_status", statusFilter);

      const { count, error: countError } = await countQuery;
      if (countError) {
        return {
          status: "error",
          errorMessage: "We could not load the user directory right now.",
        };
      }

      const pagination = computePagination(count ?? 0, requestedPage, pageSize);
      if (pagination.totalCount === 0) {
        return { status: "ok", users: [], pagination };
      }

      let dataQuery = client
        .from("profiles")
        .select("id, full_name, role, account_status, created_at")
        .order("created_at", { ascending: false })
        .range(pagination.from, pagination.to);
      if (search) dataQuery = dataQuery.ilike("full_name", `%${search}%`);
      if (roleFilter) dataQuery = dataQuery.eq("role", roleFilter);
      if (statusFilter) dataQuery = dataQuery.eq("account_status", statusFilter);

      const { data, error } = await dataQuery;
      if (error) {
        return {
          status: "error",
          errorMessage: "We could not load user records right now.",
        };
      }

      const rows = (data ?? []) as Array<{
        id: string;
        full_name: string | null;
        role: Enums<"profile_role">;
        account_status: Enums<"account_status">;
        created_at: string;
      }>;
      const pageIds = rows.map((r) => r.id);

      // Batch fetch assignment & pending request counts ONLY for this page.
      const [asgnRes, reqRes] =
        pageIds.length > 0
          ? await Promise.all([
              client
                .from("shopkeeper_assignments")
                .select("user_id, shops!inner(publication_status)")
                .in("user_id", pageIds)
                .eq("assignment_status", "active")
                .neq("shops.publication_status", "archived"),
              client
                .from("shopkeeper_access_requests")
                .select("requester_id")
                .in("requester_id", pageIds)
                .eq("request_status", "pending"),
            ])
          : [{ data: [] }, { data: [] }];

      const asgnCounts = new Map<string, number>();
      for (const a of (asgnRes.data ?? []) as Array<{ user_id: string }>) {
        asgnCounts.set(a.user_id, (asgnCounts.get(a.user_id) ?? 0) + 1);
      }
      const reqCounts = new Map<string, number>();
      for (const r of (reqRes.data ?? []) as Array<{ requester_id: string }>) {
        reqCounts.set(r.requester_id, (reqCounts.get(r.requester_id) ?? 0) + 1);
      }

      return {
        status: "ok",
        users: rows.map((r) => ({
          id: r.id,
          fullName: r.full_name?.trim() || "Unnamed user",
          role: r.role,
          accountStatus: r.account_status,
          createdAt: r.created_at,
          activeAssignmentCount: asgnCounts.get(r.id) ?? 0,
          pendingRequestCount: reqCounts.get(r.id) ?? 0,
        })),
        pagination,
      };
    } catch {
      return {
        status: "error",
        errorMessage: "Unable to connect to load the user directory.",
      };
    }
  }
);

export interface AdminShopDirectoryItem {
  id: string;
  name: string;
  slug: string;
  shopType: Enums<"shop_type">;
  publicationStatus: Enums<"publication_status">;
  verificationStatus: Enums<"verification_status">;
  isFeatured: boolean;
  categoryNames: string[];
  locationLabel: string | null;
  assignedShopkeepers: Array<{ userId: string; name: string; role: Enums<"assignment_role"> }>;
  updatedAt: string;
}

/** Server-side filtered and paginated administrative shop management directory (includes drafts & archived). */
export const getAdminShopsDirectory = cache(
  async (params: {
    q?: string;
    category?: string;
    publication?: string;
    verification?: string;
    page?: string;
    pageSize?: number;
  }): Promise<
    | { status: "unauthorized" }
    | {
        status: "ok";
        shops: AdminShopDirectoryItem[];
        categories: Array<{ id: string; name: string; slug: string }>;
        pagination: PaginationMeta;
      }
    | { status: "error"; errorMessage: string }
  > => {
    const auth = await requireAdminAccessContext();
    if (!auth) return { status: "unauthorized" };

    const pageSize = params.pageSize ?? 20;
    const requestedPage = parsePositivePage(params.page);
    const search = sanitizeSearchQuery(params.q);
    const categoryFilter =
      params.category &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        params.category
      )
        ? params.category
        : null;
    const pubFilter =
      params.publication &&
      ["draft", "published", "archived"].includes(params.publication)
        ? (params.publication as Enums<"publication_status">)
        : null;
    const verFilter =
      params.verification &&
      ["unverified", "pending", "verified", "rejected"].includes(
        params.verification
      )
        ? (params.verification as Enums<"verification_status">)
        : null;

    try {
      const client = await createSupabaseServerClient();

      const catsRes = await client
        .from("shop_categories")
        .select("id, name, slug")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true });
      const categories = (catsRes.data ?? []) as Array<{
        id: string;
        name: string;
        slug: string;
      }>;

      // Resolve matching shop IDs when filtering by category.
      let categoryShopIds: string[] | null = null;
      if (categoryFilter) {
        const { data: catLinks, error: catLinkErr } = await client
          .from("shop_category_assignments")
          .select("shop_id")
          .eq("category_id", categoryFilter);
        if (catLinkErr) {
          return {
            status: "error",
            errorMessage: "We could not filter shops by category right now.",
          };
        }
        categoryShopIds = ((catLinks ?? []) as Array<{ shop_id: string }>).map(
          (r) => r.shop_id
        );
        if (categoryShopIds.length === 0) {
          return {
            status: "ok",
            shops: [],
            categories,
            pagination: computePagination(0, 1, pageSize),
          };
        }
      }

      let countQuery = client
        .from("shops")
        .select("id", { count: "exact", head: true });
      if (search) {
        countQuery = countQuery.or(
          `name.ilike.%${search}%,slug.ilike.%${search}%`
        );
      }
      if (categoryShopIds) countQuery = countQuery.in("id", categoryShopIds);
      if (pubFilter) countQuery = countQuery.eq("publication_status", pubFilter);
      if (verFilter)
        countQuery = countQuery.eq("verification_status", verFilter);

      const { count, error: countError } = await countQuery;
      if (countError) {
        return {
          status: "error",
          errorMessage: "We could not load campus shop listings right now.",
        };
      }

      const pagination = computePagination(count ?? 0, requestedPage, pageSize);
      if (pagination.totalCount === 0) {
        return { status: "ok", shops: [], categories, pagination };
      }

      let dataQuery = client
        .from("shops")
        .select(
          "id, name, slug, shop_type, publication_status, verification_status, is_featured, location_description, nearby_landmark, updated_at, campus_zones(name), shop_category_assignments(is_primary, shop_categories(name, is_active))"
        )
        .order("updated_at", { ascending: false })
        .range(pagination.from, pagination.to);

      if (search) {
        dataQuery = dataQuery.or(
          `name.ilike.%${search}%,slug.ilike.%${search}%`
        );
      }
      if (categoryShopIds) dataQuery = dataQuery.in("id", categoryShopIds);
      if (pubFilter) dataQuery = dataQuery.eq("publication_status", pubFilter);
      if (verFilter) dataQuery = dataQuery.eq("verification_status", verFilter);

      const { data, error } = await dataQuery;
      if (error) {
        return {
          status: "error",
          errorMessage: "We could not load shop details right now.",
        };
      }

      type RawShop = {
        id: string;
        name: string;
        slug: string;
        shop_type: Enums<"shop_type">;
        publication_status: Enums<"publication_status">;
        verification_status: Enums<"verification_status">;
        is_featured: boolean;
        location_description: string | null;
        nearby_landmark: string | null;
        updated_at: string;
        campus_zones: { name: string } | null;
        shop_category_assignments: Array<{
          is_primary: boolean;
          shop_categories: { name: string; is_active: boolean } | null;
        }> | null;
      };
      const rows = (data ?? []) as unknown as RawShop[];
      const shopIds = rows.map((r) => r.id);

      // Batch fetch active shopkeeper assignments ONLY for the current page.
      const keepersByShop = new Map<
        string,
        Array<{ userId: string; name: string; role: Enums<"assignment_role"> }>
      >();
      if (shopIds.length > 0) {
        const { data: asgnData } = await client
          .from("shopkeeper_assignments")
          .select(
            "shop_id, user_id, assignment_role, profiles!shopkeeper_assignments_user_id_fkey(full_name)"
          )
          .in("shop_id", shopIds)
          .eq("assignment_status", "active");
        for (const a of (asgnData ?? []) as unknown as Array<{
          shop_id: string;
          user_id: string;
          assignment_role: Enums<"assignment_role">;
          profiles: { full_name: string | null } | null;
        }>) {
          const list = keepersByShop.get(a.shop_id) ?? [];
          list.push({
            userId: a.user_id,
            name: a.profiles?.full_name?.trim() || "Unnamed user",
            role: a.assignment_role,
          });
          keepersByShop.set(a.shop_id, list);
        }
      }

      return {
        status: "ok",
        categories,
        shops: rows.map((s) => ({
          id: s.id,
          name: s.name,
          slug: s.slug,
          shopType: s.shop_type,
          publicationStatus: s.publication_status,
          verificationStatus: s.verification_status,
          isFeatured: s.is_featured,
          categoryNames: (s.shop_category_assignments ?? [])
            .filter((c) => c.shop_categories?.is_active)
            .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
            .map((c) => c.shop_categories!.name),
          locationLabel:
            [
              s.campus_zones?.name,
              s.location_description?.trim(),
              s.nearby_landmark?.trim()
                ? `Near ${s.nearby_landmark.trim()}`
                : null,
            ]
              .filter(Boolean)
              .join(" · ") || null,
          assignedShopkeepers: keepersByShop.get(s.id) ?? [],
          updatedAt: s.updated_at,
        })),
        pagination,
      };
    } catch {
      return {
        status: "error",
        errorMessage: "Unable to connect to load campus shops.",
      };
    }
  }
);

export interface AdminActivityRecord {
  id: string;
  eventType: string;
  actorId: string;
  actorName: string;
  targetUserId: string;
  targetUserName: string;
  shopId: string | null;
  shopName: string | null;
  requestId: string | null;
  assignmentRole: Enums<"assignment_role"> | null;
  verificationNote: string | null;
  createdAt: string;
}

/** Server-side filtered and paginated read-only administrative event log. */
export const getAdminActivityHistory = cache(
  async (params: {
    eventType?: string;
    page?: string;
    pageSize?: number;
  }): Promise<
    | { status: "unauthorized" }
    | {
        status: "ok";
        events: AdminActivityRecord[];
        pagination: PaginationMeta;
      }
    | { status: "error"; errorMessage: string }
  > => {
    const auth = await requireAdminAccessContext();
    if (!auth) return { status: "unauthorized" };

    const pageSize = params.pageSize ?? 25;
    const requestedPage = parsePositivePage(params.page);
    const eventFilter =
      params.eventType &&
      (ADMIN_EVENT_TYPES as readonly string[]).includes(params.eventType)
        ? (params.eventType as AdminEventType)
        : null;

    try {
      const client = await createSupabaseServerClient();

      let countQuery = client
        .from("shopkeeper_admin_events")
        .select("id", { count: "exact", head: true });
      if (eventFilter) countQuery = countQuery.eq("event_type", eventFilter);

      const { count, error: countError } = await countQuery;
      if (countError) {
        return {
          status: "error",
          errorMessage: "We could not load administrative activity right now.",
        };
      }

      const pagination = computePagination(count ?? 0, requestedPage, pageSize);
      if (pagination.totalCount === 0) {
        return { status: "ok", events: [], pagination };
      }

      let dataQuery = client
        .from("shopkeeper_admin_events")
        .select(
          "id, event_type, actor_id, target_user_id, shop_id, request_id, assignment_role, verification_note, created_at"
        )
        .order("created_at", { ascending: false })
        .range(pagination.from, pagination.to);
      if (eventFilter) dataQuery = dataQuery.eq("event_type", eventFilter);

      const { data, error } = await dataQuery;
      if (error) {
        return {
          status: "error",
          errorMessage: "We could not load activity records right now.",
        };
      }

      const rows = (data ?? []) as Array<{
        id: string;
        event_type: string;
        actor_id: string;
        target_user_id: string;
        shop_id: string | null;
        request_id: string | null;
        assignment_role: Enums<"assignment_role"> | null;
        verification_note: string | null;
        created_at: string;
      }>;

      const userIds = Array.from(
        new Set(rows.flatMap((r) => [r.actor_id, r.target_user_id]))
      );
      const shopIds = Array.from(
        new Set(rows.map((r) => r.shop_id).filter(Boolean) as string[])
      );

      const [profilesRes, shopsRes] = await Promise.all([
        userIds.length > 0
          ? client.from("profiles").select("id, full_name").in("id", userIds)
          : Promise.resolve({ data: [] }),
        shopIds.length > 0
          ? client.from("shops").select("id, name").in("id", shopIds)
          : Promise.resolve({ data: [] }),
      ]);

      const nameMap = new Map<string, string>();
      for (const p of (profilesRes.data ?? []) as Array<{
        id: string;
        full_name: string | null;
      }>) {
        nameMap.set(p.id, p.full_name?.trim() || "Unnamed user");
      }
      const shopMap = new Map<string, string>();
      for (const s of (shopsRes.data ?? []) as Array<{
        id: string;
        name: string;
      }>) {
        shopMap.set(s.id, s.name);
      }

      return {
        status: "ok",
        events: rows.map((r) => ({
          id: r.id,
          eventType: r.event_type,
          actorId: r.actor_id,
          actorName: nameMap.get(r.actor_id) ?? "Administrator",
          targetUserId: r.target_user_id,
          targetUserName: nameMap.get(r.target_user_id) ?? "Unnamed user",
          shopId: r.shop_id,
          shopName: r.shop_id ? (shopMap.get(r.shop_id) ?? null) : null,
          requestId: r.request_id,
          assignmentRole: r.assignment_role,
          verificationNote: r.verification_note,
          createdAt: r.created_at,
        })),
        pagination,
      };
    } catch {
      return {
        status: "error",
        errorMessage: "Unable to connect to load administrative history.",
      };
    }
  }
);

export interface AdminShopLifecycleEventRecord {
  id: string;
  eventType: string;
  actorName: string;
  shopId: string;
  shopName: string;
  previousPublicationStatus: Enums<"publication_status"> | null;
  newPublicationStatus: Enums<"publication_status"> | null;
  previousVerificationStatus: Enums<"verification_status"> | null;
  newVerificationStatus: Enums<"verification_status"> | null;
  note: string | null;
  createdAt: string;
}

/** Server-side filtered and paginated shop lifecycle audit log (`public.shop_admin_events`). */
export const getAdminShopAuditHistory = cache(
  async (params: {
    eventType?: string;
    page?: string;
    pageSize?: number;
  }): Promise<
    | { status: "unauthorized" }
    | {
        status: "ok";
        events: AdminShopLifecycleEventRecord[];
        pagination: PaginationMeta;
      }
    | { status: "error"; errorMessage: string }
  > => {
    const auth = await requireAdminAccessContext();
    if (!auth) return { status: "unauthorized" };

    const pageSize = params.pageSize ?? 25;
    const requestedPage = parsePositivePage(params.page);
    const validTypes = [
      "shop_created",
      "shop_updated",
      "shop_verified",
      "shop_unverified",
      "shop_published",
      "shop_unpublished",
      "shop_archived",
      "shop_restored",
      "catalog_updated",
    ];
    const eventFilter =
      params.eventType && validTypes.includes(params.eventType)
        ? params.eventType
        : null;

    try {
      const client = await createSupabaseServerClient();
      let countQuery = client
        .from("shop_admin_events")
        .select("id", { count: "exact", head: true });
      if (eventFilter) countQuery = countQuery.eq("event_type", eventFilter);

      const { count, error: countError } = await countQuery;
      if (countError) {
        return {
          status: "error",
          errorMessage: "We could not load shop audit history right now.",
        };
      }

      const pagination = computePagination(count ?? 0, requestedPage, pageSize);
      if (pagination.totalCount === 0) {
        return { status: "ok", events: [], pagination };
      }

      let dataQuery = client
        .from("shop_admin_events")
        .select(
          "id, event_type, actor_id, shop_id, previous_publication_status, new_publication_status, previous_verification_status, new_verification_status, note, created_at"
        )
        .order("created_at", { ascending: false })
        .range(pagination.from, pagination.to);
      if (eventFilter) dataQuery = dataQuery.eq("event_type", eventFilter);

      const { data, error } = await dataQuery;
      if (error) {
        return {
          status: "error",
          errorMessage: "We could not load shop audit events right now.",
        };
      }

      const rows = (data ?? []) as unknown as Array<{
        id: string;
        event_type: string;
        actor_id: string;
        shop_id: string;
        previous_publication_status: Enums<"publication_status"> | null;
        new_publication_status: Enums<"publication_status"> | null;
        previous_verification_status: Enums<"verification_status"> | null;
        new_verification_status: Enums<"verification_status"> | null;
        note: string | null;
        created_at: string;
      }>;

      const actorIds = Array.from(new Set(rows.map((r) => r.actor_id)));
      const shopIds = Array.from(new Set(rows.map((r) => r.shop_id)));

      const [profilesRes, shopsRes] = await Promise.all([
        actorIds.length > 0
          ? client.from("profiles").select("id, full_name").in("id", actorIds)
          : Promise.resolve({ data: [] }),
        shopIds.length > 0
          ? client.from("shops").select("id, name").in("id", shopIds)
          : Promise.resolve({ data: [] }),
      ]);

      const actorMap = new Map<string, string>();
      for (const p of (profilesRes.data ?? []) as Array<{
        id: string;
        full_name: string | null;
      }>) {
        actorMap.set(p.id, p.full_name?.trim() || "Administrator");
      }
      const shopMap = new Map<string, string>();
      for (const s of (shopsRes.data ?? []) as Array<{
        id: string;
        name: string;
      }>) {
        shopMap.set(s.id, s.name);
      }

      return {
        status: "ok",
        events: rows.map((r) => ({
          id: r.id,
          eventType: r.event_type,
          actorName: actorMap.get(r.actor_id) ?? "Administrator",
          shopId: r.shop_id,
          shopName: shopMap.get(r.shop_id) ?? "Campus shop",
          previousPublicationStatus: r.previous_publication_status,
          newPublicationStatus: r.new_publication_status,
          previousVerificationStatus: r.previous_verification_status,
          newVerificationStatus: r.new_verification_status,
          note: r.note,
          createdAt: r.created_at,
        })),
        pagination,
      };
    } catch {
      return {
        status: "error",
        errorMessage: "Unable to connect to load shop audit history.",
      };
    }
  }
);
