import "server-only";
import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { canManageShop } from "@/features/authorization/permissions";
import { getAuthorizedImageUrls } from "@/features/media/lib/authorized-url";
import {
  formatDbTime12h,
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
import type { Enums } from "@/types/database.generated";

const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export interface ShopkeeperShopSummary {
  shopId: string;
  assignmentId: string;
  assignmentRole: Enums<"assignment_role">;
  name: string;
  slug: string;
  shortDescription: string | null;
  shopType: Enums<"shop_type">;
  catalogMode: Enums<"catalog_mode">;
  publicationStatus: Enums<"publication_status">;
  verificationStatus: Enums<"verification_status">;
  categoryNames: string[];
  locationLabel: string | null;
  coverImageUrl: string | null;
  coverImageAlt: string | null;
  effectiveStatus: EffectiveShopStatus;
}

export interface ShopkeeperMediaItem {
  id: string;
  storagePath: string;
  signedUrl: string | null;
  altText: string;
  isCover: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface ShopkeeperCatalogPreviewItem {
  id: string;
  name: string;
  categoryName: string;
  price: number | null;
  currency: string;
  unit: string | null;
  availabilityStatus: Enums<"availability_status">;
  dietaryType: Enums<"dietary_type"> | null;
  isActive: boolean;
}

export interface ShopkeeperAnnouncementPreview {
  id: string;
  title: string;
  content: string;
  announcementType: Enums<"announcement_type">;
  publicationStatus: Enums<"publication_status">;
  startsAt: string;
  expiresAt: string | null;
}

export interface ShopkeeperShopDetail extends ShopkeeperShopSummary {
  description: string | null;
  campusZoneName: string | null;
  locationDescription: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  contactNote: string | null;
  priceRange: Enums<"price_range"> | null;
  updatedAt: string;
  metrics: {
    totalItems: number;
    availableItems: number;
    unavailableItems: number;
    lowStockItems: number;
    categoryCount: number;
    photoCount: number;
    activeAnnouncementCount: number;
  };
  catalogCategories: Array<{
    id: string;
    name: string;
    itemCount: number;
    isActive: boolean;
  }>;
  catalogPreview: ShopkeeperCatalogPreviewItem[];
  todaySessions: Array<{
    label: string;
    note: string | null;
    isClosed: boolean;
  }>;
  liveStatusUpdatedAt: string | null;
  announcements: ShopkeeperAnnouncementPreview[];
  media: ShopkeeperMediaItem[];
}

/**
 * Loads all actively assigned, non-archived shops for the authenticated
 * shopkeeper using the caller's request-scoped Supabase client under RLS.
 */
export const getShopkeeperAssignedShopsOverview = cache(
  async (): Promise<
    | { status: "unauthorized" }
    | { status: "ok"; shops: ShopkeeperShopSummary[] }
    | { status: "error"; errorMessage: string }
  > => {
    const user = await getCurrentUser();
    if (!user || serverEnv.AUTHORIZATION_CONTEXT_READY !== "true") {
      return { status: "unauthorized" };
    }
    const context = await getCurrentAuthorizationContext();
    if (
      !context ||
      context.account_status !== "active" ||
      context.role !== "shopkeeper"
    ) {
      return { status: "unauthorized" };
    }

    const activeIds = context.assignments
      .filter((a) => a.publication_status !== "archived")
      .map((a) => a.shop_id);

    if (activeIds.length === 0) {
      return { status: "ok", shops: [] };
    }

    try {
      const client = await createSupabaseServerClient();
      const localNow = getCampusLocalNow();
      const yesterdayIso = shiftCampusDateIso(localNow.dateIso, -1);

      const [assignmentsRes, hoursRes, exceptionsRes, liveRes, mediaRes] =
        await Promise.all([
          client
            .from("shopkeeper_assignments")
            .select(
              "id, shop_id, assignment_role, shops(id, name, slug, short_description, shop_type, catalog_mode, publication_status, verification_status, location_description, campus_zones(name), shop_category_assignments(is_primary, shop_categories(name, is_active)))"
            )
            .eq("user_id", user.id)
            .eq("assignment_status", "active")
            .in("shop_id", activeIds)
            .order("created_at", { ascending: true }),
          client
            .from("shop_business_hours")
            .select(
              "id, shop_id, day_of_week, is_closed, opens_at, closes_at, closes_next_day, sort_order, note"
            )
            .in("shop_id", activeIds),
          client
            .from("shop_hours_exceptions")
            .select(
              "id, shop_id, exception_date, is_closed, opens_at, closes_at, closes_next_day, sort_order, reason"
            )
            .in("shop_id", activeIds)
            .gte("exception_date", yesterdayIso)
            .lte("exception_date", localNow.dateIso),
          client
            .from("shop_live_status")
            .select("shop_id, status, status_message, updated_at, expires_at")
            .in("shop_id", activeIds),
          client
            .from("shop_media")
            .select("shop_id, storage_path, alt_text, is_cover, sort_order")
            .in("shop_id", activeIds)
            .order("is_cover", { ascending: false })
            .order("sort_order", { ascending: true }),
        ]);

      if (assignmentsRes.error) {
        return {
          status: "error",
          errorMessage:
            "We could not load your assigned shops right now. Please refresh or try again.",
        };
      }

      type RawAsgn = {
        id: string;
        shop_id: string;
        assignment_role: Enums<"assignment_role">;
        shops: {
          id: string;
          name: string;
          slug: string;
          short_description: string | null;
          shop_type: Enums<"shop_type">;
          catalog_mode: Enums<"catalog_mode">;
          publication_status: Enums<"publication_status">;
          verification_status: Enums<"verification_status">;
          location_description: string | null;
          campus_zones: { name: string } | null;
          shop_category_assignments: Array<{
            is_primary: boolean;
            shop_categories: { name: string; is_active: boolean } | null;
          }> | null;
        } | null;
      };

      const rawAssignments = (
        (assignmentsRes.data ?? []) as unknown as RawAsgn[]
      ).filter(
        (row) => row.shops && row.shops.publication_status !== "archived"
      );

      // Group hours, exceptions, live status, and cover media by shop_id
      const hoursByShop = new Map<string, PublicBusinessHourRow[]>();
      for (const h of (hoursRes.data ?? []) as Array<{
        id: string;
        shop_id: string;
        day_of_week: number;
        is_closed: boolean;
        opens_at: string | null;
        closes_at: string | null;
        closes_next_day: boolean;
        sort_order: number;
        note: string | null;
      }>) {
        const list = hoursByShop.get(h.shop_id) ?? [];
        list.push({
          id: h.id,
          dayOfWeek: h.day_of_week,
          isClosed: h.is_closed,
          opensAt: h.opens_at,
          closesAt: h.closes_at,
          closesNextDay: h.closes_next_day,
          sortOrder: h.sort_order,
          note: h.note,
        });
        hoursByShop.set(h.shop_id, list);
      }

      const exceptionsByShop = new Map<string, PublicHoursExceptionRow[]>();
      for (const e of (exceptionsRes.data ?? []) as Array<{
        id: string;
        shop_id: string;
        exception_date: string;
        is_closed: boolean;
        opens_at: string | null;
        closes_at: string | null;
        closes_next_day: boolean;
        sort_order: number;
        reason: string | null;
      }>) {
        const list = exceptionsByShop.get(e.shop_id) ?? [];
        list.push({
          id: e.id,
          exceptionDate: e.exception_date,
          isClosed: e.is_closed,
          opensAt: e.opens_at,
          closesAt: e.closes_at,
          closesNextDay: e.closes_next_day,
          sortOrder: e.sort_order,
          reason: e.reason,
        });
        exceptionsByShop.set(e.shop_id, list);
      }

      const liveByShop = new Map<string, PublicLiveStatusRow>();
      for (const l of (liveRes.data ?? []) as Array<{
        shop_id: string;
        status: Enums<"operational_status">;
        status_message: string | null;
        updated_at: string;
        expires_at: string | null;
      }>) {
        liveByShop.set(l.shop_id, {
          status: l.status,
          statusMessage: l.status_message,
          updatedAt: l.updated_at,
          expiresAt: l.expires_at,
        });
      }

      const coverByShop = new Map<
        string,
        { storagePath: string; altText: string }
      >();
      for (const m of (mediaRes.data ?? []) as Array<{
        shop_id: string;
        storage_path: string;
        alt_text: string | null;
      }>) {
        if (!coverByShop.has(m.shop_id)) {
          coverByShop.set(m.shop_id, {
            storagePath: m.storage_path,
            altText: m.alt_text?.trim() || "Shop cover photograph",
          });
        }
      }

      const signedUrls = await getAuthorizedImageUrls(
        Array.from(coverByShop.values()).map((c) => c.storagePath)
      );

      const shops: ShopkeeperShopSummary[] = rawAssignments.map((row) => {
        const s = row.shops!;
        const categoryNames = (s.shop_category_assignments ?? [])
          .filter((a) => a.shop_categories?.is_active)
          .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
          .map((a) => a.shop_categories!.name);
        const locationLabel =
          [s.campus_zones?.name, s.location_description?.trim()]
            .filter(Boolean)
            .join(" · ") || null;
        const cover = coverByShop.get(s.id);
        const coverImageUrl = cover
          ? (signedUrls.get(cover.storagePath)?.url ?? null)
          : null;

        const effectiveStatus = resolveEffectiveShopStatus({
          liveStatus: liveByShop.get(s.id) ?? null,
          businessHours: hoursByShop.get(s.id) ?? [],
          exceptions: exceptionsByShop.get(s.id) ?? [],
        });

        return {
          shopId: s.id,
          assignmentId: row.id,
          assignmentRole: row.assignment_role,
          name: s.name,
          slug: s.slug,
          shortDescription: s.short_description,
          shopType: s.shop_type,
          catalogMode: s.catalog_mode,
          publicationStatus: s.publication_status,
          verificationStatus: s.verification_status,
          categoryNames,
          locationLabel,
          coverImageUrl,
          coverImageAlt: cover?.altText ?? `${s.name} cover`,
          effectiveStatus,
        };
      });

      return { status: "ok", shops };
    } catch {
      return {
        status: "error",
        errorMessage: "Unable to connect to load your assigned shops.",
      };
    }
  }
);

/**
 * Loads full read-only dashboard data for a single authorized assigned shop.
 * Independently verifies `canManageShop(context, shopId)` on every call.
 */
export const getShopkeeperShopDashboardDetail = cache(
  async (
    shopId: string
  ): Promise<
    | { status: "unauthorized" }
    | { status: "not_found" }
    | { status: "ok"; shop: ShopkeeperShopDetail }
    | { status: "error"; errorMessage: string }
  > => {
    if (!UUID_PATTERN.test(shopId)) return { status: "unauthorized" };

    const user = await getCurrentUser();
    if (!user || serverEnv.AUTHORIZATION_CONTEXT_READY !== "true") {
      return { status: "unauthorized" };
    }
    const context = await getCurrentAuthorizationContext();
    if (!canManageShop(context, shopId)) {
      return { status: "unauthorized" };
    }

    try {
      const client = await createSupabaseServerClient();
      const localNow = getCampusLocalNow();
      const yesterdayIso = shiftCampusDateIso(localNow.dateIso, -1);

      const [
        asgnRes,
        shopRes,
        catRes,
        itemsRes,
        hoursRes,
        exceptionsRes,
        liveRes,
        announcementsRes,
        mediaRes,
      ] = await Promise.all([
        client
          .from("shopkeeper_assignments")
          .select("id, assignment_role")
          .eq("user_id", user.id)
          .eq("shop_id", shopId)
          .eq("assignment_status", "active")
          .maybeSingle(),
        client
          .from("shops")
          .select(
            "id, name, slug, short_description, description, shop_type, catalog_mode, publication_status, verification_status, location_description, contact_phone, contact_email, contact_note, price_range, updated_at, campus_zones(name), shop_category_assignments(is_primary, shop_categories(name, is_active))"
          )
          .eq("id", shopId)
          .neq("publication_status", "archived")
          .maybeSingle(),
        client
          .from("catalog_categories")
          .select("id, name, is_active, sort_order")
          .eq("shop_id", shopId)
          .order("sort_order", { ascending: true }),
        client
          .from("catalog_items")
          .select(
            "id, catalog_category_id, name, price, currency, unit, availability_status, dietary_type, is_active, sort_order"
          )
          .eq("shop_id", shopId)
          .order("sort_order", { ascending: true })
          .limit(300),
        client
          .from("shop_business_hours")
          .select(
            "id, day_of_week, is_closed, opens_at, closes_at, closes_next_day, sort_order, note"
          )
          .eq("shop_id", shopId)
          .order("sort_order", { ascending: true }),
        client
          .from("shop_hours_exceptions")
          .select(
            "id, exception_date, is_closed, opens_at, closes_at, closes_next_day, sort_order, reason"
          )
          .eq("shop_id", shopId)
          .gte("exception_date", yesterdayIso)
          .lte("exception_date", localNow.dateIso)
          .order("sort_order", { ascending: true }),
        client
          .from("shop_live_status")
          .select("status, status_message, updated_at, expires_at")
          .eq("shop_id", shopId)
          .maybeSingle(),
        client
          .from("shop_announcements")
          .select(
            "id, title, content, announcement_type, publication_status, starts_at, expires_at"
          )
          .eq("shop_id", shopId)
          .order("starts_at", { ascending: false })
          .limit(20),
        client
          .from("shop_media")
          .select("id, storage_path, alt_text, is_cover, sort_order, created_at")
          .eq("shop_id", shopId)
          .order("is_cover", { ascending: false })
          .order("sort_order", { ascending: true })
          .limit(50),
      ]);

      if (shopRes.error) {
        return {
          status: "error",
          errorMessage: "We could not load this shop's dashboard data right now.",
        };
      }
      if (!shopRes.data) return { status: "not_found" };

      type RawShop = {
        id: string;
        name: string;
        slug: string;
        short_description: string | null;
        description: string | null;
        shop_type: Enums<"shop_type">;
        catalog_mode: Enums<"catalog_mode">;
        publication_status: Enums<"publication_status">;
        verification_status: Enums<"verification_status">;
        location_description: string | null;
        contact_phone: string | null;
        contact_email: string | null;
        contact_note: string | null;
        price_range: Enums<"price_range"> | null;
        updated_at: string;
        campus_zones: { name: string } | null;
        shop_category_assignments: Array<{
          is_primary: boolean;
          shop_categories: { name: string; is_active: boolean } | null;
        }> | null;
      };

      const s = shopRes.data as unknown as RawShop;
      const asgn = asgnRes.data as {
        id: string;
        assignment_role: Enums<"assignment_role">;
      } | null;

      const rawCats = (catRes.data ?? []) as Array<{
        id: string;
        name: string;
        is_active: boolean;
      }>;
      const catNameMap = new Map(rawCats.map((c) => [c.id, c.name]));

      const rawItems = (itemsRes.data ?? []) as Array<{
        id: string;
        catalog_category_id: string;
        name: string;
        price: number | null;
        currency: string;
        unit: string | null;
        availability_status: Enums<"availability_status">;
        dietary_type: Enums<"dietary_type"> | null;
        is_active: boolean;
      }>;

      const itemCountByCat = new Map<string, number>();
      let availableItems = 0;
      let unavailableItems = 0;
      let lowStockItems = 0;

      for (const item of rawItems) {
        itemCountByCat.set(
          item.catalog_category_id,
          (itemCountByCat.get(item.catalog_category_id) ?? 0) + 1
        );
        if (
          !item.is_active ||
          item.availability_status === "out_of_stock" ||
          item.availability_status === "temporarily_unavailable"
        ) {
          unavailableItems += 1;
        } else if (item.availability_status === "low_stock") {
          lowStockItems += 1;
          availableItems += 1;
        } else if (item.availability_status === "available") {
          availableItems += 1;
        }
      }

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
      });

      // Build today's operating sessions summary (exceptions override regular hours)
      const todayExceptions = exceptions.filter(
        (e) => e.exceptionDate === localNow.dateIso
      );
      const todaySessions =
        todayExceptions.length > 0
          ? todayExceptions.map((e) => ({
              label: e.isClosed
                ? "Closed today (special hours)"
                : `${formatDbTime12h(e.opensAt)} – ${formatDbTime12h(e.closesAt)}${e.closesNextDay ? " (+1 day)" : ""}`,
              note: e.reason,
              isClosed: e.isClosed,
            }))
          : businessHours
              .filter((h) => h.dayOfWeek === localNow.dayOfWeek)
              .map((h) => ({
                label: h.isClosed
                  ? "Closed today"
                  : `${formatDbTime12h(h.opensAt)} – ${formatDbTime12h(h.closesAt)}${h.closesNextDay ? " (+1 day)" : ""}`,
                note: h.note,
                isClosed: h.isClosed,
              }));

      const rawMedia = (mediaRes.data ?? []) as Array<{
        id: string;
        storage_path: string;
        alt_text: string | null;
        is_cover: boolean;
        sort_order: number;
        created_at: string;
      }>;
      const signedMap = await getAuthorizedImageUrls(
        rawMedia.map((m) => m.storage_path)
      );
      const media: ShopkeeperMediaItem[] = rawMedia.map((m) => ({
        id: m.id,
        storagePath: m.storage_path,
        signedUrl: signedMap.get(m.storage_path)?.url ?? null,
        altText: m.alt_text?.trim() || `${s.name} photograph`,
        isCover: m.is_cover,
        sortOrder: m.sort_order,
        createdAt: m.created_at,
      }));
      const coverItem = media.find((m) => m.isCover) ?? media[0] ?? null;

      const nowMs = Date.now();
      const announcements: ShopkeeperAnnouncementPreview[] = (
        (announcementsRes.data ?? []) as Array<{
          id: string;
          title: string;
          content: string;
          announcement_type: Enums<"announcement_type">;
          publication_status: Enums<"publication_status">;
          starts_at: string;
          expires_at: string | null;
        }>
      ).map((a) => ({
        id: a.id,
        title: a.title,
        content: a.content,
        announcementType: a.announcement_type,
        publicationStatus: a.publication_status,
        startsAt: a.starts_at,
        expiresAt: a.expires_at,
      }));

      const activeAnnouncementCount = announcements.filter(
        (a) =>
          a.publicationStatus === "published" &&
          new Date(a.startsAt).getTime() <= nowMs &&
          (!a.expiresAt || new Date(a.expiresAt).getTime() > nowMs)
      ).length;

      const categoryNames = (s.shop_category_assignments ?? [])
        .filter((a) => a.shop_categories?.is_active)
        .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
        .map((a) => a.shop_categories!.name);

      const locationLabel =
        [s.campus_zones?.name, s.location_description?.trim()]
          .filter(Boolean)
          .join(" · ") || null;

      return {
        status: "ok",
        shop: {
          shopId: s.id,
          assignmentId: asgn?.id ?? "",
          assignmentRole: asgn?.assignment_role ?? "editor",
          name: s.name,
          slug: s.slug,
          shortDescription: s.short_description,
          description: s.description,
          shopType: s.shop_type,
          catalogMode: s.catalog_mode,
          publicationStatus: s.publication_status,
          verificationStatus: s.verification_status,
          categoryNames,
          campusZoneName: s.campus_zones?.name ?? null,
          locationDescription: s.location_description,
          locationLabel,
          contactPhone: s.contact_phone,
          contactEmail: s.contact_email,
          contactNote: s.contact_note,
          priceRange: s.price_range,
          updatedAt: s.updated_at,
          coverImageUrl: coverItem?.signedUrl ?? null,
          coverImageAlt: coverItem?.altText ?? `${s.name} cover`,
          effectiveStatus,
          metrics: {
            totalItems: rawItems.length,
            availableItems,
            unavailableItems,
            lowStockItems,
            categoryCount: rawCats.length,
            photoCount: media.length,
            activeAnnouncementCount,
          },
          catalogCategories: rawCats.map((c) => ({
            id: c.id,
            name: c.name,
            itemCount: itemCountByCat.get(c.id) ?? 0,
            isActive: c.is_active,
          })),
          catalogPreview: rawItems.slice(0, 8).map((item) => ({
            id: item.id,
            name: item.name,
            categoryName:
              catNameMap.get(item.catalog_category_id) ?? "Uncategorized",
            price: item.price,
            currency: item.currency,
            unit: item.unit,
            availabilityStatus: item.availability_status,
            dietaryType: item.dietary_type,
            isActive: item.is_active,
          })),
          todaySessions,
          liveStatusUpdatedAt: liveStatus?.updatedAt ?? null,
          announcements: announcements.slice(0, 5),
          media,
        },
      };
    } catch {
      return {
        status: "error",
        errorMessage: "Unable to connect to load this shop's details.",
      };
    }
  }
);
