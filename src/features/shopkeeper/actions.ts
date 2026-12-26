"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { serverEnv } from "@/lib/env.server";
import type { Tables } from "@/types/database.generated";
import {
  submitShopkeeperRequestCore,
  type SubmitShopkeeperRequestResult,
} from "./lib/submit-request-core";

export type { SubmitShopkeeperRequestResult };

/**
 * Submits a pending shopkeeper access request for the authenticated active user
 * using the request-scoped Supabase client under Step 10 RLS & column grants.
 * Never grants shopkeeper role or shop assignments.
 */
export async function submitShopkeeperRequest(
  formData: FormData
): Promise<SubmitShopkeeperRequestResult> {
  return submitShopkeeperRequestCore(formData, {
    getUser: getCurrentUser,
    isAuthorizationReady: () =>
      serverEnv.AUTHORIZATION_CONTEXT_READY === "true",
    getAuthorizationContext: getCurrentAuthorizationContext,
    verifyPublicShop: async (shopId) => {
      const client = await createSupabaseServerClient();
      const { data, error } = await client
        .from("shops")
        .select("id, name")
        .eq("id", shopId)
        .eq("publication_status", "published")
        .eq("verification_status", "verified")
        .maybeSingle();

      if (error) return { exists: false, error: true };
      const row = data as Pick<Tables<"shops">, "id" | "name"> | null;
      return row ? { exists: true, name: row.name } : { exists: false };
    },
    insertRequest: async ({ requesterId, shopId, proposedShopName, message }) => {
      const client = await createSupabaseServerClient();
      const { data, error } = await client
        .from("shopkeeper_access_requests")
        .insert({
          requester_id: requesterId,
          shop_id: shopId,
          proposed_shop_name: proposedShopName,
          message,
        } as never)
        .select("id")
        .single();

      if (error) {
        return { error: true, errorCode: error.code };
      }
      const row = data as Pick<Tables<"shopkeeper_access_requests">, "id"> | null;
      return row?.id ? { id: row.id } : { error: true };
    },
    revalidate: () => {
      revalidatePath("/shopkeeper-request");
      revalidatePath("/account");
      revalidatePath("/account/shopkeeper-requests");
    },
  });
}
