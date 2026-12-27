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
} from "@/features/catalog/lib/catalog-validation";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface PricingCategorySummary {
  id: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
}

export interface PricingWorkspaceItem {
  id: string;
  categoryId: string;
  categoryName: string;
  categoryIsActive: boolean;
  name: string;
  description: string | null;
  itemType: Enums<"catalog_item_type">;
  /** Current selling price (discounted price when originalPrice is non-null). */
  price: number | null;
  /** Non-null only when an active discount is applied; strictly > price. */
  originalPrice: number | null;
  currency: string;
  unit: string | null;
  availabilityStatus: Enums<"availability_status">;
  dietaryType: Enums<"dietary_type"> | null;
  isFeatured: boolean;
  isActive: boolean;
  isArchived: boolean;
  lifecycleState: CatalogItemLifecycleState;
  sortOrder: number;
  updatedAt: string;
  priceUpdatedAt: string | null;
  image: {
    url: string | null;
    altText: string;
  } | null;
}

export interface PriceHistoryEntry {
  id: string;
  catalogItemId: string;
  itemName: string;
  previousRegularPrice: number | null;
  newRegularPrice: number | null;
  previousDiscountedPrice: number | null;
  newDiscountedPrice: number | null;
  previousPrice: number | null;
  newPrice: number | null;
  previousUnit: string | null;
  newUnit: string | null;
  currency: string;
  changedById: string | null;
  actorName: string;
  changeSource: "single" | "bulk" | "catalog" | "direct";
  reason: string | null;
  createdAt: string;
}

export interface PricingWorkspaceData {
  shop: {
    id: string;
    name: string;
    slug: string;
    shopType: Enums<"shop_type">;
    catalogMode: Enums<"catalog_mode">;
    publicationStatus: Enums<"publication_status">;
    verificationStatus: Enums<"verification_status">;
  };
  categories: PricingCategorySummary[];
  items: PricingWorkspaceItem[];
  recentHistory: PriceHistoryEntry[];
  metrics: {
    totalNonArchivedItems: number;
    pricedItems: number;
    enquiryOnlyItems: number;
    discountedItems: number;
    freeItems: number;
    recentlyUpdatedItems: number;
  };
}

