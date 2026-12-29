import type { Enums } from "@/types/database";

export type DbShopType = Enums<"shop_type">;
export type DbCatalogMode = Enums<"catalog_mode">;
export type DbPriceRange = Enums<"price_range">;
export type DbOperationalStatus = Enums<"operational_status">;
export type DbAvailabilityStatus = Enums<"availability_status">;
export type DbCatalogItemType = Enums<"catalog_item_type">;
export type DbDietaryType = Enums<"dietary_type">;
export type DbAnnouncementType = Enums<"announcement_type">;

export type ShopStatusSource = "manual" | "exception" | "schedule" | "unknown";

export type SchedulePhase = "open" | "between_sessions" | "closed" | "unknown";

export interface EffectiveShopStatus {
  status: DbOperationalStatus;
  /** Distinct human-readable label (never claims scheduled hours are live confirmation). */
  label: string;
  /** Short provenance note shown under/beside badges. */
  sourceLabel: string;
  source: ShopStatusSource;
  /** True only when backed by an unexpired manual shopkeeper/admin override. */
  isConfirmed: boolean;
  message: string | null;
  updatedAt: string | null;
  expiresAt: string | null;
  /** Short summary of today's effective schedule if derived from hours/exception. */
  todayHoursSummary: string;
  /** Fine-grained schedule phase (open, between_sessions, closed, unknown). */
  schedulePhase?: SchedulePhase;
  /** Next scheduled opening time label in Asia/Kolkata, if determinable. */
  nextOpeningLabel?: string | null;
  /** Next scheduled closing time label in Asia/Kolkata when currently scheduled open. */
  nextClosingLabel?: string | null;
  /** Single-line next transition summary (next closing when open, next opening when closed). */
  nextTransitionLabel?: string | null;
  /** Exact UTC ISO timestamp of the next scheduled opening or closing transition (Asia/Kolkata). */
  nextTransitionIso?: string | null;
  /** Relative freshness phrase for confirmed manual updates (e.g. "5 minutes ago"). */
  freshnessLabel?: string | null;
  /** Clear user-facing sentence distinguishing manually confirmed vs schedule-predicted status. */
  statusSummaryLine?: string;
}

export interface PublicShopCategory {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  iconKey: string | null;
  sortOrder: number;
  publishedShopCount: number;
}

export interface PublicCampusZone {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  sortOrder: number;
}

export interface PublicBusinessHourRow {
  id: string;
  dayOfWeek: number; // 0 = Sunday ... 6 = Saturday
  isClosed: boolean;
  opensAt: string | null; // "HH:MM:SS"
  closesAt: string | null; // "HH:MM:SS"
  closesNextDay: boolean;
  sortOrder: number;
  note: string | null;
}

export interface PublicHoursExceptionRow {
  id: string;
  exceptionDate: string; // "YYYY-MM-DD" in Asia/Kolkata
  isClosed: boolean;
  opensAt: string | null;
  closesAt: string | null;
  closesNextDay: boolean;
  sortOrder: number;
  reason: string | null;
}

export interface PublicLiveStatusRow {
  status: DbOperationalStatus;
  statusMessage: string | null;
  updatedAt: string;
  expiresAt: string | null;
}

export interface PublicShopMedia {
  id: string;
  storagePath: string;
  altText: string;
  isCover: boolean;
  sortOrder: number;
  catalogItemId: string | null;
  kind: "cover" | "gallery" | "menu" | "item";
  signedUrl: string | null;
  signedUrlExpiresAt: number | null;
}

export interface PublicShopAnnouncementLinkedItem {
  itemId: string;
  name: string;
  regularPrice: number | null;
  promoPrice: number | null;
  savingsAmount: number | null;
  savingsPercent: number | null;
  availabilityStatus: DbAvailabilityStatus;
}

