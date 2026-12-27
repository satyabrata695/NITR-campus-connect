import "server-only";
import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { canManageShop } from "@/features/authorization/permissions";
import { getAuthorizedImageUrls } from "@/features/media/lib/authorized-url";
import { serverEnv } from "@/lib/env.server";
import type { Enums } from "@/types/database.generated";
import {
  deriveItemState,
  type CatalogItemLifecycleState,
} from "./catalog-validation";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface CatalogWorkspaceCategory {
  id: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  activeItemCount: number;
  totalItemCount: number;
}

export interface CatalogWorkspaceItem {
  id: string;
  categoryId: string;
  categoryName: string;
  categoryIsActive: boolean;
  name: string;
  description: string | null;
  itemType: Enums<"catalog_item_type">;
  price: number | null;
  currency: string;
  unit: string | null;
  availabilityStatus: Enums<"availability_status">;
  dietaryType: Enums<"dietary_type"> | null;
  isFeatured: boolean;
  isActive: boolean;
  isArchived: boolean;
  lifecycleState: CatalogItemLifecycleState;
  sortOrder: number;
  image: {
    mediaId: string;
    storagePath: string;
    altText: string;
    signedUrl: string | null;
  } | null;
  updatedAt: string;
}

export interface CatalogWorkspaceData {
  shop: {
    id: string;
    name: string;
    slug: string;
    shopType: Enums<"shop_type">;
    catalogMode: Enums<"catalog_mode">;
    publicationStatus: Enums<"publication_status">;
    verificationStatus: Enums<"verification_status">;
  };
  categories: CatalogWorkspaceCategory[];
  items: CatalogWorkspaceItem[];
  counts: {
    totalItems: number;
    activeItems: number;
    draftItems: number;
    archivedItems: number;
    activeCategories: number;
    archivedCategories: number;
  };
}

/**
 * Loads full catalogue workspace (categories, items, signed item photos) for an authorized
 * shopkeeper or administrator using strictly RLS-enforced queries (never service_role).
 */
