import "server-only";
import { cache } from "react";
import { getCurrentUser } from "@/features/auth/lib/server";
import { canManageShop } from "@/features/authorization/permissions";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { getAuthorizedImageUrls } from "@/features/media/lib/authorized-url";
import {
  getCampusLocalNow,
  resolveEffectiveShopStatus,
} from "@/features/shops/lib/effective-status";
import type {
  EffectiveShopStatus,
  PublicBusinessHourRow,
  PublicHoursExceptionRow,
  PublicLiveStatusRow,
} from "@/features/shops/types/public-shop";
import { getSupabasePublicConfigStatus } from "@/lib/env";
import { serverEnv } from "@/lib/env.server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Enums } from "@/types/database.generated";
import {
  computePromotionalItemPrice,
  deriveAnnouncementLifecyclePhase,
  formatOfferHeadlineBadge,
  type AnnouncementCategory,
  type AnnouncementLifecyclePhase,
  type DiscountType,
} from "./announcements-validation";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface WorkspaceLinkableItem {
  id: string;
  name: string;
  categoryName: string;
  price: number | null;
  originalPrice: number | null;
  currency: string;
  unit: string | null;
  availabilityStatus: Enums<"availability_status">;
  isActive: boolean;
}

export interface WorkspaceAnnouncementLinkedItem {
  itemId: string;
  name: string;
  price: number | null;
  originalPrice: number | null;
  promoPrice: number | null;
  computedPromoPrice: number | null;
  savingsAmount: number | null;
  savingsPercent: number | null;
  availabilityStatus: Enums<"availability_status">;
  isActive: boolean;
}

export interface WorkspaceAnnouncement {
  id: string;
  shopId: string;
  title: string;
  content: string;
  announcementType: Enums<"announcement_type">;
  category: AnnouncementCategory;
  publicationStatus: Enums<"publication_status">;
  lifecyclePhase: AnnouncementLifecyclePhase;
  isPinned: boolean;
  showUpcomingPublicly: boolean;
  discountType: DiscountType | null;
  discountValue: number | null;
  promoBadge: string | null;
  headlineBadge: string;
  imageStoragePath: string | null;
  imageAltText: string | null;
  imageSignedUrl: string | null;
  startsAt: string;
  expiresAt: string | null;
  publishedAt: string | null;
  moderationNote: string | null;
  moderatedAt: string | null;
  createdAt: string;
  updatedAt: string;
  linkedItems: WorkspaceAnnouncementLinkedItem[];
}

export interface ShopAnnouncementsWorkspaceData {
  shop: {
    id: string;
    name: string;
    slug: string;
    shopType: Enums<"shop_type">;
    catalogMode: Enums<"catalog_mode">;
    publicationStatus: Enums<"publication_status">;
    verificationStatus: Enums<"verification_status">;
  };
  announcements: WorkspaceAnnouncement[];
  linkableItems: WorkspaceLinkableItem[];
  counts: {
    activeAnnouncements: number;
    scheduledAnnouncements: number;
    activeOffers: number;
    upcomingOffers: number;
    expiredOffers: number;
    drafts: number;
    archived: number;
  };
  todayIso: string;
  evaluatedAtIso: string;
}

export type ShopAnnouncementsWorkspaceResult =
  | { status: "unauthorized" }
  | { status: "not_found" }
  | { status: "error"; errorMessage: string }
  | { status: "ok"; data: ShopAnnouncementsWorkspaceData };

