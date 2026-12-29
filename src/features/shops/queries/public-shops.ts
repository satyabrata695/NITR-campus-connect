import "server-only";
import { cache } from "react";
import {
  computePromotionalItemPrice,
  formatOfferHeadlineBadge,
  resolveEffectivePromotionalPrice,
  type ActiveOfferCandidate,
  type AnnouncementCategory,
  type DiscountType,
} from "@/features/announcements/lib/announcements-validation";
import { getAuthorizedImageUrls } from "@/features/media/lib/authorized-url";
import { getSupabasePublicConfigStatus } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Tables } from "@/types/database";
import {
  getCampusLocalNow,
  resolveEffectiveShopStatus,
  shiftCampusDateIso,
} from "../lib/effective-status";
import {
  filterAndSortPublicShops,
  PRICE_RANGE_LABELS,
  SHOP_TYPE_LABELS,
} from "../lib/public-filters";
import type {
  DataResult,
  PublicBusinessHourRow,
  PublicCampusZone,
  PublicCatalogCategory,
  PublicCatalogItem,
  PublicDirectoryData,
  PublicDirectoryFilters,
  PublicHomepageData,
  PublicHoursExceptionRow,
  PublicLiveStatusRow,
  PublicShopAnnouncement,
  PublicShopCategory,
  PublicShopDetail,
  PublicShopMedia,
  PublicShopSummary,
} from "../types/public-shop";

export const DIRECTORY_PAGE_SIZE = 12;
const MAX_DIRECTORY_FETCH = 200;
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

type ShopSummaryRow = Pick<
  Tables<"shops">,
  | "id"
  | "slug"
  | "name"
  | "shop_type"
  | "catalog_mode"
  | "campus_zone_id"
  | "short_description"
  | "location_description"
  | "price_range"
  | "is_featured"
  | "created_at"
  | "updated_at"
>;

type ShopDetailRow = ShopSummaryRow &
  Pick<
    Tables<"shops">,
    | "description"
    | "nearby_landmark"
    | "contact_phone"
    | "contact_email"
    | "contact_note"
    | "latitude"
    | "longitude"
    | "schedule_updated_at"
  >;

type CategoryRow = Pick<
  Tables<"shop_categories">,
  "id" | "slug" | "name" | "description" | "icon_key" | "sort_order"
>;

type ZoneRow = Pick<
  Tables<"campus_zones">,
  "id" | "slug" | "name" | "description" | "sort_order"
>;

type BusinessHourDbRow = Pick<
  Tables<"shop_business_hours">,
  | "id"
  | "shop_id"
  | "day_of_week"
  | "is_closed"
  | "opens_at"
  | "closes_at"
  | "closes_next_day"
  | "sort_order"
  | "note"
>;

type HoursExceptionDbRow = Pick<
  Tables<"shop_hours_exceptions">,
  | "id"
  | "shop_id"
  | "exception_date"
  | "is_closed"
  | "opens_at"
  | "closes_at"
  | "closes_next_day"
  | "sort_order"
  | "reason"
>;

type LiveStatusDbRow = Pick<
  Tables<"shop_live_status">,
  "shop_id" | "status" | "status_message" | "updated_at" | "expires_at"
>;

type CategoryAssignmentDbRow = Pick<
  Tables<"shop_category_assignments">,
  "shop_id" | "category_id" | "is_primary"
>;

type MediaDbRow = Pick<
  Tables<"shop_media">,
  | "id"
  | "shop_id"
  | "storage_path"
  | "alt_text"
  | "is_cover"
  | "sort_order"
  | "catalog_item_id"
>;

type CatalogItemSummaryDbRow = Pick<
  Tables<"catalog_items">,
  "shop_id" | "catalog_category_id" | "name" | "price" | "currency" | "is_featured"
>;

type CatalogItemDetailDbRow = Pick<
  Tables<"catalog_items">,
  | "id"
  | "catalog_category_id"
  | "name"
  | "description"
  | "item_type"
  | "price"
  | "original_price"
  | "currency"
  | "unit"
  | "availability_status"
  | "availability_message"
  | "expected_restock_at"
  | "availability_updated_at"
  | "dietary_type"
  | "is_featured"
  | "sort_order"
  | "price_updated_at"
>;

type CatalogCategoryDetailDbRow = Pick<
  Tables<"catalog_categories">,
  "id" | "name" | "description" | "sort_order"
>;

type AnnouncementDbRow = Pick<
  Tables<"shop_announcements">,
  | "id"
  | "shop_id"
  | "title"
  | "content"
  | "announcement_type"
  | "category"
  | "publication_status"
  | "is_pinned"
  | "discount_type"
  | "discount_value"
  | "promo_badge"
  | "image_storage_path"
  | "image_alt_text"
  | "starts_at"
  | "expires_at"
  | "updated_at"
>;

type AnnouncementItemDbRow = Pick<
  Tables<"shop_announcement_items">,
  "announcement_id" | "catalog_item_id" | "promo_price"
>;

type ShopIdRow = Pick<Tables<"shops">, "id">;
type ShopCategoryLinkRow = Pick<
  Tables<"shop_category_assignments">,
  "shop_id" | "category_id"
>;

const SHOP_SUMMARY_COLUMNS =
  "id, slug, name, shop_type, catalog_mode, campus_zone_id, short_description, location_description, price_range, is_featured, created_at, updated_at";

const SHOP_DETAIL_COLUMNS = `${SHOP_SUMMARY_COLUMNS}, description, nearby_landmark, contact_phone, contact_email, contact_note, latitude, longitude, schedule_updated_at`;

function deriveMediaKind(
  storagePath: string,
  catalogItemId: string | null
): PublicShopMedia["kind"] {
  if (catalogItemId) return "item";
  const segments = storagePath.split("/");
  const folder = segments[2];
  if (folder === "cover") return "cover";
  if (folder === "menus") return "menu";
  return "gallery";
}