function toNullableNumber(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

async function resolveActorNames(
  client: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  actorIds: string[],
  currentUserId: string
): Promise<Map<string, string>> {
  const uniqueIds = Array.from(new Set(actorIds.filter(Boolean)));
  const map = new Map<string, string>();
  if (uniqueIds.length === 0) return map;

  const { data } = await client
    .from("profiles")
    .select("id, full_name")
    .in("id", uniqueIds);

  for (const row of (data ?? []) as Array<{
    id: string;
    full_name: string | null;
  }>) {
    const cleanName = row.full_name?.trim() || "Authorized editor";
    map.set(
      row.id,
      row.id === currentUserId ? `${cleanName} (You)` : cleanName
    );
  }
  return map;
}

/**
 * Loads the RLS-enforced pricing workspace for an authorized shopkeeper or administrator.
 * Never uses service_role and never fabricates pricing timestamps or history.
 */
export const getShopPricingWorkspace = cache(
  async (
    shopId: string
  ): Promise<
    | { status: "unauthorized" }
    | { status: "not_found" }
    | { status: "error"; errorMessage: string }
    | { status: "ok"; data: PricingWorkspaceData }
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
      const [shopRes, catsRes, itemsRes, mediaRes, historyRes] =
        await Promise.all([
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
              "id, catalog_category_id, name, description, item_type, price, original_price, currency, unit, availability_status, dietary_type, is_featured, is_active, is_archived, sort_order, updated_at, price_updated_at"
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
          client
            .from("catalog_price_history")
            .select(
              "id, catalog_item_id, previous_regular_price, new_regular_price, previous_discounted_price, new_discounted_price, previous_price, new_price, previous_unit, new_unit, currency, changed_by, change_source, reason, created_at"
            )
            .eq("shop_id", shopId)
            .order("created_at", { ascending: false })
            .limit(25),
        ]);

      if (
        shopRes.error ||
        catsRes.error ||
        itemsRes.error ||
        mediaRes.error ||
        historyRes.error
      ) {
        return {
          status: "error",
          errorMessage: "We could not load this shop's pricing workspace right now.",
        };
      }
      if (!shopRes.data) return { status: "not_found" };

      const shopRow = shopRes.data as {
        id: string;
        name: string;
        slug: string;
        shop_type: Enums<"shop_type">;
        catalog_mode: Enums<"catalog_mode">;
        publication_status: Enums<"publication_status">;
        verification_status: Enums<"verification_status">;
      };

      const rawCats = (catsRes.data ?? []) as Array<{
        id: string;
        name: string;
        description: string | null;
        sort_order: number;
        is_active: boolean;
      }>;
      const rawItems = (itemsRes.data ?? []) as Array<{
        id: string;
        catalog_category_id: string;
        name: string;
        description: string | null;
        item_type: Enums<"catalog_item_type">;
        price: number | null;
        original_price: number | null;
        currency: string;
        unit: string | null;
        availability_status: Enums<"availability_status">;
        dietary_type: Enums<"dietary_type"> | null;
        is_featured: boolean;
        is_active: boolean;
        is_archived: boolean;
        sort_order: number;
        updated_at: string;
        price_updated_at: string | null;
      }>;
      const rawMedia = (mediaRes.data ?? []) as Array<{
        id: string;
        catalog_item_id: string | null;
        storage_path: string;
        alt_text: string;
      }>;
      const rawHistory = (historyRes.data ?? []) as Array<{
        id: string;
        catalog_item_id: string;
        previous_regular_price: number | null;
        new_regular_price: number | null;
        previous_discounted_price: number | null;
        new_discounted_price: number | null;
        previous_price: number | null;
        new_price: number | null;
        previous_unit: string | null;
        new_unit: string | null;
        currency: string;
        changed_by: string | null;
        change_source: string;
        reason: string | null;
        created_at: string;
      }>;

      const mediaByItem = new Map<
        string,
        { storagePath: string; altText: string }
      >();
      for (const m of rawMedia) {
        if (m.catalog_item_id && !mediaByItem.has(m.catalog_item_id)) {
          mediaByItem.set(m.catalog_item_id, {
            storagePath: m.storage_path,
            altText: m.alt_text,
          });
        }
      }

      const pathsToSign = Array.from(mediaByItem.values()).map(
        (m) => m.storagePath
      );
      const signedMap =
        pathsToSign.length > 0
          ? await getAuthorizedImageUrls(pathsToSign)
          : new Map<string, { url: string | null }>();

      const catLookup = new Map(rawCats.map((c) => [c.id, c]));
      const itemNameLookup = new Map(rawItems.map((i) => [i.id, i.name]));

      const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
      let totalNonArchivedItems = 0;
      let pricedItems = 0;
      let enquiryOnlyItems = 0;
      let discountedItems = 0;
      let freeItems = 0;
      let recentlyUpdatedItems = 0;

      const items: PricingWorkspaceItem[] = rawItems.map((it) => {
        const price = toNullableNumber(it.price);
        const originalPrice = toNullableNumber(it.original_price);
        const state = deriveItemState(it.is_active, it.is_archived);
        const cat = catLookup.get(it.catalog_category_id);
        const media = mediaByItem.get(it.id);

        if (!it.is_archived) {
          totalNonArchivedItems += 1;
          if (price === null) {
            enquiryOnlyItems += 1;
          } else {
            pricedItems += 1;
            if (price === 0) freeItems += 1;
            if (originalPrice !== null && originalPrice > price) {
              discountedItems += 1;
            }
          }
          if (it.price_updated_at) {
            const ts = Date.parse(it.price_updated_at);
            if (!Number.isNaN(ts) && ts >= sevenDaysAgoMs) {
              recentlyUpdatedItems += 1;
            }
          }
        }

        return {
          id: it.id,
          categoryId: it.catalog_category_id,
          categoryName: cat?.name ?? "Uncategorized",
          categoryIsActive: cat?.is_active ?? false,
          name: it.name,
          description: it.description,
          itemType: it.item_type,
          price,
          originalPrice,
          currency: it.currency || "INR",
          unit: it.unit,
          availabilityStatus: it.availability_status,
          dietaryType: it.dietary_type,
          isFeatured: it.is_featured,
          isActive: it.is_active,
          isArchived: it.is_archived,
          lifecycleState: state,
          sortOrder: it.sort_order,
          updatedAt: it.updated_at,
          priceUpdatedAt: it.price_updated_at,
          image: media
            ? {
                url: signedMap.get(media.storagePath)?.url ?? null,
                altText: media.altText,
              }
            : null,
        };
      });

      const actorIds = rawHistory
        .map((h) => h.changed_by)
        .filter((id): id is string => Boolean(id));
      const actorNames = await resolveActorNames(client, actorIds, user.id);

      const recentHistory: PriceHistoryEntry[] = rawHistory.map((h) => ({
        id: h.id,
        catalogItemId: h.catalog_item_id,
        itemName: itemNameLookup.get(h.catalog_item_id) ?? "Catalogue item",
        previousRegularPrice: toNullableNumber(h.previous_regular_price),
        newRegularPrice: toNullableNumber(h.new_regular_price),
        previousDiscountedPrice: toNullableNumber(h.previous_discounted_price),
        newDiscountedPrice: toNullableNumber(h.new_discounted_price),
        previousPrice: toNullableNumber(h.previous_price),
        newPrice: toNullableNumber(h.new_price),
        previousUnit: h.previous_unit,
        newUnit: h.new_unit,
        currency: h.currency || "INR",
        changedById: h.changed_by,
        actorName: h.changed_by
          ? (actorNames.get(h.changed_by) ?? "Authorized editor")
          : "System",
        changeSource:
          h.change_source === "single" ||
          h.change_source === "bulk" ||
          h.change_source === "catalog"
            ? h.change_source
            : "direct",
        reason: h.reason,
        createdAt: h.created_at,
      }));

      const categories: PricingCategorySummary[] = rawCats.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        sortOrder: c.sort_order,
        isActive: c.is_active,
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
          recentHistory,
          metrics: {
            totalNonArchivedItems,
            pricedItems,
            enquiryOnlyItems,
            discountedItems,
            freeItems,
            recentlyUpdatedItems,
          },
        },
      };
    } catch {
      return {
        status: "error",
        errorMessage: "Unable to connect to load pricing information.",
      };
    }
  }
);

