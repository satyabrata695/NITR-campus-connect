import "server-only";
import { cache } from "react";
import { getCurrentUser } from "@/features/auth/lib/server";
import { canManageShop } from "@/features/authorization/permissions";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import {
  getCampusLocalNow,
  resolveEffectiveShopStatus,
  shiftCampusDateIso,
} from "@/features/shops/lib/effective-status";
import type {
  EffectiveShopStatus,
  PublicBusinessHourRow,
  PublicHoursExceptionRow,
  PublicLiveStatusRow,
} from "@/features/shops/types/public-shop";
import { serverEnv } from "@/lib/env.server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Enums } from "@/types/database.generated";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface StatusHistoryEntry {
  id: string;
  previousStatus: Enums<"operational_status"> | null;
  newStatus: Enums<"operational_status">;
  previousMessage: string | null;
  newMessage: string | null;
  previousExpiresAt: string | null;
  newExpiresAt: string | null;
  changedByName: string;
  changeSource: string;
  isResetToAuto: boolean;
  createdAt: string;
}

export interface ShopLiveStatusWorkspaceData {
  shop: {
    id: string;
    name: string;
    slug: string;
    shopType: Enums<"shop_type">;
    publicationStatus: Enums<"publication_status">;
    verificationStatus: Enums<"verification_status">;
    scheduleUpdatedAt: string | null;
  };
  liveStatus: PublicLiveStatusRow | null;
  effectiveStatus: EffectiveShopStatus;
  history: StatusHistoryEntry[];
  evaluatedAtIso: string;
  todayIso: string;
}

export type ShopLiveStatusWorkspaceResult =
  | { status: "unauthorized" }
  | { status: "not_found" }
  | { status: "ok"; data: ShopLiveStatusWorkspaceData }
  | { status: "error"; errorMessage: string };

/**
 * Loads the complete RLS-scoped live status workspace for a single authorized shop.
 * Independently verifies `canManageShop(context, shopId, "status:manage-assigned")`.
 */
