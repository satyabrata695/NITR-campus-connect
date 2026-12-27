"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { serverEnv } from "@/lib/env.server";
import {
  bulkUpdatePricesCore,
  updateItemPriceCore,
  type BulkPriceUpdatePayload,
} from "./lib/pricing-cores";
import {
  getItemPriceHistoryForManagement,
  type PriceHistoryEntry,
} from "./lib/pricing-server";

function revalidatePricingPaths(shopId: string) {
  revalidatePath("/");
  revalidatePath("/shops");
  revalidatePath("/shops/[slug]", "page");
  revalidatePath("/shopkeeper");
  revalidatePath("/shopkeeper/shops");
  revalidatePath(`/shopkeeper/shops/${shopId}`);
  revalidatePath(`/shopkeeper/shops/${shopId}/menu`);
  revalidatePath(`/shopkeeper/shops/${shopId}/pricing`);
  revalidatePath(`/admin/shops/${shopId}/edit`);
  revalidatePath(`/admin/shops/${shopId}/menu`);
  revalidatePath(`/admin/shops/${shopId}/pricing`);
  revalidatePath("/admin/activity");
}

const baseDeps = {
  getUser: getCurrentUser,
  isAuthorizationReady: () => serverEnv.AUTHORIZATION_CONTEXT_READY === "true",
  getAuthorizationContext: getCurrentAuthorizationContext,
  revalidate: revalidatePricingPaths,
};

export async function updateItemPriceAction(formData: FormData) {
  return updateItemPriceCore(formData, {
    ...baseDeps,
    callUpdateRpc: async (args) => {
      const client = await createSupabaseServerClient();
      const res = await client.rpc("update_catalog_item_price", args as never);
      return {
        data: (res.data as Record<string, unknown> | null) ?? null,
        error: res.error,
      };
    },
  });
}

export async function bulkUpdatePricesAction(payload: BulkPriceUpdatePayload) {
  return bulkUpdatePricesCore(payload, {
    ...baseDeps,
    callBulkRpc: async (args) => {
      const client = await createSupabaseServerClient();
      const res = await client.rpc("bulk_update_catalog_prices", args as never);
      return {
        data: (res.data as Record<string, unknown> | null) ?? null,
        error: res.error,
      };
    },
  });
}

export async function fetchItemPriceHistoryAction(
  shopId: string,
  itemId: string
): Promise<
  | { ok: true; entries: PriceHistoryEntry[] }
  | { ok: false; error: string }
> {
  return getItemPriceHistoryForManagement(shopId, itemId);
}
