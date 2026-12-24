import type { OpeningStatus } from "@/components/shared/status-indicators";

export type ShopCategorySlug =
  | "restaurants-food"
  | "cafes-snacks"
  | "stationery-bookshops"
  | "printing-photocopy"
  | "grocery-daily-needs"
  | "clothing-accessories"
  | "electronics-repair"
  | "other-shops";

export interface ShopCategory {
  slug: ShopCategorySlug;
  label: string;
  description: string;
}

export type ShopAvailability = OpeningStatus;

export type PriceRange = "budget" | "moderate" | "higher";

export type ShopLocationZone =
  | "central-campus"
  | "academic-zone"
  | "hostel-zone"
  | "back-post-area"
  | "campus-market";

export interface ShopLocation {
  zone: ShopLocationZone;
  zoneLabel: string;
  landmark: string;
}

export type ShopType =
  | "restaurant"
  | "cafe-canteen"
  | "retail-store"
  | "print-stationery"
  | "repair-service";

export type ShopSortOption =
  | "recommended"
  | "name-asc"
  | "name-desc"
  | "newest"
  | "price-asc";

/**
 * Supabase-ready domain model for campus shop directory listings.
 * Demonstration data conforms to this exact interface so future database
 * queries can replace sample data without rewriting UI components.
 */
export interface Shop {
  id: string;
  slug: string;
  name: string;
  categorySlug: ShopCategorySlug;
  categoryLabel: string;
  shopType: ShopType;
  shopTypeLabel: string;
  shortDescription: string;
  offerings: string[];
  location: ShopLocation;
  hoursLabel: string;
  availability: ShopAvailability;
  priceRange: PriceRange;
  priceRangeLabel: string;
  startingPrice?: number;
  imageUrl?: string;
  imageAlt?: string;
  /** Populate only when backed by verified student reviews. */
  verifiedRating?: number;
  verifiedReviewCount?: number;
  isFeatured?: boolean;
  isNew?: boolean;
  addedAt: string;
  isSample: boolean;
}

export interface DirectoryFilterState {
  q: string;
  category: ShopCategorySlug | "all";
  status: ShopAvailability | "all";
  price: PriceRange | "all";
  location: ShopLocationZone | "all";
  type: ShopType | "all";
  sort: ShopSortOption;
}

export type DayOfWeek =
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

export interface OperatingSession {
  /** 24-hour HH:mm format, e.g. "08:00" or "21:00" */
  open: string;
  /** 24-hour HH:mm format, e.g. "22:00" or "02:00" */
  close: string;
  /** True when closing time rolls past midnight into the next calendar day */
  isOvernight?: boolean;
}

export interface OperatingDaySchedule {
  day: DayOfWeek;
  label: string;
  isClosed: boolean;
  sessions: OperatingSession[];
  note?: string;
}

export type CatalogMode = "menu" | "products" | "services";

export type DietaryType = "veg" | "non-veg" | "egg";

export type CatalogItemAvailability =
  | "available"
  | "low_stock"
  | "out_of_stock";

export interface CatalogCategory {
  id: string;
  name: string;
  description?: string;
}

export interface CatalogItem {
  id: string;
  categoryId: string;
  name: string;
  description: string;
  price: number;
  originalPrice?: number;
  unit?: string;
  availability: CatalogItemAvailability;
  dietary?: DietaryType;
  isFeatured?: boolean;
  isNew?: boolean;
  imageUrl?: string;
}

export interface ShopAnnouncement {
  id: string;
  title: string;
  summary: string;
  publishedAt: string;
}

/**
 * Extended Supabase-ready profile model for /shops/[slug].
 * Builds directly on Shop without duplicating base fields.
 */
export interface ShopDetail extends Shop {
  longDescription: string;
  catalogMode: CatalogMode;
  catalogCategories: CatalogCategory[];
  catalogItems: CatalogItem[];
  operatingHours: OperatingDaySchedule[];
  locationDescription: string;
  contactNote: string;
  lastUpdatedLabel: string;
  announcements: ShopAnnouncement[];
}