export const getShopLiveStatusWorkspace = cache(
  async (shopId: string): Promise<ShopLiveStatusWorkspaceResult> => {
    if (!UUID_PATTERN.test(shopId)) return { status: "unauthorized" };

    const user = await getCurrentUser();
    if (!user || serverEnv.AUTHORIZATION_CONTEXT_READY !== "true") {
      return { status: "unauthorized" };
    }

    const context = await getCurrentAuthorizationContext();
    if (!canManageShop(context, shopId, "status:manage-assigned")) {
      return { status: "unauthorized" };
    }

    try {
      const client = await createSupabaseServerClient();
      const now = new Date();
      const localNow = getCampusLocalNow(now);
      const yesterdayIso = shiftCampusDateIso(localNow.dateIso, -1);
      const horizonIso = shiftCampusDateIso(localNow.dateIso, 14);

      const [shopRes, liveRes, hoursRes, exceptionsRes, historyRes] =
        await Promise.all([
          client
            .from("shops")
            .select(
              "id, name, slug, shop_type, publication_status, verification_status, schedule_updated_at"
            )
            .eq("id", shopId)
            .maybeSingle(),
          client
            .from("shop_live_status")
            .select("status, status_message, updated_at, expires_at")
            .eq("shop_id", shopId)
            .maybeSingle(),
          client
            .from("shop_business_hours")
            .select(
              "id, day_of_week, is_closed, opens_at, closes_at, closes_next_day, sort_order, note"
            )
            .eq("shop_id", shopId)
            .order("day_of_week", { ascending: true })
            .order("sort_order", { ascending: true }),
          client
            .from("shop_hours_exceptions")
            .select(
              "id, exception_date, is_closed, opens_at, closes_at, closes_next_day, sort_order, reason"
            )
            .eq("shop_id", shopId)
            .gte("exception_date", yesterdayIso)
            .lte("exception_date", horizonIso)
            .order("exception_date", { ascending: true })
            .order("sort_order", { ascending: true }),
          client
            .from("shop_status_history")
            .select(
              "id, previous_status, new_status, previous_message, new_message, previous_expires_at, new_expires_at, changed_by, change_source, is_reset_to_auto, created_at"
            )
            .eq("shop_id", shopId)
            .order("created_at", { ascending: false })
            .limit(40),
        ]);

      if (shopRes.error) {
        return {
          status: "error",
          errorMessage: "Unable to load shop live status right now.",
        };
      }
      if (!shopRes.data) return { status: "not_found" };

      const shop = shopRes.data as {
        id: string;
        name: string;
        slug: string;
        shop_type: Enums<"shop_type">;
        publication_status: Enums<"publication_status">;
        verification_status: Enums<"verification_status">;
        schedule_updated_at: string | null;
      };

      const rawLive = liveRes.data as {
        status: Enums<"operational_status">;
        status_message: string | null;
        updated_at: string;
        expires_at: string | null;
      } | null;

      const liveStatus: PublicLiveStatusRow | null = rawLive
        ? {
            status: rawLive.status,
            statusMessage: rawLive.status_message,
            updatedAt: rawLive.updated_at,
            expiresAt: rawLive.expires_at,
          }
        : null;

      const businessHours: PublicBusinessHourRow[] = (
        (hoursRes.data ?? []) as Array<{
          id: string;
          day_of_week: number;
          is_closed: boolean;
          opens_at: string | null;
          closes_at: string | null;
          closes_next_day: boolean;
          sort_order: number;
          note: string | null;
        }>
      ).map((h) => ({
        id: h.id,
        dayOfWeek: h.day_of_week,
        isClosed: h.is_closed,
        opensAt: h.opens_at,
        closesAt: h.closes_at,
        closesNextDay: h.closes_next_day,
        sortOrder: h.sort_order,
        note: h.note,
      }));

      const exceptions: PublicHoursExceptionRow[] = (
        (exceptionsRes.data ?? []) as Array<{
          id: string;
          exception_date: string;
          is_closed: boolean;
          opens_at: string | null;
          closes_at: string | null;
          closes_next_day: boolean;
          sort_order: number;
          reason: string | null;
        }>
      ).map((e) => ({
        id: e.id,
        exceptionDate: e.exception_date,
        isClosed: e.is_closed,
        opensAt: e.opens_at,
        closesAt: e.closes_at,
        closesNextDay: e.closes_next_day,
        sortOrder: e.sort_order,
        reason: e.reason,
      }));

      const effectiveStatus = resolveEffectiveShopStatus({
        liveStatus,
        businessHours,
        exceptions,
        now,
      });

      const rawHistory = (historyRes.data ?? []) as Array<{
        id: string;
        previous_status: Enums<"operational_status"> | null;
        new_status: Enums<"operational_status">;
        previous_message: string | null;
        new_message: string | null;
        previous_expires_at: string | null;
        new_expires_at: string | null;
        changed_by: string | null;
        change_source: string;
        is_reset_to_auto: boolean;
        created_at: string;
      }>;

      // Resolve editor display names via caller's RLS-scoped profiles access (never service_role).
      const actorIds = Array.from(
        new Set(
          rawHistory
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

      const history: StatusHistoryEntry[] = rawHistory.map((h) => {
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
          previousStatus: h.previous_status,
          newStatus: h.new_status,
          previousMessage: h.previous_message,
          newMessage: h.new_message,
          previousExpiresAt: h.previous_expires_at,
          newExpiresAt: h.new_expires_at,
          changedByName,
          changeSource: h.change_source,
          isResetToAuto: h.is_reset_to_auto,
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
            publicationStatus: shop.publication_status,
            verificationStatus: shop.verification_status,
            scheduleUpdatedAt: shop.schedule_updated_at,
          },
          liveStatus,
          effectiveStatus,
          history,
          evaluatedAtIso: now.toISOString(),
          todayIso: localNow.dateIso,
        },
      };
    } catch {
      return {
        status: "error",
        errorMessage: "Unable to connect to load live status information.",
      };
    }
  }
);
