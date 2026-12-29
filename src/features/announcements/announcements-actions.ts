"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { serverEnv } from "@/lib/env.server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  saveShopAnnouncementCore,
  transitionShopAnnouncementCore,
  type AnnouncementMutationResult,
} from "./lib/announcements-cores";
import type {
  SaveAnnouncementInput,
  TransitionAnnouncementInput,
} from "./lib/announcements-validation";

function revalidateAnnouncementPaths(shopId: string, shopSlug: string | null) {
  revalidatePath("/");
  revalidatePath("/announcements");
  revalidatePath("/shops");
  if (shopSlug) {
    revalidatePath(`/shops/${shopSlug}`);
  }
  revalidatePath("/shopkeeper");
  revalidatePath("/shopkeeper/shops");
  revalidatePath(`/shopkeeper/shops/${shopId}`);
  revalidatePath(`/shopkeeper/shops/${shopId}/announcements`);
  revalidatePath(`/admin/shops/${shopId}/edit`);
  revalidatePath(`/admin/shops/${shopId}/announcements`);
  revalidatePath("/admin/activity");
}

async function buildAnnouncementDeps() {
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
    revalidate: revalidateAnnouncementPaths,
  };
}

export async function saveShopAnnouncementAction(
  input: SaveAnnouncementInput
): Promise<AnnouncementMutationResult> {
  const deps = await buildAnnouncementDeps();
  return saveShopAnnouncementCore(input, deps);
}

export async function transitionShopAnnouncementAction(
  input: TransitionAnnouncementInput
): Promise<AnnouncementMutationResult> {
  const deps = await buildAnnouncementDeps();
  return transitionShopAnnouncementCore(input, deps);
}