export const getShopCatalogueWorkspace = cache(
  async (
    shopId: string
  ): Promise<
    | { status: "unauthorized" }
    | { status: "not_found" }
    | { status: "error"; errorMessage: string }
    | { status: "ok"; data: CatalogWorkspaceData }
  > => {
    if (!UUID_REGEX.test(shopId)) return { status: "not_found" };
    const user = await getCurrentUser();
    if (!user || serverEnv.AUTHORIZATION_CONTEXT_READY !== "true") {
      return { status: "unauthorized" };
    }
    const context = await getCurrentAuthorizationContext();
    if (
      !context ||
      context.user_id !== user.id ||
      context.account_status !== "active" ||
      !canManageShop(context, shopId, "catalog:manage-assigned")
    ) {
      return { status: "unauthorized" };
    }

    try {
      const client = await createSupabaseServerClient();
      const [shopRes, catsRes, itemsRes, mediaRes] = await Promise.all([
        client
          .from("shops")
          .select(
            "id, name, slug, shop_type, catalog_mode, publication_status, verification_status"
          )
          .eq("id", shopId)
          .maybeSingle(),
        client
          .from("catalog_categories")
          .select("id, name, description, sort_order, is_active")
          .eq("shop_id", shopId)
          .order("is_active", { ascending: false })
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true }),
        client
          .from("catalog_items")
          .select(
            "id, catalog_category_id, name, description, item_type, price, currency, unit, availability_status, dietary_type, is_featured, is_active, is_archived, sort_order, updated_at"
          )
          .eq("shop_id", shopId)
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true })
          .limit(500),
        client
          .from("shop_media")
          .select("id, catalog_item_id, storage_path, alt_text, sort_order")
          .eq("shop_id", shopId)
          .not("catalog_item_id", "is", null)
          .order("sort_order", { ascending: true }),
      ]);

      if (shopRes.error || catsRes.error || itemsRes.error || mediaRes.error) {
        return {
          status: "error",
          errorMessage: "We could not load this shop's catalogue right now.",
        };
      }
      if (!shopRes.data) return { status: "not_found" };

      type ShopRow = {
        id: string;
        name: string;
        slug: string;
        shop_type: Enums<"shop_type">;
        catalog_mode: Enums<"catalog_mode">;
        publication_status: Enums<"publication_status">;
        verification_status: Enums<"verification_status">;
      };
      const shopRow = shopRes.data as unknown as ShopRow;

      const rawCats = (catsRes.data ?? []) as Array<{
        id: string;
        name: string;
        description: string | null;
        sort_order: number;
        is_active: boolean;
      }>;
      const rawItems = (itemsRes.data ?? []) as unknown as Array<{
        id: string;
        catalog_category_id: string;
        name: string;
        description: string | null;
        item_type: Enums<"catalog_item_type">;
        price: number | null;
        currency: string;
        unit: string | null;
        availability_status: Enums<"availability_status">;
        dietary_type: Enums<"dietary_type"> | null;
        is_featured: boolean;
        is_active: boolean;
        is_archived: boolean;
        sort_order: number;
        updated_at: string;
      }>;
      const rawMedia = (mediaRes.data ?? []) as Array<{
        id: string;
        catalog_item_id: string | null;
        storage_path: string;
        alt_text: string;
      }>;

      const mediaByItem = new Map<
        string,
        { id: string; storage_path: string; alt_text: string }
      >();
      for (const m of rawMedia) {
        if (m.catalog_item_id && !mediaByItem.has(m.catalog_item_id)) {
          mediaByItem.set(m.catalog_item_id, {
            id: m.id,
            storage_path: m.storage_path,
            alt_text: m.alt_text,
          });
        }
      }

      const pathsToSign = Array.from(mediaByItem.values()).map(
        (m) => m.storage_path
      );
      const signedMap =
        pathsToSign.length > 0
          ? await getAuthorizedImageUrls(pathsToSign)
          : new Map<string, { url: string | null }>();

      const catLookup = new Map(rawCats.map((c) => [c.id, c]));
      const activeCountByCat = new Map<string, number>();
      const totalCountByCat = new Map<string, number>();

      let activeItems = 0;
      let draftItems = 0;
      let archivedItems = 0;

      const items: CatalogWorkspaceItem[] = rawItems.map((it) => {
        const state = deriveItemState(it.is_active, it.is_archived);
        if (state === "active") activeItems += 1;
        else if (state === "draft") draftItems += 1;
        else archivedItems += 1;

        totalCountByCat.set(
          it.catalog_category_id,
          (totalCountByCat.get(it.catalog_category_id) ?? 0) + 1
        );
        if (it.is_active) {
          activeCountByCat.set(
            it.catalog_category_id,
            (activeCountByCat.get(it.catalog_category_id) ?? 0) + 1
          );
        }

        const cat = catLookup.get(it.catalog_category_id);
        const media = mediaByItem.get(it.id);

        return {
          id: it.id,
          categoryId: it.catalog_category_id,
          categoryName: cat?.name ?? "Uncategorized",
          categoryIsActive: cat?.is_active ?? false,
          name: it.name,
          description: it.description,
          itemType: it.item_type,
          price: it.price === null ? null : Number(it.price),
          currency: it.currency,
          unit: it.unit,
          availabilityStatus: it.availability_status,
          dietaryType: it.dietary_type,
          isFeatured: it.is_featured,
          isActive: it.is_active,
          isArchived: it.is_archived,
          lifecycleState: state,
          sortOrder: it.sort_order,
          image: media
            ? {
                mediaId: media.id,
                storagePath: media.storage_path,
                altText: media.alt_text,
                signedUrl: signedMap.get(media.storage_path)?.url ?? null,
              }
            : null,
          updatedAt: it.updated_at,
        };
      });

      const categories: CatalogWorkspaceCategory[] = rawCats.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        sortOrder: c.sort_order,
        isActive: c.is_active,
        activeItemCount: activeCountByCat.get(c.id) ?? 0,
        totalItemCount: totalCountByCat.get(c.id) ?? 0,
      }));

      return {
        status: "ok",
        data: {
          shop: {
            id: shopRow.id,
            name: shopRow.name,
            slug: shopRow.slug,
            shopType: shopRow.shop_type,
            catalogMode: shopRow.catalog_mode,
            publicationStatus: shopRow.publication_status,
            verificationStatus: shopRow.verification_status,
          },
          categories,
          items,
          counts: {
            totalItems: items.length,
            activeItems,
            draftItems,
            archivedItems,
            activeCategories: categories.filter((c) => c.isActive).length,
            archivedCategories: categories.filter((c) => !c.isActive).length,
          },
        },
      };
    } catch {
      return {
        status: "error",
        errorMessage: "Unable to connect to load catalogue information.",
      };
    }
  }
);
