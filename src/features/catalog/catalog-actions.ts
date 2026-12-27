"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { serverEnv } from "@/lib/env.server";
import {
  createCatalogCategoryCore,
  createCatalogItemCore,
  setCatalogItemArchiveCore,
  toggleCatalogCategoryArchiveCore,
  updateCatalogCategoryCore,
  updateCatalogItemCore,
} from "./lib/catalog-cores";

function revalidateCataloguePaths(shopId: string) {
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
  revalidate: revalidateCataloguePaths,
};

export async function createCatalogCategoryAction(formData: FormData) {
  return createCatalogCategoryCore(formData, {
    ...baseDeps,
    insertCategory: async (row) => {
      const client = await createSupabaseServerClient();
      const res = await client
        .from("catalog_categories")
        .insert(row as never)
        .select("id")
        .single();
      return { data: res.data as { id: string } | null, error: res.error };
    },
  });
}

export async function updateCatalogCategoryAction(formData: FormData) {
  return updateCatalogCategoryCore(formData, {
    ...baseDeps,
    updateCategory: async (shopId, categoryId, fields) => {
      const client = await createSupabaseServerClient();
      const res = await client
        .from("catalog_categories")
        .update(fields as never)
        .eq("id", categoryId)
        .eq("shop_id", shopId)
        .select("id")
        .single();
      return { data: res.data as { id: string } | null, error: res.error };
    },
  });
}

export async function toggleCatalogCategoryArchiveAction(formData: FormData) {
  return toggleCatalogCategoryArchiveCore(formData, {
    ...baseDeps,
    setCategoryActive: async (shopId, categoryId, isActive) => {
      const client = await createSupabaseServerClient();
      const res = await client
        .from("catalog_categories")
        .update({ is_active: isActive } as never)
        .eq("id", categoryId)
        .eq("shop_id", shopId)
        .select("id, name")
        .single();
      return {
        data: res.data as { id: string; name?: string } | null,
        error: res.error,
      };
    },
  });
}

export async function createCatalogItemAction(formData: FormData) {
  return createCatalogItemCore(formData, {
    ...baseDeps,
    insertItem: async (row) => {
      const client = await createSupabaseServerClient();
      const res = await client
        .from("catalog_items")
        .insert(row as never)
        .select("id")
        .single();
      return { data: res.data as { id: string } | null, error: res.error };
    },
  });
}

export async function updateCatalogItemAction(formData: FormData) {
  return updateCatalogItemCore(formData, {
    ...baseDeps,
    updateItem: async (shopId, itemId, fields) => {
      const client = await createSupabaseServerClient();
      // Preserve an active discount unless the updated price invalidates it.
      const existingRes = await client
        .from("catalog_items")
        .select("price, original_price")
        .eq("id", itemId)
        .eq("shop_id", shopId)
        .maybeSingle();

      const existing = existingRes.data as {
        price: number | null;
        original_price: number | null;
      } | null;

      const patch: Record<string, unknown> = { ...fields };
      if (existing && existing.original_price !== null) {
        const invalidatesDiscount =
          fields.price === null ||
          fields.price <= 0 ||
          fields.price >= existing.original_price;
        if (invalidatesDiscount) {
          patch.original_price = null;
        }
      }

      const res = await client
        .from("catalog_items")
        .update(patch as never)
        .eq("id", itemId)
        .eq("shop_id", shopId)
        .select("id")
        .single();
      return { data: res.data as { id: string } | null, error: res.error };
    },
  });
}

export async function setCatalogItemArchiveAction(formData: FormData) {
  return setCatalogItemArchiveCore(formData, {
    ...baseDeps,
    setArchive: async (shopId, itemId, archive) => {
      const client = await createSupabaseServerClient();
      const res = await client
        .from("catalog_items")
        .update(
          (archive
            ? { is_active: false, is_archived: true, is_featured: false }
            : { is_active: false, is_archived: false }) as never
        )
        .eq("id", itemId)
        .eq("shop_id", shopId)
        .select("id, name")
        .single();
      return {
        data: res.data as { id: string; name?: string } | null,
        error: res.error,
      };
    },
  });
}
