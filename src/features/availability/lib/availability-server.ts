import "server-only";
import { cache } from "react";
import { getCurrentUser } from "@/features/auth/lib/server";
import { canManageShop } from "@/features/authorization/permissions";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { deriveItemState } from "@/features/catalog/lib/catalog-validation";
import { getCampusLocalNow } from "@/features/shops/lib/effective-status";
import { serverEnv } from "@/lib/env.server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Enums } from "@/types/database.generated";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AvailabilityWorkspaceCategory {
  id: string;
  name: string;
  isActive: boolean;
  sortOrder: number;
  activeItemCount: number;
  totalItemCount: number;
}

export interface AvailabilityWorkspaceItem {
  id: string;
  categoryId: string;
  categoryName: string;
  name: string;
  price: number | null;
  originalPrice: number | null;
  currency: string;
  unit: string | null;
  itemType: Enums<"catalog_item_type">;
  availabilityStatus: Enums<"availability_status">;
  availabilityMessage: string | null;
  expectedRestockAt: string | null;
  availabilityUpdatedAt: string | null;
  isActive: boolean;
  isArchived: boolean;
  lifecycleState: "active" | "draft" | "archived";
  sortOrder: number;
  updatedAt: string;
}

export interface AvailabilityHistoryEntry {
  id: string;
  itemId: string;
  itemName: string;
  previousStatus: Enums<"availability_status"> | null;
  newStatus: Enums<"availability_status">;
  previousMessage: string | null;
  newMessage: string | null;
  previousExpectedRestockAt: string | null;
  newExpectedRestockAt: string | null;
  changedByName: string;
  changeSource: string;
  createdAt: string;
}

export interface ShopAvailabilityWorkspaceData {
  shop: {
    id: string;
    name: string;
    slug: string;
    shopType: Enums<"shop_type">;
    catalogMode: Enums<"catalog_mode">;
    publicationStatus: Enums<"publication_status">;
    verificationStatus: Enums<"verification_status">;
  };
  categories: AvailabilityWorkspaceCategory[];
  items: AvailabilityWorkspaceItem[];
  history: AvailabilityHistoryEntry[];
  counts: {
    totalActiveItems: number;
    availableActiveItems: number;
    soldOutActiveItems: number;
    tempUnavailableActiveItems: number;
    unknownActiveItems: number;
    draftItems: number;
    archivedItems: number;
  };
  lastConfirmedAt: string | null;
  todayIso: string;
}

export type ShopAvailabilityWorkspaceResult =
  | { status: "unauthorized" }
  | { status: "not_found" }
  | { status: "error"; errorMessage: string }
  | { status: "ok"; data: ShopAvailabilityWorkspaceData };

/**
 * Loads the complete RLS-scoped item availability workspace for an authorized
 * shopkeeper or administrator (never uses service_role).
 */
