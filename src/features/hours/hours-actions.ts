"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { serverEnv } from "@/lib/env.server";
import {
  deleteExceptionDateCore,
  saveWeeklyHoursCore,
  upsertExceptionRangeCore,
  type DeleteExceptionDatePayload,
  type SaveWeeklyHoursPayload,
} from "./lib/hours-cores";
import type { ExceptionRangeInput } from "./lib/hours-validation";

function revalidateHoursPaths(shopId: string) {
  revalidatePath("/");
  revalidatePath("/shops");
  revalidatePath("/shops/[slug]", "page");
  revalidatePath("/live");
  revalidatePath("/shopkeeper");
  revalidatePath("/shopkeeper/shops");
  revalidatePath(`/shopkeeper/shops/${shopId}`);
  revalidatePath(`/shopkeeper/shops/${shopId}/hours`);
  revalidatePath(`/admin/shops/${shopId}/edit`);
  revalidatePath(`/admin/shops/${shopId}/hours`);
  revalidatePath("/admin/activity");
}

const baseDeps = {
  getUser: getCurrentUser,
  isAuthorizationReady: () => serverEnv.AUTHORIZATION_CONTEXT_READY === "true",
  getAuthorizationContext: getCurrentAuthorizationContext,
  revalidate: revalidateHoursPaths,
};

export async function saveWeeklyHoursAction(payload: SaveWeeklyHoursPayload) {
  return saveWeeklyHoursCore(payload, {
    ...baseDeps,
    callReplaceRpc: async (args) => {
      const client = await createSupabaseServerClient();
      const res = await client.rpc("replace_shop_weekly_hours", args as never);
      return {
        data: (res.data as Record<string, unknown> | null) ?? null,
        error: res.error,
      };
    },
  });
}

export async function upsertExceptionRangeAction(payload: ExceptionRangeInput) {
  return upsertExceptionRangeCore(payload, {
    ...baseDeps,
    callUpsertRpc: async (args) => {
      const client = await createSupabaseServerClient();
      const res = await client.rpc(
        "upsert_shop_hours_exception_range",
        args as never
      );
      return {
        data: (res.data as Record<string, unknown> | null) ?? null,
        error: res.error,
      };
    },
  });
}

export async function deleteExceptionDateAction(
  payload: DeleteExceptionDatePayload
) {
  return deleteExceptionDateCore(payload, {
    ...baseDeps,
    callDeleteRpc: async (args) => {
      const client = await createSupabaseServerClient();
      const res = await client.rpc(
        "delete_shop_hours_exception_date",
        args as never
      );
      return {
        data: (res.data as Record<string, unknown> | null) ?? null,
        error: res.error,
      };
    },
  });
}
