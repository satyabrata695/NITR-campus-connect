import {
  hasPermission,
  type AuthorizationContext,
  type Permission,
} from "@/features/authorization/permissions";
import {
  approveRequestSchema,
  assignShopkeeperSchema,
  mapAdminRpcError,
  rejectRequestSchema,
  revokeAssignmentSchema,
} from "./approval-validation";

export interface AdminActionResult {
  ok: boolean;
  message?: string;
  error?: string;
  shopId?: string;
  assignmentId?: string;
  createdDraftShop?: boolean;
  remainingActiveAssignments?: number;
}

export interface AdminGuardDeps {
  getUser: () => Promise<{ id: string } | null>;
  isAuthorizationReady: () => boolean;
  getAuthorizationContext: () => Promise<AuthorizationContext | null>;
}

async function verifyAdminPermission(
  deps: AdminGuardDeps,
  permission: Permission
): Promise<{ ok: true; userId: string } | { ok: false; error: string }> {
  const user = await deps.getUser();
  if (!user) return { ok: false, error: "Administrator sign-in is required." };
  if (!deps.isAuthorizationReady()) {
    return {
      ok: false,
      error: "Administrator authorization is not enabled in this environment.",
    };
  }
  const context = await deps.getAuthorizationContext();
  if (
    !context ||
    context.user_id !== user.id ||
    context.role !== "admin" ||
    context.account_status !== "active" ||
    !hasPermission(context, permission)
  ) {
    return {
      ok: false,
      error: "You are not authorized to perform this administrative action.",
    };
  }
  return { ok: true, userId: user.id };
}

function parseBool(value: FormDataEntryValue | null): boolean {
  return value === "true" || value === "on" || value === "1";
}

export async function approveRequestCore(
  formData: FormData,
  deps: AdminGuardDeps & {
    callApproveRpc: (params: {
      target_request: string;
      assign_shop_id: string | null;
      create_draft_name: string | null;
      create_draft_slug: string | null;
      create_draft_type: string | null;
      create_draft_catalog_mode: string;
      assigned_role: string;
      verification_confirmed: boolean;
      verification_note: string | null;
    }) => Promise<{
      data?: {
        approved?: boolean;
        shop_id?: string;
        assignment_id?: string;
        created_draft_shop?: boolean;
      } | null;
      error?: { code?: string; message?: string } | null;
    }>;
    revalidate: (requestId: string) => void;
  }
): Promise<AdminActionResult> {
  const auth = await verifyAdminPermission(deps, "shopkeepers:review-requests");
  if (!auth.ok) return { ok: false, error: auth.error };

  const checked = approveRequestSchema.safeParse({
    requestId: String(formData.get("requestId") ?? ""),
    isNewShopRequest: parseBool(formData.get("isNewShopRequest")),
    resolutionMode: String(formData.get("resolutionMode") ?? "existing"),
    assignShopId: String(formData.get("assignShopId") ?? ""),
    draftName: String(formData.get("draftName") ?? ""),
    draftSlug: String(formData.get("draftSlug") ?? ""),
    draftShopType:
      typeof formData.get("draftShopType") === "string" &&
      String(formData.get("draftShopType")).trim() !== ""
        ? String(formData.get("draftShopType"))
        : undefined,
    draftCatalogMode: String(formData.get("draftCatalogMode") ?? "menu"),
    assignmentRole: String(formData.get("assignmentRole") ?? "manager"),
    verificationConfirmed: parseBool(formData.get("verificationConfirmed")),
    verificationNote: String(formData.get("verificationNote") ?? ""),
  });

  if (!checked.success) {
    return {
      ok: false,
      error:
        checked.error.issues[0]?.message ??
        "Check the approval details and try again.",
    };
  }

  const v = checked.data;
  const creatingDraft = v.isNewShopRequest && v.resolutionMode === "draft";

  try {
    const { data, error } = await deps.callApproveRpc({
      target_request: v.requestId,
      assign_shop_id: creatingDraft ? null : v.assignShopId,
      create_draft_name: creatingDraft ? v.draftName : null,
      create_draft_slug: creatingDraft ? v.draftSlug : null,
      create_draft_type: creatingDraft ? (v.draftShopType ?? null) : null,
      create_draft_catalog_mode: v.draftCatalogMode,
      assigned_role: v.assignmentRole,
      verification_confirmed: true,
      verification_note: v.verificationNote || null,
    });

    if (error || !data?.approved) {
      return {
        ok: false,
        error: mapAdminRpcError(
          error,
          "We could not approve this application right now."
        ),
      };
    }

    deps.revalidate(v.requestId);
    return {
      ok: true,
      shopId: data.shop_id,
      assignmentId: data.assignment_id,
      createdDraftShop: Boolean(data.created_draft_shop),
      message: data.created_draft_shop
        ? "Application approved, minimal draft shop created (hidden from public directory), and shopkeeper assigned."
        : "Application approved and shopkeeper assigned to the selected shop.",
    };
  } catch {
    return {
      ok: false,
      error: "Unable to connect. No changes were committed.",
    };
  }
}

