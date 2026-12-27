import "server-only";
import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { canManageShop } from "@/features/authorization/permissions";
import { serverEnv } from "@/lib/env.server";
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
import type { Enums } from "@/types/database.generated";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface HoursWorkspaceData {
  shop: {
    id: string;
    name: string;
    slug: string;
    shopType: Enums<"shop_type">;
    publicationStatus: Enums<"publication_status">;
    verificationStatus: Enums<"verification_status">;
    scheduleUpdatedAt: string | null;
  };
  businessHours: PublicBusinessHourRow[];
  exceptions: PublicHoursExceptionRow[];
  liveStatus: PublicLiveStatusRow | null;
  effectiveStatus: EffectiveShopStatus;
  campusTodayIso: string;
  campusDayOfWeek: number;
}

/**
 * Loads the RLS-enforced opening hours & special schedule workspace for an
 * authorized shopkeeper or administrator. Never uses service_role.
 */
export const getShopHoursWorkspace = cache(
  async (
    shopId: string
  ): Promise<
    | { status: "unauthorized" }
    | { status: "not_found" }
    | { status: "error"; errorMessage: string }
    | { status: "ok"; data: HoursWorkspaceData }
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
      !canManageShop(context, shopId, "hours:manage-assigned")
    ) {
      return { status: "unauthorized" };
    }

    try {
      const client = await createSupabaseServerClient();
      const now = new Date();
      const local = getCampusLocalNow(now);
      const historyFloorIso = shiftCampusDateIso(local.dateIso, -7);

      const [shopRes, hoursRes, exceptionsRes, liveRes] = await Promise.all([
        client
          .from("shops")
          .select(
            "id, name, slug, shop_type, publication_status, verification_status, schedule_updated_at"
          )
          .eq("id", shopId)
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
          .gte("exception_date", historyFloorIso)
          .order("exception_date", { ascending: true })
          .order("sort_order", { ascending: true })
          .limit(300),
        client
          .from("shop_live_status")
          .select("status, status_message, updated_at, expires_at")
          .eq("shop_id", shopId)
          .maybeSingle(),
      ]);

      if (
        shopRes.error ||
        hoursRes.error ||
        exceptionsRes.error ||
        liveRes.error
      ) {
        return {
          status: "error",
          errorMessage: "We could not load this shop's opening hours right now.",
        };
      }
      if (!shopRes.data) return { status: "not_found" };

      const shopRow = shopRes.data as {
        id: string;
        name: string;
        slug: string;
        shop_type: Enums<"shop_type">;
        publication_status: Enums<"publication_status">;
        verification_status: Enums<"verification_status">;
        schedule_updated_at: string | null;
      };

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
      ).map((r) => ({
        id: r.id,
        dayOfWeek: r.day_of_week,
        isClosed: r.is_closed,
        opensAt: r.opens_at,
        closesAt: r.closes_at,
        closesNextDay: r.closes_next_day,
        sortOrder: r.sort_order,
        note: r.note,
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
      ).map((r) => ({
        id: r.id,
        exceptionDate: r.exception_date,
        isClosed: r.is_closed,
        opensAt: r.opens_at,
        closesAt: r.closes_at,
        closesNextDay: r.closes_next_day,
        sortOrder: r.sort_order,
        reason: r.reason,
      }));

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

      const effectiveStatus = resolveEffectiveShopStatus({
        liveStatus,
        businessHours,
        exceptions,
        now,
      });

      return {
        status: "ok",
        data: {
          shop: {
            id: shopRow.id,
            name: shopRow.name,
            slug: shopRow.slug,
            shopType: shopRow.shop_type,
            publicationStatus: shopRow.publication_status,
            verificationStatus: shopRow.verification_status,
            scheduleUpdatedAt: shopRow.schedule_updated_at,
          },
          businessHours,
          exceptions,
          liveStatus,
          effectiveStatus,
          campusTodayIso: local.dateIso,
          campusDayOfWeek: local.dayOfWeek,
        },
      };
    } catch {
      return {
        status: "error",
        errorMessage: "Unable to connect to load opening hours right now.",
      };
    }
  }
);
