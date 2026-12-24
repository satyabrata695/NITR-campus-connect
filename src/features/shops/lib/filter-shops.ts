import {
  SHOP_AVAILABILITY_OPTIONS,
  SHOP_CATEGORIES,
  SHOP_LOCATION_OPTIONS,
  SHOP_PRICE_RANGE_OPTIONS,
  SHOP_SORT_OPTIONS,
  SHOP_TYPE_OPTIONS,
} from "../data/sample-shops";
import type {
  DirectoryFilterState,
  PriceRange,
  Shop,
  ShopAvailability,
  ShopCategorySlug,
  ShopLocationZone,
  ShopSortOption,
  ShopType,
} from "../types/shop";

export const DEFAULT_DIRECTORY_FILTERS: DirectoryFilterState = {
  q: "",
  category: "all",
  status: "all",
  price: "all",
  location: "all",
  type: "all",
  sort: "recommended",
};

const VALID_CATEGORIES = new Set<string>(SHOP_CATEGORIES.map((c) => c.slug));
const VALID_STATUSES = new Set<string>(
  SHOP_AVAILABILITY_OPTIONS.map((s) => s.value)
);
const VALID_PRICES = new Set<string>(
  SHOP_PRICE_RANGE_OPTIONS.map((p) => p.value)
);
const VALID_LOCATIONS = new Set<string>(
  SHOP_LOCATION_OPTIONS.map((l) => l.value)
);
const VALID_TYPES = new Set<string>(SHOP_TYPE_OPTIONS.map((t) => t.value));
const VALID_SORTS = new Set<string>(SHOP_SORT_OPTIONS.map((s) => s.value));

export interface RawDirectorySearchParams {
  q?: string | string[];
  category?: string | string[];
  status?: string | string[];
  price?: string | string[];
  location?: string | string[];
  type?: string | string[];
  sort?: string | string[];
}

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export function parseDirectorySearchParams(
  raw: RawDirectorySearchParams
): DirectoryFilterState {
  const q = firstParam(raw.q).trim();
  const category = firstParam(raw.category);
  const status = firstParam(raw.status);
  const price = firstParam(raw.price);
  const location = firstParam(raw.location);
  const type = firstParam(raw.type);
  const sort = firstParam(raw.sort);

  return {
    q,
    category: VALID_CATEGORIES.has(category)
      ? (category as ShopCategorySlug)
      : "all",
    status: VALID_STATUSES.has(status) ? (status as ShopAvailability) : "all",
    price: VALID_PRICES.has(price) ? (price as PriceRange) : "all",
    location: VALID_LOCATIONS.has(location)
      ? (location as ShopLocationZone)
      : "all",
    type: VALID_TYPES.has(type) ? (type as ShopType) : "all",
    sort: VALID_SORTS.has(sort) ? (sort as ShopSortOption) : "recommended",
  };
}

export function buildDirectoryQueryString(
  filters: DirectoryFilterState
): string {
  const params = new URLSearchParams();
  const trimmedQ = filters.q.trim();

  if (trimmedQ) params.set("q", trimmedQ);
  if (filters.category !== "all") params.set("category", filters.category);
  if (filters.status !== "all") params.set("status", filters.status);
  if (filters.price !== "all") params.set("price", filters.price);
  if (filters.location !== "all") params.set("location", filters.location);
  if (filters.type !== "all") params.set("type", filters.type);
  if (filters.sort !== "recommended") params.set("sort", filters.sort);

  const query = params.toString();
  return query ? `?${query}` : "";
}

export function countActiveSecondaryFilters(
  filters: DirectoryFilterState
): number {
  let count = 0;
  if (filters.status !== "all") count += 1;
  if (filters.price !== "all") count += 1;
  if (filters.location !== "all") count += 1;
  if (filters.type !== "all") count += 1;
  return count;
}

export function hasAnyActiveFilter(filters: DirectoryFilterState): boolean {
  return (
    filters.q.trim().length > 0 ||
    filters.category !== "all" ||
    countActiveSecondaryFilters(filters) > 0
  );
}

export function filterAndSortShops(
  shops: Shop[],
  filters: DirectoryFilterState
): Shop[] {
  const needle = filters.q.trim().toLowerCase();

  const filtered = shops.filter((shop) => {
    if (filters.category !== "all" && shop.categorySlug !== filters.category) {
      return false;
    }
    if (filters.status !== "all" && shop.availability !== filters.status) {
      return false;
    }
    if (filters.price !== "all" && shop.priceRange !== filters.price) {
      return false;
    }
    if (
      filters.location !== "all" &&
      shop.location.zone !== filters.location
    ) {
      return false;
    }
    if (filters.type !== "all" && shop.shopType !== filters.type) {
      return false;
    }

    if (needle) {
      const searchable = [
        shop.name,
        shop.categoryLabel,
        shop.shopTypeLabel,
        shop.shortDescription,
        shop.location.landmark,
        shop.location.zoneLabel,
        ...shop.offerings,
      ]
        .join(" ")
        .toLowerCase();

      if (!searchable.includes(needle)) {
        return false;
      }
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
      sorted.sort((a, b) => b.addedAt.localeCompare(a.addedAt));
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
        const featuredDiff = Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured));
        if (featuredDiff !== 0) return featuredDiff;
        const openDiff =
          Number(b.availability === "open") - Number(a.availability === "open");
        if (openDiff !== 0) return openDiff;
        return a.name.localeCompare(b.name);
      });
      break;
  }

  return sorted;
}
