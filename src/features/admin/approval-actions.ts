"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { serverEnv } from "@/lib/env.server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  approveRequestCore,
  assignShopkeeperCore,
  rejectRequestCore,
  revokeAssignmentCore,
  type AdminActionResult,
} from "./lib/approvals-core";

export type { AdminActionResult };

const baseGuard = {
  getUser: getCurrentUser,
  isAuthorizationReady: () => serverEnv.AUTHORIZATION_CONTEXT_READY === "true",
  getAuthorizationContext: getCurrentAuthorizationContext,
};

function revalidateAllAdminAndAccountPaths(extraPath?: string) {
  revalidatePath("/admin");
  revalidatePath("/admin/shopkeeper-requests");
  revalidatePath("/admin/shopkeepers");
  revalidatePath("/account");
  revalidatePath("/account/shopkeeper-requests");
  revalidatePath("/shopkeeper");
  if (extraPath) revalidatePath(extraPath);
}

export async function approveShopkeeperRequest(
  formData: FormData
): Promise<AdminActionResult> {
  return approveRequestCore(formData, {
    ...baseGuard,
    callApproveRpc: async (params) => {
      const client = await createSupabaseServerClient();
      const { data, error } = await client.rpc(
        "admin_approve_shopkeeper_request" as never,
        params as never
      );
      return {
        data: data as {
          approved?: boolean;
          shop_id?: string;
          assignment_id?: string;
          created_draft_shop?: boolean;
        } | null,
        error,
      };
    },
    revalidate: (requestId) =>
      revalidateAllAdminAndAccountPaths(`/admin/shopkeeper-requests/${requestId}`),
  });
}

export async function rejectShopkeeperRequest(
  formData: FormData
): Promise<AdminActionResult> {
  return rejectRequestCore(formData, {
    ...baseGuard,
    callRejectRpc: async (params) => {
      const client = await createSupabaseServerClient();
      const { data, error } = await client.rpc(
        "admin_reject_shopkeeper_request" as never,
        params as never
      );
      return { data: data as boolean | null, error };
    },
    revalidate: (requestId) =>
      revalidateAllAdminAndAccountPaths(`/admin/shopkeeper-requests/${requestId}`),
  });
}

export async function assignShopkeeperToShop(
  formData: FormData
): Promise<AdminActionResult> {
  return assignShopkeeperCore(formData, {
    ...baseGuard,
    callAssignRpc: async (params) => {
      const client = await createSupabaseServerClient();
      const { data, error } = await client.rpc(
        "admin_assign_shopkeeper" as never,
        params as never
      );
      return {
        data: data as { assigned?: boolean; assignment_id?: string } | null,
        error,
      };
    },
    revalidate: (userId) =>
      revalidateAllAdminAndAccountPaths(`/admin/shopkeepers/${userId}/assignments`),
  });
}

export async function revokeShopkeeperAssignment(
  formData: FormData
): Promise<AdminActionResult> {
  return revokeAssignmentCore(formData, {
    ...baseGuard,
    callRevokeRpc: async (params) => {
      const client = await createSupabaseServerClient();
      const { data, error } = await client.rpc(
        "admin_revoke_shopkeeper_assignment" as never,
        params as never
      );
      return {
        data: data as {
          revoked?: boolean;
          remaining_active_assignments?: number;
        } | null,
        error,
      };
    },
    revalidate: (userId) =>
      revalidateAllAdminAndAccountPaths(
        userId ? `/admin/shopkeepers/${userId}/assignments` : undefined
      ),
  });
}
