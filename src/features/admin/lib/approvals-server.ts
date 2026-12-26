import "server-only";
import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { hasPermission } from "@/features/authorization/permissions";
import { serverEnv } from "@/lib/env.server";
import type { Enums } from "@/types/database.generated";

export interface AdminShopOption {
  id: string;
  name: string;
  slug: string;
  publicationStatus: Enums<"publication_status">;
  verificationStatus: Enums<"verification_status">;
}

export interface AdminRequestListItem {
  id: string;
  requesterId: string;
  requesterName: string;
  requesterRole: Enums<"profile_role">;
  requesterAccountStatus: Enums<"account_status">;
  shopId: string | null;
  shopName: string;
  shopSlug: string | null;
  shopPublicationStatus: Enums<"publication_status"> | null;
  isNewShopRequest: boolean;
  message: string | null;
  requestStatus: Enums<"request_status">;
  reviewedAt: string | null;
  reviewerName: string | null;
  rejectionReason: string | null;
  createdAt: string;
}

export interface AdminRequestCounts {
  all: number;
  pending: number;
  approved: number;
  rejected: number;
  withdrawn: number;
}

export interface AdminAssignmentItem {
  id: string;
  userId: string;
  shopId: string;
  shopName: string;
  shopSlug: string;
  shopPublicationStatus: Enums<"publication_status">;
  shopVerificationStatus: Enums<"verification_status">;
  assignmentRole: Enums<"assignment_role">;
  assignmentStatus: Enums<"assignment_status">;
  assignedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminEventItem {
  id: string;
  eventType: string;
  actorName: string;
  targetUserName: string;
  shopName: string | null;
  assignmentRole: Enums<"assignment_role"> | null;
  verificationNote: string | null;
  createdAt: string;
}

export interface ActivatedInvitationItem {
  id: string;
  recipientEmail: string;
  recipientName: string;
  authUserId: string;
  onboardingNote: string | null;
  activatedAt: string | null;
  accountStatus: Enums<"account_status">;
  currentRole: Enums<"profile_role">;
  activeAssignmentCount: number;
}

export interface AdminShopkeeperSummary {
  userId: string;
  fullName: string;
  role: Enums<"profile_role">;
  accountStatus: Enums<"account_status">;
  activeAssignments: Array<{
    id: string;
    shopId: string;
    shopName: string;
    assignmentRole: Enums<"assignment_role">;
    publicationStatus: Enums<"publication_status">;
  }>;
  revokedCount: number;
}

async function assertAdminContext() {
  const user = await getCurrentUser();
  if (!user || serverEnv.AUTHORIZATION_CONTEXT_READY !== "true") return null;
  const context = await getCurrentAuthorizationContext();
  if (!hasPermission(context, "shopkeepers:review-requests")) return null;
  return { user, context };
}

/** Fetches all non-archived shops (including drafts) for authorized admins. */
export const getAdminAssignableShops = cache(
  async (): Promise<AdminShopOption[]> => {
    const auth = await assertAdminContext();
    if (!auth) return [];
    try {
      const client = await createSupabaseServerClient();
      const { data, error } = await client
        .from("shops")
        .select("id, name, slug, publication_status, verification_status")
        .neq("publication_status", "archived")
        .order("name", { ascending: true })
        .limit(300);

      if (error || !data) return [];
      return (
        data as Array<{
          id: string;
          name: string;
          slug: string;
          publication_status: Enums<"publication_status">;
          verification_status: Enums<"verification_status">;
        }>
      ).map((row) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
        publicationStatus: row.publication_status,
        verificationStatus: row.verification_status,
      }));
    } catch {
      return [];
    }
  }
);

