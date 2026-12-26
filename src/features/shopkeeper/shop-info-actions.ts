"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { shopkeeperUpdateShopInfoCore } from "@/features/admin/lib/shop-management-cores";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { serverEnv } from "@/lib/env.server";

export async function updateShopkeeperShopInfoAction(formData: FormData) {
  return shopkeeperUpdateShopInfoCore(formData, {
    getUser: getCurrentUser,
    isAuthorizationReady: () =>
      serverEnv.AUTHORIZATION_CONTEXT_READY === "true",
    getAuthorizationContext: getCurrentAuthorizationContext,
    persistShopInfo: async ({ shopId, fields, categoryIds }) => {
      const client = await createSupabaseServerClient();

      // Update ONLY PostgreSQL-granted shopkeeper-permitted columns under RLS.
      const { error: shopErr } = await client
        .from("shops")
        .update(fields as never)
        .eq("id", shopId);
      if (shopErr) return { error: shopErr };

      // Sync categories for this assigned shop under shop_category_assignments RLS.
      const { error: delErr } = await client
        .from("shop_category_assignments")
        .delete()
        .eq("shop_id", shopId);
      if (delErr) return { error: delErr };

      if (categoryIds.length > 0) {
        const rows = categoryIds.map((categoryId, idx) => ({
          shop_id: shopId,
          category_id: categoryId,
          is_primary: idx === 0,
        }));
        const { error: insErr } = await client
          .from("shop_category_assignments")
          .insert(rows as never);
        if (insErr) return { error: insErr };
      }

      return { error: null };
    },
    revalidate: (shopId) => {
      revalidatePath("/");
      revalidatePath("/shops");
      revalidatePath("/categories");
      revalidatePath("/shopkeeper");
      revalidatePath("/shopkeeper/shops");
      revalidatePath(`/shopkeeper/shops/${shopId}`);
      revalidatePath(`/shopkeeper/shops/${shopId}/info`);
      revalidatePath(`/admin/shops`);
      revalidatePath(`/admin/shops/${shopId}/edit`);
    },
  });
}
