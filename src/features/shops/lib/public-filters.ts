import type {
  DbPriceRange,
  DbShopType,
  PublicDirectoryFilters,
  PublicShopSummary,
  PublicSortOption,
  PublicStatusFilter,
} from "../types/public-shop";

export const SHOP_TYPE_LABELS: Record<DbShopType, string> = {
  restaurant: "Restaurant / Eatery",
  "cafe-canteen": "Café / Night Canteen",
  "retail-store": "Retail / Essentials Store",
  "print-stationery": "Print & Stationery",
  "repair-service": "Repair & Utility Shop",
};

export const PRICE_RANGE_LABELS: Record<DbPriceRange, string> = {
  budget: "₹ · Budget",
  moderate: "₹₹ · Moderate",
  higher: "₹₹₹ · Higher",
};

export const PUBLIC_STATUS_FILTER_OPTIONS: {
  value: Exclude<PublicStatusFilter, "all">;
  label: string;
}[] = [
  { value: "open", label: "Open now (confirmed or scheduled)" },
  { value: "busy", label: "Busy now (confirmed)" },
  { value: "temporarily_closed", label: "Temporarily unavailable" },
  { value: "closed", label: "Closed" },
  { value: "unknown", label: "Hours unknown" },
];

export const PUBLIC_PRICE_OPTIONS: { value: DbPriceRange; label: string }[] = [
  { value: "budget", label: "₹ · Budget-friendly" },
  { value: "moderate", label: "₹₹ · Moderate" },
  { value: "higher", label: "₹₹₹ · Higher range" },
];

export const PUBLIC_SHOP_TYPE_OPTIONS: { value: DbShopType; label: string }[] = [
  { value: "restaurant", label: "Restaurant / Eatery" },
  { value: "cafe-canteen", label: "Café / Night Canteen" },
  { value: "print-stationery", label: "Print & Stationery" },
  { value: "retail-store", label: "Retail / Essentials Store" },
  { value: "repair-service", label: "Repair & Utility Shop" },
];

export const PUBLIC_SORT_OPTIONS: { value: PublicSortOption; label: string }[] = [
  { value: "recommended", label: "Recommended" },
  { value: "name-asc", label: "Name: A–Z" },
  { value: "name-desc", label: "Name: Z–A" },
  { value: "newest", label: "Recently Added" },
  { value: "price-asc", label: "Price: Low to High" },
];

export const DEFAULT_PUBLIC_FILTERS: PublicDirectoryFilters = {
  q: "",
  category: "all",
  status: "all",
  price: "all",
  location: "all",
  type: "all",
  sort: "recommended",
  page: 1,
};

const VALID_STATUSES = new Set<string>([
  "open",
  "closed",
  "busy",
  "temporarily_closed",
  "unknown",
]);
const VALID_PRICES = new Set<string>(["budget", "moderate", "higher"]);
const VALID_TYPES = new Set<string>([
  "restaurant",
  "cafe-canteen",
  "retail-store",
  "print-stationery",
  "repair-service",
]);
const VALID_SORTS = new Set<string>([
  "recommended",
  "name-asc",
  "name-desc",
  "newest",
  "price-asc",
]);

export interface RawPublicSearchParams {
  q?: string | string[];
  category?: string | string[];
  status?: string | string[];
  price?: string | string[];
  location?: string | string[];
  type?: string | string[];
  sort?: string | string[];
  page?: string | string[];
}

function firstValue(v: string | string[] | undefined): string {
  if (Array.isArray(v)) return v[0] ?? "";
  return v ?? "";
}

function sanitizeSlugParam(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === "all") return "all";
  return /^[a-z0-9-]+$/.test(trimmed) ? trimmed : "all";
}