/** Loads the database-backed shopkeeper application review queue under admin RLS. */
export const getAdminShopkeeperRequests = cache(
  async (filters?: {
    status?: string;
    q?: string;
  }): Promise<
    | { status: "ok"; requests: AdminRequestListItem[]; counts: AdminRequestCounts }
    | { status: "error"; errorMessage: string }
  > => {
    const auth = await assertAdminContext();
    if (!auth) {
      return { status: "error", errorMessage: "Administrator authorization required." };
    }

    try {
      const client = await createSupabaseServerClient();
      const { data, error } = await client
        .from("shopkeeper_access_requests")
        .select(
          "id, requester_id, shop_id, proposed_shop_name, message, request_status, reviewed_by, reviewed_at, rejection_reason, created_at, shops(id, name, slug, publication_status)"
        )
        .order("created_at", { ascending: false })
        .limit(200);

      if (error) {
        return {
          status: "error",
          errorMessage: "We could not load shopkeeper applications right now.",
        };
      }

      type RawReq = {
        id: string;
        requester_id: string;
        shop_id: string | null;
        proposed_shop_name: string | null;
        message: string | null;
        request_status: Enums<"request_status">;
        reviewed_by: string | null;
        reviewed_at: string | null;
        rejection_reason: string | null;
        created_at: string;
        shops: {
          id: string;
          name: string;
          slug: string;
          publication_status: Enums<"publication_status">;
        } | null;
      };

      const rows = (data ?? []) as unknown as RawReq[];
      const profileIds = Array.from(
        new Set(
          rows.flatMap((r) =>
            [r.requester_id, r.reviewed_by].filter(Boolean) as string[]
          )
        )
      );

      const profileMap = new Map<
        string,
        {
          full_name: string | null;
          role: Enums<"profile_role">;
          account_status: Enums<"account_status">;
        }
      >();
      if (profileIds.length > 0) {
        const { data: profiles } = await client
          .from("profiles")
          .select("id, full_name, role, account_status")
          .in("id", profileIds);
        for (const p of (profiles ?? []) as Array<{
          id: string;
          full_name: string | null;
          role: Enums<"profile_role">;
          account_status: Enums<"account_status">;
        }>) {
          profileMap.set(p.id, p);
        }
      }

      const counts: AdminRequestCounts = {
        all: rows.length,
        pending: 0,
        approved: 0,
        rejected: 0,
        withdrawn: 0,
      };

      const mapped: AdminRequestListItem[] = rows.map((row) => {
        counts[row.request_status] += 1;
        const requester = profileMap.get(row.requester_id);
        const reviewer = row.reviewed_by
          ? profileMap.get(row.reviewed_by)
          : undefined;
        const isNewShopRequest = row.shop_id === null;
        return {
          id: row.id,
          requesterId: row.requester_id,
          requesterName: requester?.full_name?.trim() || "Unnamed user",
          requesterRole: requester?.role ?? "student",
          requesterAccountStatus: requester?.account_status ?? "active",
          shopId: row.shop_id,
          shopName: isNewShopRequest
            ? (row.proposed_shop_name?.trim() || "Proposed shop")
            : (row.shops?.name ?? "Campus shop"),
          shopSlug: row.shops?.slug ?? null,
          shopPublicationStatus: row.shops?.publication_status ?? null,
          isNewShopRequest,
          message: row.message,
          requestStatus: row.request_status,
          reviewedAt: row.reviewed_at,
          reviewerName: reviewer?.full_name?.trim() || null,
          rejectionReason: row.rejection_reason,
          createdAt: row.created_at,
        };
      });

      const statusFilter = filters?.status?.trim().toLowerCase();
      const queryFilter = filters?.q?.trim().toLowerCase();

      const filtered = mapped.filter((item) => {
        if (
          statusFilter &&
          statusFilter !== "all" &&
          item.requestStatus !== statusFilter
        ) {
          return false;
        }
        if (queryFilter) {
          const hay = [
            item.requesterName,
            item.shopName,
            item.message ?? "",
            item.requestStatus,
          ]
            .join(" ")
            .toLowerCase();
          return hay.includes(queryFilter);
        }
        return true;
      });

      return { status: "ok", requests: filtered, counts };
    } catch {
      return {
        status: "error",
        errorMessage: "Unable to connect to load shopkeeper applications.",
      };
    }
  }
);

