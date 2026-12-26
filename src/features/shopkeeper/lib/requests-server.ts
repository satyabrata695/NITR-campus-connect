import "server-only";
import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/features/auth/lib/server";
import type { Enums, Tables } from "@/types/database.generated";

export interface DiscoverableShopOption {
  id: string;
  name: string;
  slug: string;
  categoryName: string | null;
  locationLabel: string | null;
}

export interface DiscoverableShopsResult {
  ok: boolean;
  shops: DiscoverableShopOption[];
  errorMessage?: string;
}

type PublicShopQueryRow = Pick<
  Tables<"shops">,
  "id" | "name" | "slug" | "location_description"
> & {
  campus_zones: { name: string } | null;
  shop_category_assignments: Array<{
    is_primary: boolean;
    shop_categories: { name: string; is_active: boolean } | null;
  }> | null;
};

/**
 * Fetches publicly discoverable shops (`published` + `verified`) for the
 * shopkeeper existing-shop selector using the caller's normal Supabase client.
 */
export const getDiscoverableShopsForRequest = cache(
  async (): Promise<DiscoverableShopsResult> => {
    try {
      const client = await createSupabaseServerClient();
      const { data, error } = await client
        .from("shops")
        .select(
          "id, name, slug, location_description, campus_zones(name), shop_category_assignments(is_primary, shop_categories(name, is_active))"
        )
        .eq("publication_status", "published")
        .eq("verification_status", "verified")
        .order("name", { ascending: true })
        .limit(200);

      if (error) {
        return {
          ok: false,
          shops: [],
          errorMessage:
            "We could not load listed campus shops right now. You can still submit a request for a new shop listing.",
        };
      }

      const rows = (data ?? []) as unknown as PublicShopQueryRow[];
      const shops: DiscoverableShopOption[] = rows.map((row) => {
        const activeCategories = (row.shop_category_assignments ?? [])
          .filter((a) => a.shop_categories?.is_active)
          .sort((a, b) => Number(b.is_primary) - Number(a.is_primary));
        const categoryName =
          activeCategories[0]?.shop_categories?.name ?? null;
        const zoneName = row.campus_zones?.name ?? null;
        const locationLabel =
          [zoneName, row.location_description?.trim()]
            .filter(Boolean)
            .join(" · ") || null;

        return {
          id: row.id,
          name: row.name,
          slug: row.slug,
          categoryName,
          locationLabel,
        };
      });

      return { ok: true, shops };
    } catch {
      return {
        ok: false,
        shops: [],
        errorMessage:
          "We could not load listed campus shops right now. You can still submit a request for a new shop listing.",
      };
    }
  }
);

export interface UserShopkeeperRequestItem {
  id: string;
  shopId: string | null;
  shopName: string;
  shopSlug: string | null;
  isNewShopRequest: boolean;
  message: string | null;
  requestStatus: Enums<"request_status">;
  createdAt: string;
  reviewedAt: string | null;
  rejectionReason: string | null;
}

export type UserShopkeeperRequestsResult =
  | { status: "unauthenticated" }
  | { status: "ok"; requests: UserShopkeeperRequestItem[] }
  | { status: "error"; errorMessage: string };

type RequestQueryRow = Pick<
  Tables<"shopkeeper_access_requests">,
  | "id"
  | "shop_id"
  | "proposed_shop_name"
  | "message"
  | "request_status"
  | "created_at"
  | "reviewed_at"
  | "rejection_reason"
> & {
  shops: { id: string; name: string; slug: string } | null;
};

/**
 * Fetches ONLY the currently authenticated user's own shopkeeper access
 * requests under Step 10 RLS (`shopkeeper_access_requests_read`).
 */
export const getCurrentUserShopkeeperRequests = cache(
  async (): Promise<UserShopkeeperRequestsResult> => {
    const user = await getCurrentUser();
    if (!user) return { status: "unauthenticated" };

    try {
      const client = await createSupabaseServerClient();
      const { data, error } = await client
        .from("shopkeeper_access_requests")
        .select(
          "id, shop_id, proposed_shop_name, message, request_status, created_at, reviewed_at, rejection_reason, shops(id, name, slug)"
        )
        .eq("requester_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50);

      if (error) {
        return {
          status: "error",
          errorMessage:
            "We could not load your shopkeeper requests right now. Please try again shortly.",
        };
      }

      const rows = (data ?? []) as unknown as RequestQueryRow[];
      const requests: UserShopkeeperRequestItem[] = rows.map((row) => {
        const isNewShopRequest = row.shop_id === null;
        const shopName = isNewShopRequest
          ? (row.proposed_shop_name?.trim() || "Proposed campus shop")
          : (row.shops?.name ?? "Campus shop");

        return {
          id: row.id,
          shopId: row.shop_id,
          shopName,
          shopSlug: row.shops?.slug ?? null,
          isNewShopRequest,
          message: row.message,
          requestStatus: row.request_status,
          createdAt: row.created_at,
          reviewedAt: row.reviewed_at,
          rejectionReason: row.rejection_reason,
        };
      });

      return { status: "ok", requests };
    } catch {
      return {
        status: "error",
        errorMessage:
          "We could not connect to load your shopkeeper requests. Please try again shortly.",
      };
    }
  }
);

export interface UserAssignedShopItem {
  assignmentId: string;
  shopId: string;
  shopName: string;
  shopSlug: string;
  assignmentRole: Enums<"assignment_role">;
  publicationStatus: Enums<"publication_status">;
}

/**
 * Fetches the authenticated user's currently active, non-archived shop assignments
 * using the caller's request-scoped Supabase client under RLS.
 */
export const getCurrentUserAssignedShops = cache(
  async (): Promise<UserAssignedShopItem[]> => {
    const user = await getCurrentUser();
    if (!user) return [];

    try {
      const client = await createSupabaseServerClient();
      const { data, error } = await client
        .from("shopkeeper_assignments")
        .select(
          "id, shop_id, assignment_role, shops(id, name, slug, publication_status)"
        )
        .eq("user_id", user.id)
        .eq("assignment_status", "active")
        .order("created_at", { ascending: true });

      if (error || !data) return [];

      type RawAssigned = {
        id: string;
        shop_id: string;
        assignment_role: Enums<"assignment_role">;
        shops: {
          id: string;
          name: string;
          slug: string;
          publication_status: Enums<"publication_status">;
        } | null;
      };

      return ((data ?? []) as unknown as RawAssigned[])
        .filter((row) => row.shops && row.shops.publication_status !== "archived")
        .map((row) => ({
          assignmentId: row.id,
          shopId: row.shop_id,
          shopName: row.shops!.name,
          shopSlug: row.shops!.slug,
          assignmentRole: row.assignment_role,
          publicationStatus: row.shops!.publication_status,
        }));
    } catch {
      return [];
    }
  }
);
