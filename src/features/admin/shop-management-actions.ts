"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { serverEnv } from "@/lib/env.server";
import {
  createAdminShopCore,
  transitionShopLifecycleCore,
  updateAdminShopCore,
} from "./lib/shop-management-cores";

function revalidatePublicAndAdmin(shopId?: string, slug?: string) {
  revalidatePath("/");
  revalidatePath("/shops");
  revalidatePath("/categories");
  revalidatePath("/admin");
  revalidatePath("/admin/shops");
  revalidatePath("/admin/activity");
  revalidatePath("/shopkeeper");
  revalidatePath("/shopkeeper/shops");
  if (shopId) {
    revalidatePath(`/admin/shops/${shopId}/edit`);
    revalidatePath(`/shopkeeper/shops/${shopId}`);
    revalidatePath(`/shopkeeper/shops/${shopId}/info`);
    revalidatePath(`/shopkeeper/shops/${shopId}/media`);
  }
  if (slug) {
    revalidatePath(`/shops/${slug}`);
  }
}

export async function createAdminShopAction(formData: FormData) {
  return createAdminShopCore(formData, {
    getUser: getCurrentUser,
    isAuthorizationReady: () =>
      serverEnv.AUTHORIZATION_CONTEXT_READY === "true",
    getAuthorizationContext: getCurrentAuthorizationContext,
    callCreateRpc: async (args) => {
      const client = await createSupabaseServerClient();
      const res = await client.rpc("admin_create_shop", args as never);
      return {
        data: (res.data ?? null) as {
          shop_id?: string;
          slug?: string;
          publication_status?: string;
          verification_status?: string;
        } | null,
        error: res.error,
      };
    },
    revalidate: (slug) => revalidatePublicAndAdmin(undefined, slug),
  });
}

export async function updateAdminShopAction(formData: FormData) {
  return updateAdminShopCore(formData, {
    getUser: getCurrentUser,
    isAuthorizationReady: () =>
      serverEnv.AUTHORIZATION_CONTEXT_READY === "true",
    getAuthorizationContext: getCurrentAuthorizationContext,
    callUpdateRpc: async (args) => {
      const client = await createSupabaseServerClient();
      const res = await client.rpc("admin_update_shop", args as never);
      return {
        data: (res.data ?? null) as { shop_id?: string; slug?: string } | null,
        error: res.error,
      };
    },
    revalidate: (shopId, slug) => revalidatePublicAndAdmin(shopId, slug),
  });
}

export async function transitionShopLifecycleAction(formData: FormData) {
  return transitionShopLifecycleCore(formData, {
    getUser: getCurrentUser,
    isAuthorizationReady: () =>
      serverEnv.AUTHORIZATION_CONTEXT_READY === "true",
    getAuthorizationContext: getCurrentAuthorizationContext,
    callLifecycleRpc: async (args) => {
      const client = await createSupabaseServerClient();
      const res = await client.rpc(
        "admin_transition_shop_lifecycle",
        args as never
      );
      return {
        data: (res.data ?? null) as {
          shop_id?: string;
          publication_status?: string;
          verification_status?: string;
        } | null,
        error: res.error,
      };
    },
    revalidate: (shopId) => revalidatePublicAndAdmin(shopId),
  });
}