export const getShopAvailabilityWorkspace = cache(
  async (shopId: string): Promise<ShopAvailabilityWorkspaceResult> => {
    if (!UUID_REGEX.test(shopId)) return { status: "unauthorized" };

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
      const localNow = getCampusLocalNow();

      const [shopRes, catsRes, itemsRes, histRes] = await Promise.all([
        client
          .from("shops")
          .select(
            "id, name, slug, shop_type, catalog_mode, publication_status, verification_status"
          )
          .eq("id", shopId)
          .maybeSingle(),
        client
          .from("catalog_categories")
          .select("id, name, is_active, sort_order")
          .eq("shop_id", shopId)
          .order("is_active", { ascending: false })
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true }),
        client
          .from("catalog_items")
          .select(
            "id, catalog_category_id, name, price, original_price, currency, unit, item_type, availability_status, availability_message, expected_restock_at, availability_updated_at, is_active, is_archived, sort_order, updated_at"
          )
          .eq("shop_id", shopId)
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true })
          .limit(500),
        client
          .from("catalog_availability_history")
          .select(
            "id, catalog_item_id, previous_status, new_status, previous_message, new_message, previous_expected_restock_at, new_expected_restock_at, changed_by, change_source, created_at"
          )
          .eq("shop_id", shopId)
          .order("created_at", { ascending: false })
          .limit(60),
      ]);

      if (shopRes.error || catsRes.error || itemsRes.error || histRes.error) {
        return {
          status: "error",
          errorMessage: "Unable to load item availability workspace right now.",
        };
      }
      if (!shopRes.data) return { status: "not_found" };

      const shop = shopRes.data as {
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
        is_active: boolean;
        sort_order: number;
      }>;
      const catNameMap = new Map(rawCats.map((c) => [c.id, c.name]));

      const rawItems = (itemsRes.data ?? []) as Array<{
        id: string;
        catalog_category_id: string;
        name: string;
        price: number | null;
        original_price: number | null;
        currency: string;
        unit: string | null;
        item_type: Enums<"catalog_item_type">;
        availability_status: Enums<"availability_status">;
        availability_message: string | null;
        expected_restock_at: string | null;
        availability_updated_at: string | null;
        is_active: boolean;
        is_archived: boolean;
        sort_order: number;
        updated_at: string;
      }>;

      const itemNameMap = new Map(rawItems.map((i) => [i.id, i.name]));
      const activeByCat = new Map<string, number>();
      const totalByCat = new Map<string, number>();

      let totalActiveItems = 0;
      let availableActiveItems = 0;
      let soldOutActiveItems = 0;
      let tempUnavailableActiveItems = 0;
      let unknownActiveItems = 0;
      let draftItems = 0;
      let archivedItems = 0;
      let lastConfirmedAt: string | null = null;

      const items: AvailabilityWorkspaceItem[] = rawItems.map((row) => {
        totalByCat.set(
          row.catalog_category_id,
          (totalByCat.get(row.catalog_category_id) ?? 0) + 1
        );

        const lifecycleState = deriveItemState(row.is_active, row.is_archived);
        if (lifecycleState === "active") {
          totalActiveItems += 1;
          activeByCat.set(
            row.catalog_category_id,
            (activeByCat.get(row.catalog_category_id) ?? 0) + 1
          );
          if (row.availability_status === "available") {
            availableActiveItems += 1;
          } else if (row.availability_status === "out_of_stock") {
            soldOutActiveItems += 1;
          } else if (
            row.availability_status === "temporarily_unavailable" ||
            row.availability_status === "low_stock"
          ) {
            tempUnavailableActiveItems += 1;
          } else {
            unknownActiveItems += 1;
          }
        } else if (lifecycleState === "draft") {
          draftItems += 1;
        } else {
          archivedItems += 1;
        }

        if (
          row.availability_updated_at &&
          (!lastConfirmedAt ||
            Date.parse(row.availability_updated_at) >
              Date.parse(lastConfirmedAt))
        ) {
          lastConfirmedAt = row.availability_updated_at;
        }

        return {
          id: row.id,
          categoryId: row.catalog_category_id,
          categoryName:
            catNameMap.get(row.catalog_category_id) ?? "Uncategorized",
          name: row.name,
          price: row.price,
          originalPrice: row.original_price,
          currency: row.currency || "INR",
          unit: row.unit,
          itemType: row.item_type,
          availabilityStatus: row.availability_status,
          availabilityMessage: row.availability_message,
          expectedRestockAt: row.expected_restock_at,
          availabilityUpdatedAt: row.availability_updated_at,
          isActive: row.is_active,
          isArchived: row.is_archived,
          lifecycleState,
          sortOrder: row.sort_order,
          updatedAt: row.updated_at,
        };
      });

      const categories: AvailabilityWorkspaceCategory[] = rawCats.map((c) => ({
        id: c.id,
        name: c.name,
        isActive: c.is_active,
        sortOrder: c.sort_order,
        activeItemCount: activeByCat.get(c.id) ?? 0,
        totalItemCount: totalByCat.get(c.id) ?? 0,
      }));

      const rawHist = (histRes.data ?? []) as Array<{
        id: string;
        catalog_item_id: string;
        previous_status: Enums<"availability_status"> | null;
        new_status: Enums<"availability_status">;
        previous_message: string | null;
        new_message: string | null;
        previous_expected_restock_at: string | null;
        new_expected_restock_at: string | null;
        changed_by: string | null;
        change_source: string;
        created_at: string;
      }>;

      const actorIds = Array.from(
        new Set(
          rawHist
            .map((h) => h.changed_by)
            .filter((id): id is string => Boolean(id))
        )
      );
      const actorNames = new Map<string, string>();
      if (actorIds.length > 0) {
        const profilesRes = await client
          .from("profiles")
          .select("id, full_name")
          .in("id", actorIds);
        for (const p of (profilesRes.data ?? []) as Array<{
          id: string;
          full_name: string | null;
        }>) {
          if (p.full_name?.trim()) {
            actorNames.set(p.id, p.full_name.trim());
          }
        }
      }

      const history: AvailabilityHistoryEntry[] = rawHist.map((h) => {
        let changedByName = "Authorized editor";
        if (h.changed_by) {
          if (h.changed_by === user.id) {
            changedByName = actorNames.get(h.changed_by)
              ? `${actorNames.get(h.changed_by)} (You)`
              : "You";
          } else {
            changedByName =
              actorNames.get(h.changed_by) ??
              (h.change_source === "admin"
                ? "Platform administrator"
                : "Assigned shopkeeper");
          }
        }
        return {
          id: h.id,
          itemId: h.catalog_item_id,
          itemName: itemNameMap.get(h.catalog_item_id) ?? "Catalogue item",
          previousStatus: h.previous_status,
          newStatus: h.new_status,
          previousMessage: h.previous_message,
          newMessage: h.new_message,
          previousExpectedRestockAt: h.previous_expected_restock_at,
          newExpectedRestockAt: h.new_expected_restock_at,
          changedByName,
          changeSource: h.change_source,
          createdAt: h.created_at,
        };
      });

      return {
        status: "ok",
        data: {
          shop: {
            id: shop.id,
            name: shop.name,
            slug: shop.slug,
            shopType: shop.shop_type,
            catalogMode: shop.catalog_mode,
            publicationStatus: shop.publication_status,
            verificationStatus: shop.verification_status,
          },
          categories,
          items,
          history,
          counts: {
            totalActiveItems,
            availableActiveItems,
            soldOutActiveItems,
            tempUnavailableActiveItems,
            unknownActiveItems,
            draftItems,
            archivedItems,
          },
          lastConfirmedAt,
          todayIso: localNow.dateIso,
        },
      };
    } catch {
      return {
        status: "error",
        errorMessage: "Unable to connect to load item availability.",
      };
    }
  }
);