function mapHourRow(row: BusinessHourDbRow): PublicBusinessHourRow {
  return {
    id: row.id,
    dayOfWeek: row.day_of_week,
    isClosed: row.is_closed,
    opensAt: row.opens_at,
    closesAt: row.closes_at,
    closesNextDay: row.closes_next_day,
    sortOrder: row.sort_order,
    note: row.note,
  };
}

function mapExceptionRow(row: HoursExceptionDbRow): PublicHoursExceptionRow {
  return {
    id: row.id,
    exceptionDate: row.exception_date,
    isClosed: row.is_closed,
    opensAt: row.opens_at,
    closesAt: row.closes_at,
    closesNextDay: row.closes_next_day,
    sortOrder: row.sort_order,
    reason: row.reason,
  };
}

function mapLiveStatusRow(row: LiveStatusDbRow | undefined): PublicLiveStatusRow | null {
  if (!row) return null;
  return {
    status: row.status,
    statusMessage: row.status_message,
    updatedAt: row.updated_at,
    expiresAt: row.expires_at,
  };
}

function dbError<T>(message = "Unable to load campus data right now. Please try again shortly."): DataResult<T> {
  return { ok: false, errorKind: "database", message };
}

function unconfiguredError<T>(): DataResult<T> {
  return {
    ok: false,
    errorKind: "unconfigured",
    message:
      "Campus database connection is not configured in this environment yet.",
  };
}

async function getReadyPublicClient() {
  const status = getSupabasePublicConfigStatus();
  if (!status.isReady) {
    return { ok: false as const };
  }
  const client = await createSupabaseServerClient();
  return { ok: true as const, client };
}

function buildZoneMap(zones: ZoneRow[]): Map<string, ZoneRow> {
  return new Map(zones.map((z) => [z.id, z]));
}

function buildCategoryMap(categories: CategoryRow[]): Map<string, CategoryRow> {
  return new Map(categories.map((c) => [c.id, c]));
}

function groupByShopId<T extends { shop_id: string }>(
  rows: readonly T[]
): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const existing = map.get(row.shop_id);
    if (existing) existing.push(row);
    else map.set(row.shop_id, [row]);
  }
  return map;
}

/**
 * Fetches batched supporting records for a bounded set of published+verified
 * shop IDs and constructs PublicShopSummary items without N+1 queries.
 */
async function hydrateShopSummaries({
  client,
  shopRows,
  zoneMap,
  categoryMap,
  now,
  includeCatalogSummary,
}: {
  client: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  shopRows: ShopSummaryRow[];
  zoneMap: Map<string, ZoneRow>;
  categoryMap: Map<string, CategoryRow>;
  now: Date;
  includeCatalogSummary: boolean;
}): Promise<
  | {
      ok: true;
      summaries: PublicShopSummary[];
      coverPathByShopId: Map<string, { path: string; altText: string }>;
    }
  | { ok: false }