export function parsePublicDirectoryParams(
  raw: RawPublicSearchParams
): PublicDirectoryFilters {
  const q = firstValue(raw.q).trim().slice(0, 120);
  const category = sanitizeSlugParam(firstValue(raw.category));
  const rawStatus = firstValue(raw.status).trim().toLowerCase();
  // Map legacy Step 4 alias cleanly
  const normalizedStatus =
    rawStatus === "temporarily_unavailable" ? "temporarily_closed" : rawStatus;
  const price = firstValue(raw.price).trim().toLowerCase();
  const location = sanitizeSlugParam(firstValue(raw.location));
  const type = firstValue(raw.type).trim().toLowerCase();
  const sort = firstValue(raw.sort).trim().toLowerCase();
  const parsedPage = Number.parseInt(firstValue(raw.page), 10);
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  return {
    q,
    category,
    status: VALID_STATUSES.has(normalizedStatus)
      ? (normalizedStatus as PublicStatusFilter)
      : "all",
    price: VALID_PRICES.has(price) ? (price as DbPriceRange) : "all",
    location,
    type: VALID_TYPES.has(type) ? (type as DbShopType) : "all",
    sort: VALID_SORTS.has(sort) ? (sort as PublicSortOption) : "recommended",
    page,
  };
}

export function buildPublicDirectoryQueryString(
  filters: PublicDirectoryFilters
): string {
  const params = new URLSearchParams();
  const q = filters.q.trim();
  if (q) params.set("q", q);
  if (filters.category !== "all") params.set("category", filters.category);
  if (filters.status !== "all") params.set("status", filters.status);
  if (filters.price !== "all") params.set("price", filters.price);
  if (filters.location !== "all") params.set("location", filters.location);
  if (filters.type !== "all") params.set("type", filters.type);
  if (filters.sort !== "recommended") params.set("sort", filters.sort);
  if (filters.page > 1) params.set("page", String(filters.page));

  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export function countPublicSecondaryFilters(
  filters: PublicDirectoryFilters
): number {
  let count = 0;
  if (filters.status !== "all") count += 1;
  if (filters.price !== "all") count += 1;
  if (filters.location !== "all") count += 1;
  if (filters.type !== "all") count += 1;
  return count;
}

export function filterAndSortPublicShops(
  shops: PublicShopSummary[],
  filters: PublicDirectoryFilters
): PublicShopSummary[] {
  const needle = filters.q.trim().toLowerCase();

  const filtered = shops.filter((shop) => {
    if (filters.status !== "all") {
      if (filters.status === "open") {
        // Both open and manually marked busy shops are currently open for business.
        if (
          shop.effectiveStatus.status !== "open" &&
          shop.effectiveStatus.status !== "busy"
        ) {
          return false;
        }
      } else if (shop.effectiveStatus.status !== filters.status) {
        return false;
      }
    }

    if (needle) {
      const searchable = [
        shop.name,
        shop.shopTypeLabel,
        shop.shortDescription ?? "",
        shop.locationDescription ?? "",
        shop.zone?.name ?? "",
        ...shop.categories.map((c) => c.name),
        ...shop.offeringsPreview,
      ]
        .join(" ")
        .toLowerCase();

      if (!searchable.includes(needle)) return false;
    }

    return true;
  });

  const sorted = [...filtered];

  switch (filters.sort) {
    case "name-asc":
      sorted.sort((a, b) => a.name.localeCompare(b.name));
      break;
    case "name-desc":
      sorted.sort((a, b) => b.name.localeCompare(a.name));
      break;
    case "newest":
      sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      break;
    case "price-asc":
      sorted.sort((a, b) => {
        const priceA = a.startingPrice ?? Number.POSITIVE_INFINITY;
        const priceB = b.startingPrice ?? Number.POSITIVE_INFINITY;
        if (priceA !== priceB) return priceA - priceB;
        return a.name.localeCompare(b.name);
      });
      break;
    case "recommended":
    default:
      sorted.sort((a, b) => {
        const featuredDiff =
          Number(b.isFeatured) - Number(a.isFeatured);
        if (featuredDiff !== 0) return featuredDiff;
        const openA =
          a.effectiveStatus.status === "open" ||
          a.effectiveStatus.status === "busy";
        const openB =
          b.effectiveStatus.status === "open" ||
          b.effectiveStatus.status === "busy";
        if (openA !== openB) return Number(openB) - Number(openA);
        return a.name.localeCompare(b.name);
      });
      break;
  }

  return sorted;
}