/** Loads full evaluation details for a single shopkeeper access request. */
export const getAdminShopkeeperRequestDetail = cache(
  async (requestId: string) => {
    const auth = await assertAdminContext();
    if (!auth) return { status: "unauthorized" as const };
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) {
      return { status: "not_found" as const };
    }

    try {
      const client = await createSupabaseServerClient();
      const { data, error } = await client
        .from("shopkeeper_access_requests")
        .select(
          "id, requester_id, shop_id, proposed_shop_name, message, request_status, reviewed_by, reviewed_at, rejection_reason, created_at, shops(id, name, slug, publication_status, verification_status)"
        )
        .eq("id", requestId)
        .maybeSingle();

      if (error) {
        return {
          status: "error" as const,
          errorMessage: "We could not load this application right now.",
        };
      }
      if (!data) return { status: "not_found" as const };

      type RawDetail = {
        id: string;
        requester_id: string;
        shop_id: string | null;
        proposed_shop_name: string | null;
        message: string | null;
        request_status: Enums<"request_status">;
        reviewed_by: string | null;
        reviewed_at: string | null;
        rejection_reason: string | null;
        created_at: string;
        shops: {
          id: string;
          name: string;
          slug: string;
          publication_status: Enums<"publication_status">;
          verification_status: Enums<"verification_status">;
        } | null;
      };

      const row = data as unknown as RawDetail;

      const [
        profileRes,
        reviewerRes,
        authSummaryRes,
        assignmentsRes,
        priorReqsRes,
        shops,
        eventsRes,
      ] = await Promise.all([
        client
          .from("profiles")
          .select("id, full_name, role, account_status, created_at")
          .eq("id", row.requester_id)
          .maybeSingle(),
        row.reviewed_by
          ? client
              .from("profiles")
              .select("id, full_name")
              .eq("id", row.reviewed_by)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        client.rpc("admin_get_user_auth_summary" as never, {
          target_user: row.requester_id,
        } as never),
        client
          .from("shopkeeper_assignments")
          .select(
            "id, user_id, shop_id, assignment_role, assignment_status, created_at, updated_at, shops(name, slug, publication_status, verification_status)"
          )
          .eq("user_id", row.requester_id)
          .order("created_at", { ascending: false }),
        client
          .from("shopkeeper_access_requests")
          .select(
            "id, shop_id, proposed_shop_name, request_status, created_at, reviewed_at, shops(name)"
          )
          .eq("requester_id", row.requester_id)
          .neq("id", row.id)
          .order("created_at", { ascending: false })
          .limit(10),
        getAdminAssignableShops(),
        client
          .from("shopkeeper_admin_events" as never)
          .select(
            "id, event_type, actor_id, target_user_id, shop_id, assignment_role, verification_note, created_at"
          )
          .eq("request_id", row.id)
          .order("created_at", { ascending: false })
          .limit(20),
      ]);

      const applicantProfile = profileRes.data as {
        id: string;
        full_name: string | null;
        role: Enums<"profile_role">;
        account_status: Enums<"account_status">;
        created_at: string;
      } | null;

      const reviewerProfile = reviewerRes.data as {
        id: string;
        full_name: string | null;
      } | null;

      const authSummary = (authSummaryRes.data ?? null) as {
        email?: string | null;
        email_confirmed_at?: string | null;
      } | null;

      const assignments = (
        (assignmentsRes.data ?? []) as unknown as Array<{
          id: string;
          user_id: string;
          shop_id: string;
          assignment_role: Enums<"assignment_role">;
          assignment_status: Enums<"assignment_status">;
          created_at: string;
          updated_at: string;
          shops: {
            name: string;
            slug: string;
            publication_status: Enums<"publication_status">;
            verification_status: Enums<"verification_status">;
          } | null;
        }>
      ).map((a) => ({
        id: a.id,
        userId: a.user_id,
        shopId: a.shop_id,
        shopName: a.shops?.name ?? "Campus shop",
        shopSlug: a.shops?.slug ?? "",
        shopPublicationStatus: a.shops?.publication_status ?? "draft",
        shopVerificationStatus: a.shops?.verification_status ?? "unverified",
        assignmentRole: a.assignment_role,
        assignmentStatus: a.assignment_status,
        assignedByName: null,
        createdAt: a.created_at,
        updatedAt: a.updated_at,
      }));

      const priorRequests = (
        (priorReqsRes.data ?? []) as unknown as Array<{
          id: string;
          shop_id: string | null;
          proposed_shop_name: string | null;
          request_status: Enums<"request_status">;
          created_at: string;
          reviewed_at: string | null;
          shops: { name: string } | null;
        }>
      ).map((p) => ({
        id: p.id,
        shopName: p.shop_id
          ? (p.shops?.name ?? "Campus shop")
          : (p.proposed_shop_name?.trim() || "Proposed shop"),
        requestStatus: p.request_status,
        createdAt: p.created_at,
        reviewedAt: p.reviewed_at,
      }));

      const events = (
        (eventsRes.data ?? []) as unknown as Array<{
          id: string;
          event_type: string;
          assignment_role: Enums<"assignment_role"> | null;
          verification_note: string | null;
          created_at: string;
        }>
      ).map((e) => ({
        id: e.id,
        eventType: e.event_type,
        assignmentRole: e.assignment_role,
        verificationNote: e.verification_note,
        createdAt: e.created_at,
      }));

      return {
        status: "ok" as const,
        currentAdminId: auth.user.id,
        request: {
          id: row.id,
          requesterId: row.requester_id,
          requesterName: applicantProfile?.full_name?.trim() || "Unnamed user",
          requesterRole: applicantProfile?.role ?? "student",
          requesterAccountStatus: applicantProfile?.account_status ?? "active",
          requesterEmail: authSummary?.email ?? null,
          requesterEmailConfirmed: Boolean(authSummary?.email_confirmed_at),
          shopId: row.shop_id,
          shopName:
            row.shop_id === null
              ? (row.proposed_shop_name?.trim() || "Proposed shop")
              : (row.shops?.name ?? "Campus shop"),
          shopSlug: row.shops?.slug ?? null,
          shopPublicationStatus: row.shops?.publication_status ?? null,
          isNewShopRequest: row.shop_id === null,
          message: row.message,
          requestStatus: row.request_status,
          reviewedAt: row.reviewed_at,
          reviewerName: reviewerProfile?.full_name?.trim() || null,
          rejectionReason: row.rejection_reason,
          createdAt: row.created_at,
        },
        assignments,
        priorRequests,
        assignableShops: shops,
        events,
      };
    } catch {
      return {
        status: "error" as const,
        errorMessage: "Unable to connect to load application details.",
      };
    }
  }
);

