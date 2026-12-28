"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { serverEnv } from "@/lib/env.server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  bulkUpdateItemsAvailabilityCore,
  updateItemAvailabilityCore,
  type AvailabilityMutationResult,
} from "./lib/availability-cores";
import type {
  BulkUpdateAvailabilityInput,
  UpdateItemAvailabilityInput,
} from "./lib/availability-validation";

function revalidateAvailabilityPaths(shopId: string, shopSlug: string | null) {
  revalidatePath("/");
  revalidatePath("/shops");
  if (shopSlug) {
    revalidatePath(`/shops/${shopSlug}`);
  }
  revalidatePath("/shopkeeper");
  revalidatePath("/shopkeeper/shops");
  revalidatePath(`/shopkeeper/shops/${shopId}`);
  revalidatePath(`/shopkeeper/shops/${shopId}/menu`);
  revalidatePath(`/shopkeeper/shops/${shopId}/availability`);
  revalidatePath(`/admin/shops/${shopId}/edit`);
  revalidatePath(`/admin/shops/${shopId}/menu`);
  revalidatePath(`/admin/shops/${shopId}/availability`);
  revalidatePath("/admin/activity");
}

async function buildAvailabilityDeps() {
  const user = await getCurrentUser();
  const context = await getCurrentAuthorizationContext();
  const supabase = await createSupabaseServerClient();

  return {
    isAuthReady: serverEnv.AUTHORIZATION_CONTEXT_READY === "true",
    userId: user?.id ?? null,
    context,
    client: {
      rpc: (fn: string, args: Record<string, unknown>) =>
        supabase.rpc(fn as never, args as never),
      getShopSlug: async (shopId: string) => {
        const res = await supabase
          .from("shops")
          .select("slug")
          .eq("id", shopId)
          .maybeSingle();
        return (res.data as { slug: string } | null)?.slug ?? null;
      },
    },
    revalidate: revalidateAvailabilityPaths,
  };
}

export async function updateItemAvailabilityAction(
  input: UpdateItemAvailabilityInput
): Promise<AvailabilityMutationResult> {
  const deps = await buildAvailabilityDeps();
  return updateItemAvailabilityCore(input, deps);
}

export async function bulkUpdateItemsAvailabilityAction(
  input: BulkUpdateAvailabilityInput
): Promise<AvailabilityMutationResult> {
  const deps = await buildAvailabilityDeps();
  return bulkUpdateItemsAvailabilityCore(input, deps);
}
