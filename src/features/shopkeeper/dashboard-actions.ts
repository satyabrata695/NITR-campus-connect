"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { serverEnv } from "@/lib/env.server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  setShopCoverCore,
  type SetShopCoverResult,
} from "./lib/dashboard-helpers";

export type { SetShopCoverResult };

/**
 * Selects an existing shop media row as the shop's cover photograph using the
 * Step 11 `set_shop_cover_image` RPC under the caller's session.
 */
export async function setShopCoverImage(
  formData: FormData
): Promise<SetShopCoverResult> {
  return setShopCoverCore(formData, {
    getUser: getCurrentUser,
    isAuthorizationReady: () =>
      serverEnv.AUTHORIZATION_CONTEXT_READY === "true",
    getAuthorizationContext: getCurrentAuthorizationContext,
    callSetCoverRpc: async (shopId, mediaId) => {
      const client = await createSupabaseServerClient();
      const { data, error } = await client.rpc(
        "set_shop_cover_image" as never,
        {
          target_shop: shopId,
          target_media: mediaId,
        } as never
      );
      return { data: data as boolean | null, error };
    },
    revalidate: (shopId) => {
      revalidatePath("/shopkeeper");
      revalidatePath("/shopkeeper/shops");
      revalidatePath(`/shopkeeper/shops/${shopId}`);
      revalidatePath(`/shopkeeper/shops/${shopId}/media`);
    },
  });
}