/** Loads shopkeepers, activated invitations, and assignable shops for /admin/shopkeepers. */
export const getAdminShopkeepersOverview = cache(async () => {
  const auth = await assertAdminContext();
  if (!auth) {
    return {
      status: "error" as const,
      errorMessage: "Administrator authorization required.",
    };
  }

  try {
    const client = await createSupabaseServerClient();
    const [assignmentsRes, profilesRes, invitationsRes, shops] =
      await Promise.all([
        client
          .from("shopkeeper_assignments")
          .select(
            "id, user_id, shop_id, assignment_role, assignment_status, shops(name, publication_status)"
          )
          .order("created_at", { ascending: false })
          .limit(300),
        client
          .from("profiles")
          .select("id, full_name, role, account_status")
          .eq("role", "shopkeeper")
          .order("full_name", { ascending: true })
          .limit(200),
        client
          .from("shopkeeper_invitations" as never)
          .select(
            "id, recipient_email, recipient_name, auth_user_id, status, onboarding_note, activated_at"
          )
          .eq("status", "activated")
          .order("activated_at", { ascending: false })
          .limit(100),
        getAdminAssignableShops(),
      ]);

    if (assignmentsRes.error || profilesRes.error) {
      return {
        status: "error" as const,
        errorMessage: "We could not load shopkeeper assignment records right now.",
      };
    }

    type RawAsgn = {
      id: string;
      user_id: string;
      shop_id: string;
      assignment_role: Enums<"assignment_role">;
      assignment_status: Enums<"assignment_status">;
      shops: {
        name: string;
        publication_status: Enums<"publication_status">;
      } | null;
    };
    const rawAssignments = (assignmentsRes.data ?? []) as unknown as RawAsgn[];

    const rawInvitations = (
      (invitationsRes.data ?? []) as unknown as Array<{
        id: string;
        recipient_email: string;
        recipient_name: string;
        auth_user_id: string | null;
        onboarding_note: string | null;
        activated_at: string | null;
      }>
    ).filter((i): i is typeof i & { auth_user_id: string } =>
      Boolean(i.auth_user_id)
    );

    const extraUserIds = Array.from(
      new Set([
        ...rawAssignments.map((a) => a.user_id),
        ...rawInvitations.map((i) => i.auth_user_id),
      ])
    );

    const profileMap = new Map<
      string,
      {
        id: string;
        full_name: string | null;
        role: Enums<"profile_role">;
        account_status: Enums<"account_status">;
      }
    >();

    for (const p of (profilesRes.data ?? []) as Array<{
      id: string;
      full_name: string | null;
      role: Enums<"profile_role">;
      account_status: Enums<"account_status">;
    }>) {
      profileMap.set(p.id, p);
    }

    const missingIds = extraUserIds.filter((id) => !profileMap.has(id));
    if (missingIds.length > 0) {
      const { data: extraProfiles } = await client
        .from("profiles")
        .select("id, full_name, role, account_status")
        .in("id", missingIds);
      for (const p of (extraProfiles ?? []) as Array<{
        id: string;
        full_name: string | null;
        role: Enums<"profile_role">;
        account_status: Enums<"account_status">;
      }>) {
        profileMap.set(p.id, p);
      }
    }

    const shopkeeperMap = new Map<string, AdminShopkeeperSummary>();
    for (const p of profileMap.values()) {
      if (
        p.role === "shopkeeper" ||
        rawAssignments.some((a) => a.user_id === p.id)
      ) {
        shopkeeperMap.set(p.id, {
          userId: p.id,
          fullName: p.full_name?.trim() || "Unnamed user",
          role: p.role,
          accountStatus: p.account_status,
          activeAssignments: [],
          revokedCount: 0,
        });
      }
    }

    for (const a of rawAssignments) {
      const entry = shopkeeperMap.get(a.user_id);
      if (!entry) continue;
      if (a.assignment_status === "active") {
        entry.activeAssignments.push({
          id: a.id,
          shopId: a.shop_id,
          shopName: a.shops?.name ?? "Campus shop",
          assignmentRole: a.assignment_role,
          publicationStatus: a.shops?.publication_status ?? "draft",
        });
      } else if (a.assignment_status === "revoked") {
        entry.revokedCount += 1;
      }
    }

    const activatedInvitations: ActivatedInvitationItem[] = rawInvitations.map(
      (inv) => {
        const prof = profileMap.get(inv.auth_user_id);
        const activeCount = rawAssignments.filter(
          (a) =>
            a.user_id === inv.auth_user_id &&
            a.assignment_status === "active" &&
            a.shops?.publication_status !== "archived"
        ).length;
        return {
          id: inv.id,
          recipientEmail: inv.recipient_email,
          recipientName: inv.recipient_name,
          authUserId: inv.auth_user_id,
          onboardingNote: inv.onboarding_note,
          activatedAt: inv.activated_at,
          accountStatus: prof?.account_status ?? "active",
          currentRole: prof?.role ?? "student",
          activeAssignmentCount: activeCount,
        };
      }
    );

    return {
      status: "ok" as const,
      shopkeepers: Array.from(shopkeeperMap.values()),
      activatedInvitations,
      assignableShops: shops,
    };
  } catch {
    return {
      status: "error" as const,
      errorMessage: "Unable to connect to load shopkeeper management data.",
    };
  }
});