export interface PublicShopAnnouncement {
  id: string;
  shopId: string;
  shopSlug?: string;
  shopName?: string;
  title: string;
  content: string;
  announcementType: DbAnnouncementType;
  category?: string;
  isPinned?: boolean;
  headlineBadge?: string;
  discountType?: string | null;
  discountValue?: number | null;
  imageUrl?: string | null;
  imageAltText?: string | null;
  startsAt: string;
  expiresAt: string | null;
  updatedAt: string;
  linkedItems?: PublicShopAnnouncementLinkedItem[];
}

export interface PublicShopSummary {
  id: string;
  slug: string;
  name: string;
  shopType: DbShopType;
  shopTypeLabel: string;
  catalogMode: DbCatalogMode;
  shortDescription: string | null;
  zone: {
    id: string;
    slug: string;
    name: string;
  } | null;
  locationDescription: string | null;
  primaryCategory: {
    id: string;
    slug: string;
    name: string;
  } | null;
  categories: {
    id: string;
    slug: string;
    name: string;
    isPrimary: boolean;
  }[];
  priceRange: DbPriceRange | null;
  priceRangeLabel: string | null;
  startingPrice: number | null;
  startingPriceCurrency: string;
  offeringsPreview: string[];
  isFeatured: boolean;
  effectiveStatus: EffectiveShopStatus;
  coverImage: {
    url: string | null;
    altText: string;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicCatalogCategory {
  id: string;
  name: string;
  description: string | null;
  sortOrder: number;
}

export interface PublicCatalogItem {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  itemType: DbCatalogItemType;
  price: number | null;
  originalPrice: number | null;
  currency: string;
  unit: string | null;
  availabilityStatus: DbAvailabilityStatus;
  dietaryType: DbDietaryType | null;
  isFeatured: boolean;
  sortOrder: number;
  priceUpdatedAt?: string | null;
  availabilityMessage?: string | null;
  expectedRestockAt?: string | null;
  availabilityUpdatedAt?: string | null;
  activePromotion?: {
    announcementId: string;
    title: string;
    badgeLabel: string;
    savingsAmount: number | null;
    savingsPercent: number | null;
    expiresAt: string | null;
  } | null;
  image: {
    url: string | null;
    altText: string;
  } | null;
}

export interface PublicShopDetail extends PublicShopSummary {
  description: string | null;
  nearbyLandmark: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  contactNote: string | null;
  latitude: number | null;
  longitude: number | null;
  scheduleUpdatedAt?: string | null;
  businessHours: PublicBusinessHourRow[];
  upcomingExceptions: PublicHoursExceptionRow[];
  catalogCategories: PublicCatalogCategory[];
  catalogItems: PublicCatalogItem[];
  announcements: PublicShopAnnouncement[];
  galleryMedia: PublicShopMedia[];
  menuMedia: PublicShopMedia[];
}

export type PublicSortOption =
  | "recommended"
  | "name-asc"
  | "name-desc"
  | "newest"
  | "price-asc";

export type PublicStatusFilter =
  | "all"
  | "open"
  | "closed"
  | "busy"
  | "temporarily_closed"
  | "unknown";

export interface PublicDirectoryFilters {
  q: string;
  category: string; // category slug or "all"
  status: PublicStatusFilter;
  price: DbPriceRange | "all";
  location: string; // campus zone slug or "all"
  type: DbShopType | "all";
  sort: PublicSortOption;
  page: number;
}

export type DataErrorKind = "unconfigured" | "database" | "unexpected";

export type DataResult<T> =
  | { ok: true; data: T }
  | { ok: false; errorKind: DataErrorKind; message: string };

export interface PublicHomepageData {
  totalPublishedShops: number;
  categories: PublicShopCategory[];
  featuredShops: PublicShopSummary[];
  recentUpdates: PublicShopSummary[];
  announcements: PublicShopAnnouncement[];
  evaluatedAtIso: string;
}

export interface PublicDirectoryData {
  shops: PublicShopSummary[];
  totalPublishedShops: number;
  totalMatchingShops: number;
  page: number;
  pageSize: number;
  totalPages: number;
  isTruncated: boolean;
  categories: PublicShopCategory[];
  zones: PublicCampusZone[];
  filters: PublicDirectoryFilters;
  evaluatedAtIso: string;
}