> {
  if (shopRows.length === 0) {
    return {
      ok: true,
      summaries: [],
      coverPathByShopId: new Map(),
    };
  }

  const shopIds = shopRows.map((s) => s.id);
  const local = getCampusLocalNow(now);
  const nowIso = now.toISOString();

  const [
    assignmentsRes,
    hoursRes,
    exceptionsRes,
    liveRes,
    mediaRes,
    catalogCategoriesRes,
    catalogItemsRes,
  ] = await Promise.all([
    client
      .from("shop_category_assignments")
      .select("shop_id, category_id, is_primary")
      .in("shop_id", shopIds),
    client
      .from("shop_business_hours")
      .select(
        "id, shop_id, day_of_week, is_closed, opens_at, closes_at, closes_next_day, sort_order, note"
      )
      .in("shop_id", shopIds),
    client
      .from("shop_hours_exceptions")
      .select(
        "id, shop_id, exception_date, is_closed, opens_at, closes_at, closes_next_day, sort_order, reason"
      )
      .in("shop_id", shopIds)
      .in("exception_date", [local.yesterdayDateIso, local.dateIso]),
    client
      .from("shop_live_status")
      .select("shop_id, status, status_message, updated_at, expires_at")
      .in("shop_id", shopIds)
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`),
    client
      .from("shop_media")
      .select(
        "id, shop_id, storage_path, alt_text, is_cover, sort_order, catalog_item_id"
      )
      .in("shop_id", shopIds)
      .is("catalog_item_id", null)
      .eq("is_cover", true),
    includeCatalogSummary
      ? client
          .from("catalog_categories")
          .select("id, shop_id")
          .in("shop_id", shopIds)
          .eq("is_active", true)
      : Promise.resolve({ data: [] as { id: string; shop_id: string }[], error: null }),
    includeCatalogSummary
      ? client
          .from("catalog_items")
          .select(
            "shop_id, catalog_category_id, name, price, currency, is_featured"
          )
          .in("shop_id", shopIds)
          .eq("is_active", true)
          .order("is_featured", { ascending: false })
          .order("sort_order", { ascending: true })
      : Promise.resolve({ data: [] as CatalogItemSummaryDbRow[], error: null }),
  ]);

  if (
    assignmentsRes.error ||
    hoursRes.error ||
    exceptionsRes.error ||
    liveRes.error ||
    mediaRes.error ||
    catalogCategoriesRes.error ||
    catalogItemsRes.error
  ) {
    return { ok: false };
  }

  const assignmentsByShop = groupByShopId(
    (assignmentsRes.data ?? []) as CategoryAssignmentDbRow[]
  );
  const hoursByShop = groupByShopId(
    (hoursRes.data ?? []) as BusinessHourDbRow[]
  );
  const exceptionsByShop = groupByShopId(
    (exceptionsRes.data ?? []) as HoursExceptionDbRow[]
  );
  const liveByShop = new Map(
    ((liveRes.data ?? []) as LiveStatusDbRow[]).map((r) => [r.shop_id, r])
  );
  const coverPathByShopId = new Map<string, { path: string; altText: string }>();
  for (const row of (mediaRes.data ?? []) as MediaDbRow[]) {
    if (!coverPathByShopId.has(row.shop_id)) {
      coverPathByShopId.set(row.shop_id, {
        path: row.storage_path,
        altText: row.alt_text,
      });
    }
  }

  const activeCategoryIds = new Set(
    ((catalogCategoriesRes.data ?? []) as { id: string; shop_id: string }[]).map(
      (c) => c.id
    )
  );
  const itemsByShop = groupByShopId(
    ((catalogItemsRes.data ?? []) as CatalogItemSummaryDbRow[]).filter((item) =>
      activeCategoryIds.has(item.catalog_category_id)
    )
  );

  const summaries: PublicShopSummary[] = shopRows.map((row) => {
    const zoneRow = row.campus_zone_id ? zoneMap.get(row.campus_zone_id) : undefined;
    const assigned = (assignmentsByShop.get(row.id) ?? [])
      .map((a) => {
        const cat = categoryMap.get(a.category_id);
        if (!cat) return null;
        return {
          id: cat.id,
          slug: cat.slug,
          name: cat.name,
          isPrimary: a.is_primary,
        };
      })
      .filter((c): c is NonNullable<typeof c> => c !== null)
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));

    const primaryCategory = assigned[0]
      ? {
          id: assigned[0].id,
          slug: assigned[0].slug,
          name: assigned[0].name,
        }
      : null;

    const effectiveStatus = resolveEffectiveShopStatus({
      liveStatus: mapLiveStatusRow(liveByShop.get(row.id)),
      businessHours: (hoursByShop.get(row.id) ?? []).map(mapHourRow),
      exceptions: (exceptionsByShop.get(row.id) ?? []).map(mapExceptionRow),
      now,
    });

    const shopItems = itemsByShop.get(row.id) ?? [];
    let startingPrice: number | null = null;
    let startingPriceCurrency = "INR";
    for (const item of shopItems) {
      if (item.price !== null && Number.isFinite(item.price)) {
        if (startingPrice === null || item.price < startingPrice) {
          startingPrice = item.price;
          startingPriceCurrency = item.currency || "INR";
        }
      }
    }

    const offeringsPreview = shopItems.map((i) => i.name).slice(0, 6);
    const coverMeta = coverPathByShopId.get(row.id);

    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      shopType: row.shop_type,
      shopTypeLabel: SHOP_TYPE_LABELS[row.shop_type],
      catalogMode: row.catalog_mode,
      shortDescription: row.short_description,
      zone: zoneRow
        ? { id: zoneRow.id, slug: zoneRow.slug, name: zoneRow.name }
        : null,
      locationDescription: row.location_description,
      primaryCategory,
      categories: assigned,
      priceRange: row.price_range,
      priceRangeLabel: row.price_range ? PRICE_RANGE_LABELS[row.price_range] : null,
      startingPrice,
      startingPriceCurrency,
      offeringsPreview,
      isFeatured: row.is_featured,
      effectiveStatus,
      coverImage: coverMeta ? { url: null, altText: coverMeta.altText } : null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  });

  return { ok: true, summaries, coverPathByShopId };
}

function computeCategoriesWithCounts(
  categories: CategoryRow[],
  publishedShopIds: Set<string>,
  assignments: { shop_id: string; category_id: string }[]
): PublicShopCategory[] {
  const counts = new Map<string, Set<string>>();
  for (const row of assignments) {
    if (!publishedShopIds.has(row.shop_id)) continue;
    let set = counts.get(row.category_id);
    if (!set) {
      set = new Set();
      counts.set(row.category_id, set);
    }
    set.add(row.shop_id);
  }

  return categories.map((cat) => ({
    id: cat.id,
    slug: cat.slug,
    name: cat.name,
    description: cat.description,
    iconKey: cat.icon_key,
    sortOrder: cat.sort_order,
    publishedShopCount: counts.get(cat.id)?.size ?? 0,
  }));
}

async function attachSignedCovers(
  summaries: PublicShopSummary[],
  coverPathByShopId: Map<string, { path: string; altText: string }>
): Promise<PublicShopSummary[]> {
  const paths = summaries
    .map((s) => coverPathByShopId.get(s.id)?.path)
    .filter((p): p is string => Boolean(p));

  if (paths.length === 0) return summaries;
  const signedMap = await getAuthorizedImageUrls(paths);

  return summaries.map((shop) => {
    const meta = coverPathByShopId.get(shop.id);
    if (!meta) return shop;
    const signed = signedMap.get(meta.path);
    return {
      ...shop,
      coverImage: {
        url: signed?.url ?? null,
        altText: meta.altText,
      },
    };
  });
}

/**
 * Fetches database-backed public homepage data.
 * Uses only the request-scoped SSR client under RLS (never service role).
 */
export async function getPublicHomepageData(
  now: Date = new Date()
): Promise<DataResult<PublicHomepageData>> {
  const ready = await getReadyPublicClient();
  if (!ready.ok) return unconfiguredError();
  const { client } = ready;
  const nowIso = now.toISOString();

  try {
    const [
      countRes,
      categoriesRes,
      zonesRes,
      publicShopIdsRes,
      categoryAssignmentsRes,
      featuredShopsRes,
      recentLiveRes,
      announcementsRes,
    ] = await Promise.all([
      client
        .from("shops")
        .select("id", { count: "exact", head: true })
        .eq("publication_status", "published")
        .eq("verification_status", "verified"),
      client
        .from("shop_categories")
        .select("id, slug, name, description, icon_key, sort_order")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
      client
        .from("campus_zones")
        .select("id, slug, name, description, sort_order")
        .eq("is_active", true)
        .order("sort_order", { ascending: true }),
      client
        .from("shops")
        .select("id")
        .eq("publication_status", "published")
        .eq("verification_status", "verified")
        .limit(MAX_DIRECTORY_FETCH),
      client
        .from("shop_category_assignments")
        .select("shop_id, category_id"),
      client
        .from("shops")
        .select(SHOP_SUMMARY_COLUMNS)
        .eq("publication_status", "published")
        .eq("verification_status", "verified")
        .eq("is_featured", true)
        .order("updated_at", { ascending: false })
        .limit(6),
      client
        .from("shop_live_status")
        .select("shop_id, updated_at")
        .neq("status", "unknown")
        .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
        .order("updated_at", { ascending: false })
        .limit(6),
      client
        .from("shop_announcements")
        .select(
          "id, shop_id, title, content, announcement_type, category, publication_status, is_pinned, discount_type, discount_value, promo_badge, image_storage_path, image_alt_text, starts_at, expires_at, updated_at"
        )
        .eq("publication_status", "published")
        .lte("starts_at", nowIso)
        .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
        .order("is_pinned", { ascending: false })
        .order("starts_at", { ascending: false })
        .limit(8),
    ]);

    if (
      countRes.error ||
      categoriesRes.error ||
      zonesRes.error ||
      publicShopIdsRes.error ||
      categoryAssignmentsRes.error ||
      featuredShopsRes.error ||
      recentLiveRes.error ||
      announcementsRes.error
    ) {
      return dbError();
    }

    const totalPublishedShops = countRes.count ?? 0;
    const categoryRows = (categoriesRes.data ?? []) as CategoryRow[];
    const zoneRows = (zonesRes.data ?? []) as ZoneRow[];
    const categoryMap = buildCategoryMap(categoryRows);
    const zoneMap = buildZoneMap(zoneRows);
    const publishedShopIdRows = (publicShopIdsRes.data ?? []) as ShopIdRow[];
    const publishedIdSet = new Set(publishedShopIdRows.map((r) => r.id));

    const categories = computeCategoriesWithCounts(
      categoryRows,
      publishedIdSet,
      (categoryAssignmentsRes.data ?? []) as ShopCategoryLinkRow[]
    );

    const featuredRows = (featuredShopsRes.data ?? []) as ShopSummaryRow[];

    // Only keep live-status updates for confirmed published+verified shops
    const recentLiveRows = (recentLiveRes.data ?? []) as Pick<
      Tables<"shop_live_status">,
      "shop_id" | "updated_at"
    >[];
    const recentLiveShopIds = recentLiveRows
      .map((r) => r.shop_id)
      .filter((id) => publishedIdSet.has(id));

    const announcementRows = (announcementsRes.data ?? []) as AnnouncementDbRow[];
    const announcementShopIds = announcementRows
      .map((a) => a.shop_id)
      .filter((id) => publishedIdSet.has(id));

    const extraShopIds = Array.from(
      new Set([...recentLiveShopIds, ...announcementShopIds])
    ).filter((id) => !featuredRows.some((f) => f.id === id));

    let extraRows: ShopSummaryRow[] = [];
    if (extraShopIds.length > 0) {
      const extraRes = await client
        .from("shops")
        .select(SHOP_SUMMARY_COLUMNS)
        .in("id", extraShopIds)
        .eq("publication_status", "published")
        .eq("verification_status", "verified");
      if (extraRes.error) return dbError();
      extraRows = (extraRes.data ?? []) as ShopSummaryRow[];
    }

    const allNeededRows = [...featuredRows, ...extraRows];
    const hydrated = await hydrateShopSummaries({
      client,
      shopRows: allNeededRows,
      zoneMap,
      categoryMap,
      now,
      includeCatalogSummary: true,
    });
    if (!hydrated.ok) return dbError();

    const featuredIds = new Set(featuredRows.map((r) => r.id));
    const featuredUnSigned = hydrated.summaries.filter((s) =>
      featuredIds.has(s.id)
    );
    const featuredShops = await attachSignedCovers(
      featuredUnSigned,
      hydrated.coverPathByShopId
    );

    const summaryById = new Map(hydrated.summaries.map((s) => [s.id, s]));
    const recentUpdates = recentLiveShopIds
      .map((id) => summaryById.get(id))
      .filter((s): s is PublicShopSummary => Boolean(s))
      .slice(0, 3);

    const visibleAnnouncements = announcementRows
      .filter((a) => summaryById.has(a.shop_id))
      .slice(0, 4);

    const annImgMap = await getAuthorizedImageUrls(
      visibleAnnouncements
        .map((a) => a.image_storage_path)
        .filter((p): p is string => Boolean(p))
    );

    const announcements: PublicShopAnnouncement[] = visibleAnnouncements.map(
      (a) => {
        const shop = summaryById.get(a.shop_id);
        return {
          id: a.id,
          shopId: a.shop_id,
          shopSlug: shop?.slug,
          shopName: shop?.name,
          title: a.title,
          content: a.content,
          announcementType: a.announcement_type,
          category: a.category,
          isPinned: a.is_pinned,
          headlineBadge: formatOfferHeadlineBadge({
            category: a.category,
            discountType: a.discount_type,
            discountValue: a.discount_value,
            promoBadge: a.promo_badge,
          }),
          discountType: a.discount_type,
          discountValue: a.discount_value,
          imageUrl: a.image_storage_path
            ? (annImgMap.get(a.image_storage_path)?.url ?? null)
            : null,
          imageAltText: a.image_alt_text,
          startsAt: a.starts_at,
          expiresAt: a.expires_at,
          updatedAt: a.updated_at,
        };
      }
    );

    return {
      ok: true,
      data: {
        totalPublishedShops,
        categories,
        featuredShops,
        recentUpdates,
        announcements,
        evaluatedAtIso: nowIso,
      },
    };
  } catch {
    return {
      ok: false,
      errorKind: "unexpected",
      message: "Unable to load campus information right now.",
    };
  }
}

/**
 * Fetches active shop categories with published-shop counts for /categories.
 */
export async function getPublicCategories(): Promise<
  DataResult<{ categories: PublicShopCategory[]; totalPublishedShops: number }>
> {
  const ready = await getReadyPublicClient();
  if (!ready.ok) return unconfiguredError();
  const { client } = ready;

  try {
    const [countRes, categoriesRes, shopIdsRes, assignmentsRes] =
      await Promise.all([
        client
          .from("shops")
          .select("id", { count: "exact", head: true })
          .eq("publication_status", "published")
          .eq("verification_status", "verified"),
        client
          .from("shop_categories")
          .select("id, slug, name, description, icon_key, sort_order")
          .eq("is_active", true)
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true }),
        client
          .from("shops")
          .select("id")
          .eq("publication_status", "published")
          .eq("verification_status", "verified")
          .limit(MAX_DIRECTORY_FETCH),
        client
          .from("shop_category_assignments")
          .select("shop_id, category_id"),
      ]);

    if (
      countRes.error ||
      categoriesRes.error ||
      shopIdsRes.error ||
      assignmentsRes.error
    ) {
      return dbError();
    }

    const publishedIdSet = new Set(
      ((shopIdsRes.data ?? []) as ShopIdRow[]).map((r) => r.id)
    );
    const categories = computeCategoriesWithCounts(
      (categoriesRes.data ?? []) as CategoryRow[],
      publishedIdSet,
      (assignmentsRes.data ?? []) as ShopCategoryLinkRow[]
    );

    return {
      ok: true,
      data: {
        categories,
        totalPublishedShops: countRes.count ?? 0,
      },
    };
  } catch {
    return {
      ok: false,
      errorKind: "unexpected",
      message: "Unable to load campus categories right now.",
    };
  }
}

/**
 * Fetches bounded, RLS-enforced directory data for /shops with SQL pre-filters,
 * effective IST status calculation, search, sorting, pagination, and batched
 * 60-second signed cover URLs for the visible page only.
 */
export async function getPublicDirectoryData(
  filters: PublicDirectoryFilters,
  now: Date = new Date()
): Promise<DataResult<PublicDirectoryData>> {
  const ready = await getReadyPublicClient();
  if (!ready.ok) return unconfiguredError();
  const { client } = ready;

  try {
    const [totalCountRes, categoriesRes, zonesRes, publicShopIdsRes, allAssignmentsRes] =
      await Promise.all([
        client
          .from("shops")
          .select("id", { count: "exact", head: true })
          .eq("publication_status", "published")
          .eq("verification_status", "verified"),
        client
          .from("shop_categories")
          .select("id, slug, name, description, icon_key, sort_order")
          .eq("is_active", true)
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true }),
        client
          .from("campus_zones")
          .select("id, slug, name, description, sort_order")
          .eq("is_active", true)
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true }),
        client
          .from("shops")
          .select("id")
          .eq("publication_status", "published")
          .eq("verification_status", "verified")
          .limit(MAX_DIRECTORY_FETCH),
        client
          .from("shop_category_assignments")
          .select("shop_id, category_id"),
      ]);

    if (
      totalCountRes.error ||
      categoriesRes.error ||
      zonesRes.error ||
      publicShopIdsRes.error ||
      allAssignmentsRes.error
    ) {
      return dbError();
    }

    const totalPublishedShops = totalCountRes.count ?? 0;
    const categoryRows = (categoriesRes.data ?? []) as CategoryRow[];
    const zoneRows = (zonesRes.data ?? []) as ZoneRow[];
    const categoryMap = buildCategoryMap(categoryRows);
    const zoneMap = buildZoneMap(zoneRows);
    const publishedIdSet = new Set(
      ((publicShopIdsRes.data ?? []) as ShopIdRow[]).map((r) => r.id)
    );
    const allAssignmentRows = (allAssignmentsRes.data ?? []) as ShopCategoryLinkRow[];

    const categories = computeCategoriesWithCounts(
      categoryRows,
      publishedIdSet,
      allAssignmentRows
    );
    const zones: PublicCampusZone[] = zoneRows.map((z) => ({
      id: z.id,
      slug: z.slug,
      name: z.name,
      description: z.description,
      sortOrder: z.sort_order,
    }));

    const emptyResult = (effectiveFilters = filters): DataResult<PublicDirectoryData> => ({
      ok: true,
      data: {
        shops: [],
        totalPublishedShops,
        totalMatchingShops: 0,
        page: 1,
        pageSize: DIRECTORY_PAGE_SIZE,
        totalPages: 1,
        isTruncated: totalPublishedShops > MAX_DIRECTORY_FETCH,
        categories,
        zones,
        filters: effectiveFilters,
        evaluatedAtIso: now.toISOString(),
      },
    });

    // Resolve category & zone slug pre-filters into UUIDs before querying shops.
    let shopQuery = client
      .from("shops")
      .select(SHOP_SUMMARY_COLUMNS, { count: "exact" })
      .eq("publication_status", "published")
      .eq("verification_status", "verified");

    if (filters.price !== "all") {
      shopQuery = shopQuery.eq("price_range", filters.price);
    }
    if (filters.type !== "all") {
      shopQuery = shopQuery.eq("shop_type", filters.type);
    }
    if (filters.location !== "all") {
      const matchedZone = zoneRows.find((z) => z.slug === filters.location);
      if (!matchedZone) return emptyResult();
      shopQuery = shopQuery.eq("campus_zone_id", matchedZone.id);
    }
    if (filters.category !== "all") {
      const matchedCategory = categoryRows.find((c) => c.slug === filters.category);
      if (!matchedCategory) return emptyResult();
      const matchingShopIds = allAssignmentRows
        .filter(
          (a) =>
            a.category_id === matchedCategory.id && publishedIdSet.has(a.shop_id)
        )
        .map((a) => a.shop_id);
      if (matchingShopIds.length === 0) return emptyResult();
      shopQuery = shopQuery.in("id", matchingShopIds);
    }

    const shopsRes = await shopQuery
      .order("is_featured", { ascending: false })
      .order("name", { ascending: true })
      .limit(MAX_DIRECTORY_FETCH);

    if (shopsRes.error) return dbError();

    const shopRows = (shopsRes.data ?? []) as ShopSummaryRow[];
    const isTruncated = (shopsRes.count ?? shopRows.length) > MAX_DIRECTORY_FETCH;

    const hydrated = await hydrateShopSummaries({
      client,
      shopRows,
      zoneMap,
      categoryMap,
      now,
      includeCatalogSummary: true,
    });
    if (!hydrated.ok) return dbError();

    const matched = filterAndSortPublicShops(hydrated.summaries, filters);
    const totalMatchingShops = matched.length;
    const totalPages = Math.max(1, Math.ceil(totalMatchingShops / DIRECTORY_PAGE_SIZE));
    const safePage = Math.min(Math.max(1, filters.page), totalPages);
    const startIdx = (safePage - 1) * DIRECTORY_PAGE_SIZE;
    const pageSlice = matched.slice(startIdx, startIdx + DIRECTORY_PAGE_SIZE);

    // Sign ONLY the visible page's cover images (<= 12 paths, 60s TTL).
    const signedPageShops = await attachSignedCovers(
      pageSlice,
      hydrated.coverPathByShopId
    );

    return {
      ok: true,
      data: {
        shops: signedPageShops,
        totalPublishedShops,
        totalMatchingShops,
        page: safePage,
        pageSize: DIRECTORY_PAGE_SIZE,
        totalPages,
        isTruncated,
        categories,
        zones,
        filters: { ...filters, page: safePage },
        evaluatedAtIso: now.toISOString(),
      },
    };
  } catch {
    return {
      ok: false,
      errorKind: "unexpected",
      message: "Unable to load campus shops right now.",
    };
  }
}

/**
 * Fetches a single published+verified shop profile by slug.
 * - Returns `{ ok: true, data: null }` ONLY when the shop genuinely does not
 *   exist or is not publicly visible (draft/unverified/archived).
 * - Returns `{ ok: false, ... }` on missing config or database errors so routes
 *   never misrepresent transient failures as 404 Not Found.
 */
async function fetchPublicShopBySlug(
  rawSlug: string,
  now: Date = new Date()
): Promise<DataResult<PublicShopDetail | null>> {
  const slug = rawSlug.trim().toLowerCase();
  if (!SLUG_REGEX.test(slug)) {
    return { ok: true, data: null };
  }

  const ready = await getReadyPublicClient();
  if (!ready.ok) return unconfiguredError();
  const { client } = ready;

  try {
    const shopRes = await client
      .from("shops")
      .select(SHOP_DETAIL_COLUMNS)
      .eq("slug", slug)
      .eq("publication_status", "published")
      .eq("verification_status", "verified")
      .maybeSingle();

    if (shopRes.error) return dbError();
    if (!shopRes.data) return { ok: true, data: null };

    const shop = shopRes.data as ShopDetailRow;
    const local = getCampusLocalNow(now);
    const nowIso = now.toISOString();
    const horizonDateIso = shiftCampusDateIso(local.dateIso, 14);

    const [
      zoneRes,
      assignmentsRes,
      categoriesRes,
      catalogCategoriesRes,
      catalogItemsRes,
      hoursRes,
      exceptionsRes,
      liveRes,
      announcementsRes,
      mediaRes,
    ] = await Promise.all([
      shop.campus_zone_id
        ? client
            .from("campus_zones")
            .select("id, slug, name, description, sort_order")
            .eq("id", shop.campus_zone_id)
            .eq("is_active", true)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      client
        .from("shop_category_assignments")
        .select("shop_id, category_id, is_primary")
        .eq("shop_id", shop.id),
      client
        .from("shop_categories")
        .select("id, slug, name, description, icon_key, sort_order")
        .eq("is_active", true),
      client
        .from("catalog_categories")
        .select("id, name, description, sort_order")
        .eq("shop_id", shop.id)
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
      client
        .from("catalog_items")
        .select(
          "id, catalog_category_id, name, description, item_type, price, original_price, currency, unit, availability_status, availability_message, expected_restock_at, availability_updated_at, dietary_type, is_featured, sort_order, price_updated_at"
        )
        .eq("shop_id", shop.id)
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
      client
        .from("shop_business_hours")
        .select(
          "id, shop_id, day_of_week, is_closed, opens_at, closes_at, closes_next_day, sort_order, note"
        )
        .eq("shop_id", shop.id)
        .order("day_of_week", { ascending: true })
        .order("sort_order", { ascending: true }),
      client
        .from("shop_hours_exceptions")
        .select(
          "id, shop_id, exception_date, is_closed, opens_at, closes_at, closes_next_day, sort_order, reason"
        )
        .eq("shop_id", shop.id)
        .gte("exception_date", local.yesterdayDateIso)
        .lte("exception_date", horizonDateIso)
        .order("exception_date", { ascending: true })
        .order("sort_order", { ascending: true }),
      client
        .from("shop_live_status")
        .select("shop_id, status, status_message, updated_at, expires_at")
        .eq("shop_id", shop.id)
        .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
        .maybeSingle(),
      client
        .from("shop_announcements")
        .select(
          "id, shop_id, title, content, announcement_type, category, publication_status, is_pinned, discount_type, discount_value, promo_badge, image_storage_path, image_alt_text, starts_at, expires_at, updated_at"
        )
        .eq("shop_id", shop.id)
        .eq("publication_status", "published")
        .lte("starts_at", nowIso)
        .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
        .order("is_pinned", { ascending: false })
        .order("starts_at", { ascending: false })
        .limit(20),
      client
        .from("shop_media")
        .select(
          "id, shop_id, storage_path, alt_text, is_cover, sort_order, catalog_item_id"
        )
        .eq("shop_id", shop.id)
        .order("is_cover", { ascending: false })
        .order("sort_order", { ascending: true }),
    ]);

    if (
      zoneRes.error ||
      assignmentsRes.error ||
      categoriesRes.error ||
      catalogCategoriesRes.error ||
      catalogItemsRes.error ||
      hoursRes.error ||
      exceptionsRes.error ||
      liveRes.error ||
      announcementsRes.error ||
      mediaRes.error
    ) {
      return dbError();
    }

    const categoryMap = buildCategoryMap((categoriesRes.data ?? []) as CategoryRow[]);
    const assignedCategories = ((assignmentsRes.data ?? []) as CategoryAssignmentDbRow[])
      .map((a) => {
        const cat = categoryMap.get(a.category_id);
        if (!cat) return null;
        return {
          id: cat.id,
          slug: cat.slug,
          name: cat.name,
          isPrimary: a.is_primary,
        };
      })
      .filter((c): c is NonNullable<typeof c> => c !== null)
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));

    const catalogCategories: PublicCatalogCategory[] = (
      (catalogCategoriesRes.data ?? []) as CatalogCategoryDetailDbRow[]
    ).map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      sortOrder: c.sort_order,
    }));
    const activeCatalogCategoryIds = new Set(catalogCategories.map((c) => c.id));

    const activeRawItems = (
      (catalogItemsRes.data ?? []) as CatalogItemDetailDbRow[]
    ).filter((item) => activeCatalogCategoryIds.has(item.catalog_category_id));
    const activeItemIds = new Set(activeRawItems.map((i) => i.id));

    const rawAnnouncements = (announcementsRes.data ?? []) as AnnouncementDbRow[];
    let rawAnnouncementLinks: AnnouncementItemDbRow[] = [];
    if (rawAnnouncements.length > 0) {
      const linksRes = await client
        .from("shop_announcement_items")
        .select("announcement_id, catalog_item_id, promo_price")
        .eq("shop_id", shop.id)
        .in(
          "announcement_id",
          rawAnnouncements.map((a) => a.id)
        );
      if (linksRes.error) return dbError();
      rawAnnouncementLinks = (linksRes.data ?? []) as AnnouncementItemDbRow[];
    }

    // Only keep media for shop-level slots or verified active catalog items.
    const eligibleMediaRows = ((mediaRes.data ?? []) as MediaDbRow[]).filter(
      (m) => m.catalog_item_id === null || activeItemIds.has(m.catalog_item_id)
    );

    const allImagePathsToSign = [
      ...eligibleMediaRows.map((m) => m.storage_path),
      ...rawAnnouncements
        .map((a) => a.image_storage_path)
        .filter((p): p is string => Boolean(p)),
    ];

    const signedUrlMap = await getAuthorizedImageUrls(allImagePathsToSign);

    const mappedMedia: PublicShopMedia[] = eligibleMediaRows.map((m) => {
      const signed = signedUrlMap.get(m.storage_path);
      return {
        id: m.id,
        storagePath: m.storage_path,
        altText: m.alt_text,
        isCover: m.is_cover,
        sortOrder: m.sort_order,
        catalogItemId: m.catalog_item_id,
        kind: deriveMediaKind(m.storage_path, m.catalog_item_id),
        signedUrl: signed?.url ?? null,
        signedUrlExpiresAt: signed?.expiresAt ?? null,
      };
    });

    const coverMedia =
      mappedMedia.find((m) => m.catalogItemId === null && m.isCover) ??
      mappedMedia.find((m) => m.kind === "cover") ??
      null;
    const galleryMedia = mappedMedia.filter(
      (m) => m.catalogItemId === null && (m.kind === "gallery" || m.kind === "cover")
    );
    const menuMedia = mappedMedia.filter(
      (m) => m.catalogItemId === null && m.kind === "menu"
    );

    const itemImageMap = new Map<string, { url: string | null; altText: string }>();
    for (const m of mappedMedia) {
      if (m.catalogItemId && !itemImageMap.has(m.catalogItemId)) {
        itemImageMap.set(m.catalogItemId, {
          url: m.signedUrl,
          altText: m.altText,
        });
      }
    }

    // Index active offer candidates per catalog item for deterministic promotional pricing
    const announcementById = new Map(rawAnnouncements.map((a) => [a.id, a]));
    const offersByItemId = new Map<string, ActiveOfferCandidate[]>();
    const linksByAnnouncementId = new Map<string, AnnouncementItemDbRow[]>();

    for (const lnk of rawAnnouncementLinks) {
      const list = linksByAnnouncementId.get(lnk.announcement_id) ?? [];
      list.push(lnk);
      linksByAnnouncementId.set(lnk.announcement_id, list);

      const ann = announcementById.get(lnk.announcement_id);
      if (ann && ann.announcement_type === "offer") {
        const candidates = offersByItemId.get(lnk.catalog_item_id) ?? [];
        candidates.push({
          announcementId: ann.id,
          title: ann.title,
          category: ann.category as AnnouncementCategory,
          promoBadge: ann.promo_badge,
          discountType: ann.discount_type as DiscountType | null,
          discountValue: ann.discount_value,
          itemPromoPrice: lnk.promo_price,
          publicationStatus: ann.publication_status,
          startsAt: ann.starts_at,
          expiresAt: ann.expires_at,
        });
        offersByItemId.set(lnk.catalog_item_id, candidates);
      }
    }

    const activeRawItemById = new Map(activeRawItems.map((i) => [i.id, i]));

    const catalogItems: PublicCatalogItem[] = activeRawItems.map((item) => {
      const resolved = resolveEffectivePromotionalPrice(
        { price: item.price, originalPrice: item.original_price },
        offersByItemId.get(item.id) ?? [],
        now
      );

      return {
        id: item.id,
        categoryId: item.catalog_category_id,
        name: item.name,
        description: item.description,
        itemType: item.item_type,
        price: resolved.effectivePrice,
        originalPrice: resolved.effectiveOriginalPrice,
        currency: item.currency || "INR",
        unit: item.unit,
        availabilityStatus: item.availability_status,
        availabilityMessage: item.availability_message,
        expectedRestockAt: item.expected_restock_at,
        availabilityUpdatedAt: item.availability_updated_at,
        activePromotion: resolved.activeOffer,
        dietaryType: item.dietary_type,
        isFeatured: item.is_featured,
        sortOrder: item.sort_order,
        priceUpdatedAt: item.price_updated_at,
        image: itemImageMap.get(item.id) ?? null,
      };
    });

    let startingPrice: number | null = null;
    let startingPriceCurrency = "INR";
    for (const item of catalogItems) {
      if (item.price !== null && Number.isFinite(item.price)) {
        if (startingPrice === null || item.price < startingPrice) {
          startingPrice = item.price;
          startingPriceCurrency = item.currency;
        }
      }
    }

    const businessHours = ((hoursRes.data ?? []) as BusinessHourDbRow[]).map(
      mapHourRow
    );
    const allExceptions = (
      (exceptionsRes.data ?? []) as HoursExceptionDbRow[]
    ).map(mapExceptionRow);
    const upcomingExceptions = allExceptions.filter(
      (e) => e.exceptionDate >= local.dateIso
    );

    const effectiveStatus = resolveEffectiveShopStatus({
      liveStatus: mapLiveStatusRow(
        (liveRes.data ?? undefined) as LiveStatusDbRow | undefined
      ),
      businessHours,
      exceptions: allExceptions,
      now,
    });

    const announcements: PublicShopAnnouncement[] = rawAnnouncements.map((a) => {
      const linkedItems = (linksByAnnouncementId.get(a.id) ?? [])
        .map((lnk) => {
          const it = activeRawItemById.get(lnk.catalog_item_id);
          if (!it) return null;
          const baseRegular = it.original_price ?? it.price;
          const calc =
            a.announcement_type === "offer" && a.discount_type
              ? computePromotionalItemPrice({
                  baseRegularPrice: baseRegular,
                  discountType: a.discount_type as DiscountType,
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
            availabilityStatus: it.availability_status,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      return {
        id: a.id,
        shopId: a.shop_id,
        shopSlug: shop.slug,
        shopName: shop.name,
        title: a.title,
        content: a.content,
        announcementType: a.announcement_type,
        category: a.category,
        isPinned: a.is_pinned,
        headlineBadge: formatOfferHeadlineBadge({
          category: a.category,
          discountType: a.discount_type,
          discountValue: a.discount_value,
          promoBadge: a.promo_badge,
        }),
        discountType: a.discount_type,
        discountValue: a.discount_value,
        imageUrl: a.image_storage_path
          ? (signedUrlMap.get(a.image_storage_path)?.url ?? null)
          : null,
        imageAltText: a.image_alt_text,
        startsAt: a.starts_at,
        expiresAt: a.expires_at,
        updatedAt: a.updated_at,
        linkedItems,
      };
    });

    const zoneRow = (zoneRes.data ?? null) as ZoneRow | null;

    return {
      ok: true,
      data: {
        id: shop.id,
        slug: shop.slug,
        name: shop.name,
        shopType: shop.shop_type,
        shopTypeLabel: SHOP_TYPE_LABELS[shop.shop_type],
        catalogMode: shop.catalog_mode,
        shortDescription: shop.short_description,
        description: shop.description,
        zone: zoneRow
          ? {
              id: zoneRow.id,
              slug: zoneRow.slug,
              name: zoneRow.name,
            }
          : null,
        locationDescription: shop.location_description,
        nearbyLandmark: shop.nearby_landmark,
        contactPhone: shop.contact_phone,
        contactEmail: shop.contact_email,
        contactNote: shop.contact_note,
        latitude: shop.latitude,
        longitude: shop.longitude,
        scheduleUpdatedAt: shop.schedule_updated_at,
        primaryCategory: assignedCategories[0]
          ? {
              id: assignedCategories[0].id,
              slug: assignedCategories[0].slug,
              name: assignedCategories[0].name,
            }
          : null,
        categories: assignedCategories,
        priceRange: shop.price_range,
        priceRangeLabel: shop.price_range
          ? PRICE_RANGE_LABELS[shop.price_range]
          : null,
        startingPrice,
        startingPriceCurrency,
        offeringsPreview: catalogItems.map((i) => i.name).slice(0, 6),
        isFeatured: shop.is_featured,
        effectiveStatus,
        coverImage: coverMedia
          ? { url: coverMedia.signedUrl, altText: coverMedia.altText }
          : null,
        createdAt: shop.created_at,
        updatedAt: shop.updated_at,
        businessHours,
        upcomingExceptions,
        catalogCategories,
        catalogItems,
        announcements,
        galleryMedia,
        menuMedia,
      },
    };
  } catch {
    return {
      ok: false,
      errorKind: "unexpected",
      message: "Unable to load this shop profile right now.",
    };
  }
}

/**
 * Request-memoized shop detail loader so generateMetadata and ShopDetailPage
 * share a single database round-trip and signed URL batch per request.
 */
export const getPublicShopBySlug = cache(async (rawSlug: string) =>
  fetchPublicShopBySlug(rawSlug, new Date())
);