export const getShopAnnouncementsWorkspace = cache(
  async (shopId: string): Promise<ShopAnnouncementsWorkspaceResult> => {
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
      !canManageShop(context, shopId, "announcements:manage-assigned")
    ) {
      return { status: "unauthorized" };
    }

    try {
      const client = await createSupabaseServerClient();
      const now = new Date();
      const localNow = getCampusLocalNow(now);

      const [shopRes, annRes, linkRes, catsRes, itemsRes] = await Promise.all([
        client
          .from("shops")
          .select(
            "id, name, slug, shop_type, catalog_mode, publication_status, verification_status"
          )
          .eq("id", shopId)
          .maybeSingle(),
        client
          .from("shop_announcements")
          .select(
            "id, shop_id, title, content, announcement_type, category, publication_status, is_pinned, show_upcoming_publicly, discount_type, discount_value, promo_badge, image_storage_path, image_alt_text, starts_at, expires_at, published_at, moderation_note, moderated_at, created_at, updated_at"
          )
          .eq("shop_id", shopId)
          .order("is_pinned", { ascending: false })
          .order("updated_at", { ascending: false })
          .limit(200),
        client
          .from("shop_announcement_items")
          .select("announcement_id, catalog_item_id, promo_price")
          .eq("shop_id", shopId),
        client
          .from("catalog_categories")
          .select("id, name")
          .eq("shop_id", shopId),
        client
          .from("catalog_items")
          .select(
            "id, catalog_category_id, name, price, original_price, currency, unit, availability_status, is_active, is_archived"
          )
          .eq("shop_id", shopId)
          .eq("is_archived", false)
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true })
          .limit(300),
      ]);

      if (
        shopRes.error ||
        annRes.error ||
        linkRes.error ||
        catsRes.error ||
        itemsRes.error
      ) {
        return {
          status: "error",
          errorMessage: "Unable to load announcements and offers right now.",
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

      const catMap = new Map(
        ((catsRes.data ?? []) as Array<{ id: string; name: string }>).map(
          (c) => [c.id, c.name]
        )
      );

      const linkableItems: WorkspaceLinkableItem[] = (
        (itemsRes.data ?? []) as Array<{
          id: string;
          catalog_category_id: string;
          name: string;
          price: number | null;
          original_price: number | null;
          currency: string;
          unit: string | null;
          availability_status: Enums<"availability_status">;
          is_active: boolean;
        }>
      ).map((i) => ({
        id: i.id,
        name: i.name,
        categoryName: catMap.get(i.catalog_category_id) ?? "Uncategorized",
        price: i.price,
        originalPrice: i.original_price,
        currency: i.currency || "INR",
        unit: i.unit,
        availabilityStatus: i.availability_status,
        isActive: i.is_active,
      }));
      const itemMap = new Map(linkableItems.map((i) => [i.id, i]));

      const rawLinks = (linkRes.data ?? []) as Array<{
        announcement_id: string;
        catalog_item_id: string;
        promo_price: number | null;
      }>;
      const linksByAnn = new Map<
        string,
        Array<{ catalog_item_id: string; promo_price: number | null }>
      >();
      for (const l of rawLinks) {
        const list = linksByAnn.get(l.announcement_id) ?? [];
        list.push(l);
        linksByAnn.set(l.announcement_id, list);
      }

      const rawAnns = (annRes.data ?? []) as Array<{
        id: string;
        shop_id: string;
        title: string;
        content: string;
        announcement_type: Enums<"announcement_type">;
        category: AnnouncementCategory;
        publication_status: Enums<"publication_status">;
        is_pinned: boolean;
        show_upcoming_publicly: boolean;
        discount_type: DiscountType | null;
        discount_value: number | null;
        promo_badge: string | null;
        image_storage_path: string | null;
        image_alt_text: string | null;
        starts_at: string;
        expires_at: string | null;
        published_at: string | null;
        moderation_note: string | null;
        moderated_at: string | null;
        created_at: string;
        updated_at: string;
      }>;

      const imagePaths = rawAnns
        .map((a) => a.image_storage_path)
        .filter((p): p is string => Boolean(p));
      const signedMap = await getAuthorizedImageUrls(imagePaths);

      let activeAnnouncements = 0;
      let scheduledAnnouncements = 0;
      let activeOffers = 0;
      let upcomingOffers = 0;
      let expiredOffers = 0;
      let drafts = 0;
      let archived = 0;

      const announcements: WorkspaceAnnouncement[] = rawAnns.map((a) => {
        const phase = deriveAnnouncementLifecyclePhase(
          {
            publicationStatus: a.publication_status,
            startsAt: a.starts_at,
            expiresAt: a.expires_at,
          },
          now
        );

        if (phase === "draft") drafts += 1;
        else if (phase === "archived") archived += 1;
        else if (a.announcement_type === "offer") {
          if (phase === "active") activeOffers += 1;
          else if (phase === "scheduled") upcomingOffers += 1;
          else if (phase === "expired") expiredOffers += 1;
        } else {
          if (phase === "active") activeAnnouncements += 1;
          else if (phase === "scheduled") scheduledAnnouncements += 1;
        }

        const linkedItems: WorkspaceAnnouncementLinkedItem[] = (
          linksByAnn.get(a.id) ?? []
        )
          .map((lnk) => {
            const it = itemMap.get(lnk.catalog_item_id);
            if (!it) return null;
            const baseRegular = it.originalPrice ?? it.price;
            const calc =
              a.announcement_type === "offer" && a.discount_type
                ? computePromotionalItemPrice({
                    baseRegularPrice: baseRegular,
                    discountType: a.discount_type,
                    discountValue: a.discount_value,
                    itemPromoPrice: lnk.promo_price,
                  })
                : null;
            return {
              itemId: it.id,
              name: it.name,
              price: it.price,
              originalPrice: it.originalPrice,
              promoPrice: lnk.promo_price,
              computedPromoPrice: calc?.ok ? calc.promoPrice : null,
              savingsAmount: calc?.ok ? calc.savingsAmount : null,
              savingsPercent: calc?.ok ? calc.savingsPercent : null,
              availabilityStatus: it.availabilityStatus,
              isActive: it.isActive,
            };
          })
          .filter((x): x is WorkspaceAnnouncementLinkedItem => x !== null);

        return {
          id: a.id,
          shopId: a.shop_id,
          title: a.title,
          content: a.content,
          announcementType: a.announcement_type,
          category: a.category,
          publicationStatus: a.publication_status,
          lifecyclePhase: phase,
          isPinned: a.is_pinned,
          showUpcomingPublicly: a.show_upcoming_publicly,
          discountType: a.discount_type,
          discountValue: a.discount_value,
          promoBadge: a.promo_badge,
          headlineBadge: formatOfferHeadlineBadge({
            category: a.category,
            discountType: a.discount_type,
            discountValue: a.discount_value,
            promoBadge: a.promo_badge,
          }),
          imageStoragePath: a.image_storage_path,
          imageAltText: a.image_alt_text,
          imageSignedUrl: a.image_storage_path
            ? (signedMap.get(a.image_storage_path)?.url ?? null)
            : null,
          startsAt: a.starts_at,
          expiresAt: a.expires_at,
          publishedAt: a.published_at,
          moderationNote: a.moderation_note,
          moderatedAt: a.moderated_at,
          createdAt: a.created_at,
          updatedAt: a.updated_at,
          linkedItems,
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
          announcements,
          linkableItems,
          counts: {
            activeAnnouncements,
            scheduledAnnouncements,
            activeOffers,
            upcomingOffers,
            expiredOffers,
            drafts,
            archived,
          },
          todayIso: localNow.dateIso,
          evaluatedAtIso: now.toISOString(),
        },
      };
    } catch {
      return {
        status: "error",
        errorMessage: "Unable to connect to load announcements.",
      };
    }
  }
);