export async function rejectRequestCore(
  formData: FormData,
  deps: AdminGuardDeps & {
    callRejectRpc: (params: {
      target_request: string;
      reason: string;
    }) => Promise<{
      data?: boolean | null;
      error?: { code?: string; message?: string } | null;
    }>;
    revalidate: (requestId: string) => void;
  }
): Promise<AdminActionResult> {
  const auth = await verifyAdminPermission(deps, "shopkeepers:review-requests");
  if (!auth.ok) return { ok: false, error: auth.error };

  const checked = rejectRequestSchema.safeParse({
    requestId: String(formData.get("requestId") ?? ""),
    rejectionReason: String(formData.get("rejectionReason") ?? ""),
  });

  if (!checked.success) {
    return {
      ok: false,
      error:
        checked.error.issues[0]?.message ?? "Provide a valid rejection reason.",
    };
  }

  try {
    const { data, error } = await deps.callRejectRpc({
      target_request: checked.data.requestId,
      reason: checked.data.rejectionReason,
    });
    if (error || data !== true) {
      return {
        ok: false,
        error: mapAdminRpcError(
          error,
          "We could not reject this application right now."
        ),
      };
    }
    deps.revalidate(checked.data.requestId);
    return {
      ok: true,
      message:
        "Application rejected. No shopkeeper role or shop assignment was granted.",
    };
  } catch {
    return {
      ok: false,
      error: "Unable to connect. No changes were committed.",
    };
  }
}

export async function assignShopkeeperCore(
  formData: FormData,
  deps: AdminGuardDeps & {
    callAssignRpc: (params: {
      target_user: string;
      target_shop: string;
      assigned_role: string;
      source_invitation: string | null;
      verification_confirmed: boolean;
      verification_note: string | null;
    }) => Promise<{
      data?: { assigned?: boolean; assignment_id?: string } | null;
      error?: { code?: string; message?: string } | null;
    }>;
    revalidate: (userId: string) => void;
  }
): Promise<AdminActionResult> {
  const auth = await verifyAdminPermission(
    deps,
    "shopkeepers:manage-assignments"
  );
  if (!auth.ok) return { ok: false, error: auth.error };

  const checked = assignShopkeeperSchema.safeParse({
    userId: String(formData.get("userId") ?? ""),
    shopId: String(formData.get("shopId") ?? ""),
    assignmentRole: String(formData.get("assignmentRole") ?? "manager"),
    sourceInvitationId: String(formData.get("sourceInvitationId") ?? ""),
    verificationConfirmed: parseBool(formData.get("verificationConfirmed")),
    verificationNote: String(formData.get("verificationNote") ?? ""),
  });

  if (!checked.success) {
    return {
      ok: false,
      error:
        checked.error.issues[0]?.message ??
        "Check the assignment details and try again.",
    };
  }

  const v = checked.data;
  try {
    const { data, error } = await deps.callAssignRpc({
      target_user: v.userId,
      target_shop: v.shopId,
      assigned_role: v.assignmentRole,
      source_invitation: v.sourceInvitationId || null,
      verification_confirmed: true,
      verification_note: v.verificationNote || null,
    });
    if (error || !data?.assigned) {
      return {
        ok: false,
        error: mapAdminRpcError(
          error,
          "We could not create this shopkeeper assignment right now."
        ),
      };
    }
    deps.revalidate(v.userId);
    return {
      ok: true,
      assignmentId: data.assignment_id,
      message: "Shopkeeper verified and assigned to the selected shop.",
    };
  } catch {
    return {
      ok: false,
      error: "Unable to connect. No changes were committed.",
    };
  }
}

export async function revokeAssignmentCore(
  formData: FormData,
  deps: AdminGuardDeps & {
    callRevokeRpc: (params: {
      target_assignment: string;
      revocation_note: string | null;
    }) => Promise<{
      data?: {
        revoked?: boolean;
        remaining_active_assignments?: number;
      } | null;
      error?: { code?: string; message?: string } | null;
    }>;
    revalidate: (userId?: string) => void;
  }
): Promise<AdminActionResult> {
  const auth = await verifyAdminPermission(
    deps,
    "shopkeepers:manage-assignments"
  );
  if (!auth.ok) return { ok: false, error: auth.error };

  const checked = revokeAssignmentSchema.safeParse({
    assignmentId: String(formData.get("assignmentId") ?? ""),
    revocationNote: String(formData.get("revocationNote") ?? ""),
  });

  if (!checked.success) {
    return {
      ok: false,
      error: checked.error.issues[0]?.message ?? "Invalid assignment.",
    };
  }

  const userIdHint =
    typeof formData.get("userId") === "string"
      ? String(formData.get("userId"))
      : undefined;

  try {
    const { data, error } = await deps.callRevokeRpc({
      target_assignment: checked.data.assignmentId,
      revocation_note: checked.data.revocationNote || null,
    });
    if (error || !data?.revoked) {
      return {
        ok: false,
        error: mapAdminRpcError(
          error,
          "We could not revoke this assignment right now."
        ),
      };
    }
    deps.revalidate(userIdHint);
    const remaining = data.remaining_active_assignments ?? 0;
    return {
      ok: true,
      remainingActiveAssignments: remaining,
      message:
        remaining > 0
          ? `Assignment revoked immediately. ${remaining} other active shop ${remaining === 1 ? "assignment remains" : "assignments remain"}.`
          : "Assignment revoked immediately. This account has no remaining active shop assignments and can no longer access shop management routes.",
    };
  } catch {
    return {
      ok: false,
      error: "Unable to connect. No changes were committed.",
    };
  }
}