/**
 * Loads full chronological price history for a single catalogue item under RLS.
 */
export async function getItemPriceHistoryForManagement(
  shopId: string,
  itemId: string
): Promise<
  | { ok: true; entries: PriceHistoryEntry[] }
  | { ok: false; error: string }
> {
  if (!UUID_REGEX.test(shopId) || !UUID_REGEX.test(itemId)) {
    return { ok: false, error: "Invalid shop or item identifier." };
  }

  const user = await getCurrentUser();
  if (!user || serverEnv.AUTHORIZATION_CONTEXT_READY !== "true") {
    return { ok: false, error: "Sign in to view price history." };
  }
  const context = await getCurrentAuthorizationContext();
  if (
    !context ||
    context.user_id !== user.id ||
    context.account_status !== "active" ||
    !canManageShop(context, shopId, "catalog:manage-assigned")
  ) {
    return {
      ok: false,
      error: "You do not have permission to view price history for this shop.",
    };
  }

  const client = await createSupabaseServerClient();
  const [itemRes, historyRes] = await Promise.all([
    client
      .from("catalog_items")
      .select("id, name")
      .eq("id", itemId)
      .eq("shop_id", shopId)
      .maybeSingle(),
    client
      .from("catalog_price_history")
      .select(
        "id, catalog_item_id, previous_regular_price, new_regular_price, previous_discounted_price, new_discounted_price, previous_price, new_price, previous_unit, new_unit, currency, changed_by, change_source, reason, created_at"
      )
      .eq("shop_id", shopId)
      .eq("catalog_item_id", itemId)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  if (itemRes.error || historyRes.error) {
    return { ok: false, error: "Could not load price history right now." };
  }
  if (!itemRes.data) {
    return { ok: false, error: "Catalogue item not found in this shop." };
  }

  const itemName = (itemRes.data as { name: string }).name;
  const rows = (historyRes.data ?? []) as Array<{
    id: string;
    catalog_item_id: string;
    previous_regular_price: number | null;
    new_regular_price: number | null;
    previous_discounted_price: number | null;
    new_discounted_price: number | null;
    previous_price: number | null;
    new_price: number | null;
    previous_unit: string | null;
    new_unit: string | null;
    currency: string;
    changed_by: string | null;
    change_source: string;
    reason: string | null;
    created_at: string;
  }>;

  const actorIds = rows
    .map((r) => r.changed_by)
    .filter((id): id is string => Boolean(id));
  const actorNames = await resolveActorNames(client, actorIds, user.id);

  const entries: PriceHistoryEntry[] = rows.map((h) => ({
    id: h.id,
    catalogItemId: h.catalog_item_id,
    itemName,
    previousRegularPrice: toNullableNumber(h.previous_regular_price),
    newRegularPrice: toNullableNumber(h.new_regular_price),
    previousDiscountedPrice: toNullableNumber(h.previous_discounted_price),
    newDiscountedPrice: toNullableNumber(h.new_discounted_price),
    previousPrice: toNullableNumber(h.previous_price),
    newPrice: toNullableNumber(h.new_price),
    previousUnit: h.previous_unit,
    newUnit: h.new_unit,
    currency: h.currency || "INR",
    changedById: h.changed_by,
    actorName: h.changed_by
      ? (actorNames.get(h.changed_by) ?? "Authorized editor")
      : "System",
    changeSource:
      h.change_source === "single" ||
      h.change_source === "bulk" ||
      h.change_source === "catalog"
        ? h.change_source
        : "direct",
    reason: h.reason,
    createdAt: h.created_at,
  }));

  return { ok: true, entries };
}