export interface PublicAnnouncementLinkedItem {
  itemId: string;
  name: string;
  regularPrice: number | null;
  promoPrice: number | null;
  savingsAmount: number | null;
  savingsPercent: number | null;
  currency: string;
  unit: string | null;
  availabilityStatus: Enums<"availability_status">;
}

export interface PublicFeedAnnouncement {
  id: string;
  shopId: string;
  shopSlug: string;
  shopName: string;
  shopCategorySlugs: string[];
  shopEffectiveStatus: EffectiveShopStatus;
  title: string;
  content: string;
  announcementType: Enums<"announcement_type">;
  category: AnnouncementCategory;
  isUpcoming: boolean;
  isPinned: boolean;
  discountType: DiscountType | null;
  discountValue: number | null;
  headlineBadge: string;
  imageUrl: string | null;
  imageAltText: string | null;
  startsAt: string;
  expiresAt: string | null;
  linkedItems: PublicAnnouncementLinkedItem[];
}

export interface PublicAnnouncementsPageData {
  announcements: PublicFeedAnnouncement[];
  shops: Array<{ id: string; slug: string; name: string }>;
  categories: Array<{ id: string; slug: string; name: string }>;
  evaluatedAtIso: string;
}

/**
 * Loads all publicly visible active and upcoming-announced shop announcements & offers
 * strictly from published+verified shops (zero service_role, zero moderation/actor fields).
 */