/** Loads assignment details, history, and assignable shops for a single user. */
export const getAdminUserAssignments = cache(async (userId: string) => {
  const auth = await assertAdminContext();
  if (!auth) return { status: "unauthorized" as const };
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return { status: "not_found" as const };

  try {
    const client = await createSupabaseServerClient();
    const [profileRes, authSummaryRes, assignmentsRes, invitationsRes, eventsRes, shops] =
      await Promise.all([
        client
          .from("profiles")
          .select("id, full_name, role, account_status, created_at")
          .eq("id", userId)
          .maybeSingle(),
        client.rpc("admin_get_user_auth_summary" as never, {
          target_user: userId,
        } as never),
        client
          .from("shopkeeper_assignments")
          .select(
            "id, user_id, shop_id, assignment_role, assignment_status, assigned_by, created_at, updated_at, shops(name, slug, publication_status, verification_status)"
          )
          .eq("user_id", userId)
          .order("created_at", { ascending: false }),
        client
          .from("shopkeeper_invitations" as never)
          .select(
            "id, recipient_email, recipient_name, status, onboarding_note, activated_at"
          )
          .eq("auth_user_id", userId)
          .eq("status", "activated")
          .order("activated_at", { ascending: false })
          .limit(5),
        client
          .from("shopkeeper_admin_events" as never)
          .select(
            "id, event_type, actor_id, shop_id, assignment_role, verification_note, created_at"
          )
          .eq("target_user_id", userId)
          .order("created_at", { ascending: false })
          .limit(25),
        getAdminAssignableShops(),
      ]);

    if (profileRes.error) {
      return {
        status: "error" as const,
        errorMessage: "We could not load this user account right now.",
      };
    }
    if (!profileRes.data) return { status: "not_found" as const };

    const profile = profileRes.data as {
      id: string;
      full_name: string | null;
      role: Enums<"profile_role">;
      account_status: Enums<"account_status">;
      created_at: string;
    };

    const authSummary = (authSummaryRes.data ?? null) as {
      email?: string | null;
      email_confirmed_at?: string | null;
    } | null;

    const rawAssignments = (assignmentsRes.data ?? []) as unknown as Array<{
      id: string;
      user_id: string;
      shop_id: string;
      assignment_role: Enums<"assignment_role">;
      assignment_status: Enums<"assignment_status">;
      assigned_by: string | null;
      created_at: string;
      updated_at: string;
      shops: {
        name: string;
        slug: string;
        publication_status: Enums<"publication_status">;
        verification_status: Enums<"verification_status">;
      } | null;
    }>;

    const rawEvents = (eventsRes.data ?? []) as unknown as Array<{
      id: string;
      event_type: string;
      actor_id: string;
      shop_id: string | null;
      assignment_role: Enums<"assignment_role"> | null;
      verification_note: string | null;
      created_at: string;
    }>;

    const actorIds = Array.from(
      new Set([
        ...rawAssignments.map((a) => a.assigned_by).filter(Boolean),
        ...rawEvents.map((e) => e.actor_id),
      ])
    ) as string[];

    const actorNameMap = new Map<string, string>();
    if (actorIds.length > 0) {
      const { data: actors } = await client
        .from("profiles")
        .select("id, full_name")
        .in("id", actorIds);
      for (const a of (actors ?? []) as Array<{
        id: string;
        full_name: string | null;
      }>) {
        actorNameMap.set(a.id, a.full_name?.trim() || "Administrator");
      }
    }

    const shopNameMap = new Map<string, string>(
      shops.map((s) => [s.id, s.name])
    );

    const assignments: AdminAssignmentItem[] = rawAssignments.map((a) => ({
      id: a.id,
      userId: a.user_id,
      shopId: a.shop_id,
      shopName: a.shops?.name ?? "Campus shop",
      shopSlug: a.shops?.slug ?? "",
      shopPublicationStatus: a.shops?.publication_status ?? "draft",
      shopVerificationStatus: a.shops?.verification_status ?? "unverified",
      assignmentRole: a.assignment_role,
      assignmentStatus: a.assignment_status,
      assignedByName: a.assigned_by
        ? (actorNameMap.get(a.assigned_by) ?? "Administrator")
        : null,
      createdAt: a.created_at,
      updatedAt: a.updated_at,
    }));

    const events: AdminEventItem[] = rawEvents.map((e) => ({
      id: e.id,
      eventType: e.event_type,
      actorName: actorNameMap.get(e.actor_id) ?? "Administrator",
      targetUserName: profile.full_name?.trim() || "Unnamed user",
      shopName: e.shop_id ? (shopNameMap.get(e.shop_id) ?? null) : null,
      assignmentRole: e.assignment_role,
      verificationNote: e.verification_note,
      createdAt: e.created_at,
    }));

    const activatedInvitation =
      ((invitationsRes.data ?? []) as unknown as Array<{
        id: string;
        recipient_email: string;
        onboarding_note: string | null;
        activated_at: string | null;
      }>)[0] ?? null;

    return {
      status: "ok" as const,
      currentAdminId: auth.user.id,
      user: {
        id: profile.id,
        fullName: profile.full_name?.trim() || "Unnamed user",
        role: profile.role,
        accountStatus: profile.account_status,
        email: authSummary?.email ?? null,
        emailConfirmed: Boolean(authSummary?.email_confirmed_at),
        createdAt: profile.created_at,
      },
      assignments,
      activatedInvitation,
      assignableShops: shops,
      events,
    };
  } catch {
    return {
      status: "error" as const,
      errorMessage: "Unable to connect to load assignment data.",
    };
  }
});
