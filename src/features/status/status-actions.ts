"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { serverEnv } from "@/lib/env.server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  clearShopLiveStatusCore,
  setShopLiveStatusCore,
  type LiveStatusMutationResult,
} from "./lib/status-cores";
import type {
  ClearLiveStatusInput,
  SetLiveStatusInput,
} from "./lib/status-validation";

function revalidateStatusPaths(shopId: string, shopSlug: string | null) {
  revalidatePath("/");
  revalidatePath("/shops");
  revalidatePath("/live");
  if (shopSlug) {
    revalidatePath(`/shops/${shopSlug}`);
  }
  revalidatePath("/shopkeeper");
  revalidatePath("/shopkeeper/shops");
  revalidatePath(`/shopkeeper/shops/${shopId}`);
  revalidatePath(`/shopkeeper/shops/${shopId}/status`);
  revalidatePath(`/admin/shops/${shopId}/edit`);
  revalidatePath(`/admin/shops/${shopId}/status`);
  revalidatePath("/admin/activity");
}

async function buildLiveStatusDeps() {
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
    revalidate: revalidateStatusPaths,
  };
}

export async function setShopLiveStatusAction(
  input: SetLiveStatusInput
): Promise<LiveStatusMutationResult> {
  const deps = await buildLiveStatusDeps();
  return setShopLiveStatusCore(input, deps);
}

export async function clearShopLiveStatusAction(
  input: ClearLiveStatusInput
): Promise<LiveStatusMutationResult> {
  const deps = await buildLiveStatusDeps();
  return clearShopLiveStatusCore(input, deps);
}