export const getPublicAnnouncementsPageData = cache(
  async (): Promise<
    | { ok: true; data: PublicAnnouncementsPageData }
    | { ok: false; message: string }
  > => {
    const config = getSupabasePublicConfigStatus();
    if (!config.isReady) {
      return {
        ok: false,
        message: "Campus database connection is not configured yet.",
      };
    }

    try {
      const client = await createSupabaseServerClient();
      const now = new Date();
      const nowIso = now.toISOString();
      const local = getCampusLocalNow(now);

      const [shopsRes, catsRes, catLinksRes, annsRes] = await Promise.all([
        client
          .from("shops")
          .select("id, slug, name")
          .eq("publication_status", "published")
          .eq("verification_status", "verified")
          .order("name", { ascending: true })
          .limit(200),
        client
          .from("shop_categories")
          .select("id, slug, name")
          .eq("is_active", true)
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true }),
        client
          .from("shop_category_assignments")
          .select("shop_id, category_id"),
        client
          .from("shop_announcements")
          .select(
            "id, shop_id, title, content, announcement_type, category, publication_status, is_pinned, show_upcoming_publicly, discount_type, discount_value, promo_badge, image_storage_path, image_alt_text, starts_at, expires_at"
          )
          .eq("publication_status", "published")
          .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
          .order("starts_at", { ascending: false })
          .limit(150),
      ]);

      if (
        shopsRes.error ||
        catsRes.error ||
        catLinksRes.error ||
        annsRes.error
      ) {
        return {
          ok: false,
          message: "Unable to load campus announcements and offers right now.",
        };
      }

      const publicShops = (shopsRes.data ?? []) as Array<{
        id: string;
        slug: string;
        name: string;
      }>;
      const shopMap = new Map(publicShops.map((s) => [s.id, s]));

      const categories = (catsRes.data ?? []) as Array<{
        id: string;
        slug: string;
        name: string;
      }>;
      const catSlugById = new Map(categories.map((c) => [c.id, c.slug]));

      const catSlugsByShop = new Map<string, string[]>();
      for (const link of (catLinksRes.data ?? []) as Array<{
        shop_id: string;
        category_id: string;
      }>) {
        const slug = catSlugById.get(link.category_id);
        if (!slug) continue;
        const list = catSlugsByShop.get(link.shop_id) ?? [];
        list.push(slug);
        catSlugsByShop.set(link.shop_id, list);
      }

      const rawAnns = (
        (annsRes.data ?? []) as Array<{
          id: string;
          shop_id: string;
          title: string;
          content: string;
          announcement_type: Enums<"announcement_type">;
          category: AnnouncementCategory;
          publication_status: Enums<"publication_status">;
          is_pinned: boolean;
          show_upcoming_publicly: boolean;
          discount_type: DiscountType | null;
          discount_value: number | null;
          promo_badge: string | null;
          image_storage_path: string | null;
          image_alt_text: string | null;
          starts_at: string;
          expires_at: string | null;
        }>
      ).filter((a) => {
        if (!shopMap.has(a.shop_id)) return false;
        const phase = deriveAnnouncementLifecyclePhase(
          {
            publicationStatus: a.publication_status,
            startsAt: a.starts_at,
            expiresAt: a.expires_at,
          },
          now
        );
        return (
          phase === "active" ||
          (phase === "scheduled" && a.show_upcoming_publicly)
        );
      });

      if (rawAnns.length === 0) {
        return {
          ok: true,
          data: {
            announcements: [],
            shops: publicShops,
            categories,
            evaluatedAtIso: nowIso,
          },
        };
      }

      const annIds = rawAnns.map((a) => a.id);
      const activeShopIds = Array.from(new Set(rawAnns.map((a) => a.shop_id)));

      const [linksRes, hoursRes, excRes, liveRes] = await Promise.all([
        client
          .from("shop_announcement_items")
          .select("announcement_id, catalog_item_id, promo_price")
          .in("announcement_id", annIds),
        client
          .from("shop_business_hours")
          .select(
            "id, shop_id, day_of_week, is_closed, opens_at, closes_at, closes_next_day, sort_order, note"
          )
          .in("shop_id", activeShopIds),
        client
          .from("shop_hours_exceptions")
          .select(
            "id, shop_id, exception_date, is_closed, opens_at, closes_at, closes_next_day, sort_order, reason"
          )
          .in("shop_id", activeShopIds)
          .in("exception_date", [local.yesterdayDateIso, local.dateIso]),
        client
          .from("shop_live_status")
          .select("shop_id, status, status_message, updated_at, expires_at")
          .in("shop_id", activeShopIds)
          .or(`expires_at.is.null,expires_at.gt.${nowIso}`),
      ]);

      const rawLinks = (linksRes.data ?? []) as Array<{
        announcement_id: string;
        catalog_item_id: string;
        promo_price: number | null;
      }>;
      const linkedItemIds = Array.from(
        new Set(rawLinks.map((l) => l.catalog_item_id))
      );

      const itemMap = new Map<
        string,
        {
          id: string;
          name: string;
          price: number | null;
          original_price: number | null;
          currency: string;
          unit: string | null;
          availability_status: Enums<"availability_status">;
        }
      >();
      if (linkedItemIds.length > 0) {
        const itemsRes = await client
          .from("catalog_items")
          .select(
            "id, name, price, original_price, currency, unit, availability_status"
          )
          .in("id", linkedItemIds)
          .eq("is_active", true)
          .eq("is_archived", false);
        for (const it of (itemsRes.data ?? []) as Array<{
          id: string;
          name: string;
          price: number | null;
          original_price: number | null;
          currency: string;
          unit: string | null;
          availability_status: Enums<"availability_status">;
        }>) {
          itemMap.set(it.id, it);
        }
      }

      // Compute effective status per shop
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

      const excByShop = new Map<string, PublicHoursExceptionRow[]>();
      for (const e of (excRes.data ?? []) as Array<{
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
        const list = excByShop.get(e.shop_id) ?? [];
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
        excByShop.set(e.shop_id, list);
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

      const statusByShop = new Map<string, EffectiveShopStatus>();
      for (const sid of activeShopIds) {
        statusByShop.set(
          sid,
          resolveEffectiveShopStatus({
            liveStatus: liveByShop.get(sid) ?? null,
            businessHours: hoursByShop.get(sid) ?? [],
            exceptions: excByShop.get(sid) ?? [],
            now,
          })
        );
      }

      const signedUrls = await getAuthorizedImageUrls(
        rawAnns
          .map((a) => a.image_storage_path)
          .filter((p): p is string => Boolean(p))
      );

      const linksByAnn = new Map<
        string,
        Array<{ catalog_item_id: string; promo_price: number | null }>
      >();
      for (const l of rawLinks) {
        const list = linksByAnn.get(l.announcement_id) ?? [];
        list.push(l);
        linksByAnn.set(l.announcement_id, list);
      }

      const announcements: PublicFeedAnnouncement[] = rawAnns.map((a) => {
        const shop = shopMap.get(a.shop_id)!;
        const isUpcoming = Date.parse(a.starts_at) > now.getTime();
        const linkedItems: PublicAnnouncementLinkedItem[] = (
          linksByAnn.get(a.id) ?? []
        )
          .map((lnk) => {
            const it = itemMap.get(lnk.catalog_item_id);
            if (!it) return null;
            const baseRegular = it.original_price ?? it.price;
            const calc =
              a.announcement_type === "offer" && a.discount_type
                ? computePromotionalItemPrice({
                    baseRegularPrice: baseRegular,
                    discountType: a.discount_type,
                    discountValue: a.discount_value,
                    itemPromoPrice: lnk.promo_price,
                  })
                : null;
            return {
              itemId: it.id,
              name: it.name,
              regularPrice: baseRegular,
              promoPrice: calc?.ok ? calc.promoPrice : it.price,
              savingsAmount: calc?.ok ? calc.savingsAmount : null,
              savingsPercent: calc?.ok ? calc.savingsPercent : null,
              currency: it.currency || "INR",
              unit: it.unit,
              availabilityStatus: it.availability_status,
            };
          })
          .filter((x): x is PublicAnnouncementLinkedItem => x !== null);

        return {
          id: a.id,
          shopId: a.shop_id,
          shopSlug: shop.slug,
          shopName: shop.name,
          shopCategorySlugs: catSlugsByShop.get(a.shop_id) ?? [],
          shopEffectiveStatus: statusByShop.get(a.shop_id)!,
          title: a.title,
          content: a.content,
          announcementType: a.announcement_type,
          category: a.category,
          isUpcoming,
          isPinned: a.is_pinned,
          discountType: a.discount_type,
          discountValue: a.discount_value,
          headlineBadge: formatOfferHeadlineBadge({
            category: a.category,
            discountType: a.discount_type,
            discountValue: a.discount_value,
            promoBadge: a.promo_badge,
          }),
          imageUrl: a.image_storage_path
            ? (signedUrls.get(a.image_storage_path)?.url ?? null)
            : null,
          imageAltText: a.image_alt_text,
          startsAt: a.starts_at,
          expiresAt: a.expires_at,
          linkedItems,
        };
      });

      return {
        ok: true,
        data: {
          announcements,
          shops: publicShops,
          categories,
          evaluatedAtIso: nowIso,
        },
      };
    } catch {
      return {
        ok: false,
        message: "Unable to connect to load campus announcements.",
      };
    }
  }
);
