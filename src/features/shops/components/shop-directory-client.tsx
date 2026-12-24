"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowUpDown,
  Search,
  SlidersHorizontal,
  Store,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/layout/state-blocks";
import { ShopCard } from "@/components/shared/campus-cards";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { PUBLIC_ROUTES } from "@/config/routes";
import { cn } from "@/lib/utils";
import {
  SHOP_AVAILABILITY_OPTIONS,
  SHOP_CATEGORIES,
  SHOP_LOCATION_OPTIONS,
  SHOP_PRICE_RANGE_OPTIONS,
  SHOP_SORT_OPTIONS,
  SHOP_TYPE_OPTIONS,
} from "../data/sample-shops";
import {
  buildDirectoryQueryString,
  countActiveSecondaryFilters,
  DEFAULT_DIRECTORY_FILTERS,
  filterAndSortShops,
  hasAnyActiveFilter,
} from "../lib/filter-shops";
import type {
  DirectoryFilterState,
  Shop,
  ShopCategorySlug,
  ShopSortOption,
} from "../types/shop";
import { ShopFilterControls } from "./shop-filter-controls";

interface ShopDirectoryClientProps {
  shops: Shop[];
  initialFilters: DirectoryFilterState;
}

export function ShopDirectoryClient({
  shops,
  initialFilters,
}: ShopDirectoryClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [filters, setFilters] =
    React.useState<DirectoryFilterState>(initialFilters);
  const [mobileFiltersOpen, setMobileFiltersOpen] = React.useState(false);

  // Sync local state if URL navigation changes initialFilters
  React.useEffect(() => {
    setFilters(initialFilters);
  }, [initialFilters]);

  const syncUrl = React.useCallback(
    (next: DirectoryFilterState) => {
      const qs = buildDirectoryQueryString(next);
      router.replace(`${pathname}${qs}`, { scroll: false });
    },
    [pathname, router]
  );

  const updateFilters = React.useCallback(
    (patch: Partial<DirectoryFilterState>) => {
      setFilters((prev) => {
        const next = { ...prev, ...patch };
        syncUrl(next);
        return next;
      });
    },
    [syncUrl]
  );

  const resetAllFilters = React.useCallback(() => {
    setFilters(DEFAULT_DIRECTORY_FILTERS);
    syncUrl(DEFAULT_DIRECTORY_FILTERS);
  }, [syncUrl]);

  const filteredShops = React.useMemo(
    () => filterAndSortShops(shops, filters),
    [shops, filters]
  );

  const secondaryFilterCount = countActiveSecondaryFilters(filters);
  const anyActiveFilter = hasAnyActiveFilter(filters);

  const selectedCategoryObj = SHOP_CATEGORIES.find(
    (c) => c.slug === filters.category
  );

  const activeChips = React.useMemo(() => {
    const chips: { key: string; label: string; onRemove: () => void }[] = [];

    if (filters.q.trim()) {
      chips.push({
        key: "q",
        label: `Search: "${filters.q.trim()}"`,
        onRemove: () => updateFilters({ q: "" }),
      });
    }
    if (selectedCategoryObj) {
      chips.push({
        key: "category",
        label: selectedCategoryObj.label,
        onRemove: () => updateFilters({ category: "all" }),
      });
    }
    if (filters.status !== "all") {
      const label =
        SHOP_AVAILABILITY_OPTIONS.find((s) => s.value === filters.status)
          ?.label ?? filters.status;
      chips.push({
        key: "status",
        label,
        onRemove: () => updateFilters({ status: "all" }),
      });
    }
    if (filters.price !== "all") {
      const label =
        SHOP_PRICE_RANGE_OPTIONS.find((p) => p.value === filters.price)
          ?.label ?? filters.price;
      chips.push({
        key: "price",
        label,
        onRemove: () => updateFilters({ price: "all" }),
      });
    }
    if (filters.location !== "all") {
      const label =
        SHOP_LOCATION_OPTIONS.find((l) => l.value === filters.location)
          ?.label ?? filters.location;
      chips.push({
        key: "location",
        label,
        onRemove: () => updateFilters({ location: "all" }),
      });
    }
    if (filters.type !== "all") {
      const label =
        SHOP_TYPE_OPTIONS.find((t) => t.value === filters.type)?.label ??
        filters.type;
      chips.push({
        key: "type",
        label,
        onRemove: () => updateFilters({ type: "all" }),
      });
    }

    return chips;
  }, [filters, selectedCategoryObj, updateFilters]);

  const getEmptyStateContent = () => {
    if (filters.q.trim() && secondaryFilterCount === 0 && filters.category === "all") {
      return {
        title: `No shops found for "${filters.q.trim()}"`,
        description:
          "Try searching with a broader term like coffee, printing, thali, stationery, or a campus zone.",
      };
    }
    if (selectedCategoryObj && !filters.q.trim() && secondaryFilterCount === 0) {
      return {
        title: `No listings in ${selectedCategoryObj.label}`,
        description:
          "There are currently no demonstration listings matching this category. Try exploring All Shops.",
      };
    }
    return {
      title: "No shops match your selected filters",
      description:
        "Try removing one or more filters or resetting your search to see all available sample campus listings.",
    };
  };

  return (
    <div className="space-y-6">
      {/* Search Bar */}
      <div className="rounded-xl border border-border bg-card p-3 shadow-xs">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={filters.q}
              onChange={(event) => updateFilters({ q: event.target.value })}
              placeholder="Search by shop name, coffee, printing, thali, location..."
              aria-label="Search campus shops"
              className="h-11 pr-9 pl-9"
            />
            {filters.q ? (
              <button
                type="button"
                onClick={() => updateFilters({ q: "" })}
                aria-label="Clear search query"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          {/* Mobile Filter Trigger */}
          <Sheet open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
            <SheetTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className="h-11 justify-center lg:hidden"
              >
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                <span>Filters</span>
                {secondaryFilterCount > 0 ? (
                  <Badge variant="default" className="ml-1 px-1.5 py-0 text-[11px]">
                    {secondaryFilterCount}
                  </Badge>
                ) : null}
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="overflow-y-auto">
              <SheetHeader className="mb-5">
                <SheetTitle>Filter Campus Shops</SheetTitle>
                <SheetDescription>
                  Narrow down sample listings by status, price, location, or shop type.
                </SheetDescription>
              </SheetHeader>
              <ShopFilterControls
                filters={filters}
                activeCount={secondaryFilterCount}
                onUpdate={updateFilters}
                onResetAll={resetAllFilters}
                idPrefix="mobile"
              />
              <div className="mt-6 border-t border-border pt-4">
                <Button
                  type="button"
                  className="w-full"
                  onClick={() => setMobileFiltersOpen(false)}
                >
                  Show {filteredShops.length} result
                  {filteredShops.length === 1 ? "" : "s"}
                </Button>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>

      {/* Category Filter Strip (Horizontally scrollable on mobile, wraps cleanly on desktop) */}
      <div
        role="tablist"
        aria-label="Shop categories"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
      >
        <button
          type="button"
          role="tab"
          aria-selected={filters.category === "all"}
          onClick={() => updateFilters({ category: "all" })}
          className={cn(
            "shrink-0 cursor-pointer rounded-full border px-3.5 py-2 text-xs font-medium transition-colors duration-150 sm:text-sm",
            filters.category === "all"
              ? "border-primary bg-primary text-primary-foreground shadow-xs"
              : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-muted"
          )}
        >
          All Shops ({shops.length})
        </button>

        {SHOP_CATEGORIES.map((category) => {
          const isSelected = filters.category === category.slug;
          return (
            <button
              key={category.slug}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() =>
                updateFilters({ category: category.slug as ShopCategorySlug })
              }
              className={cn(
                "shrink-0 cursor-pointer rounded-full border px-3.5 py-2 text-xs font-medium transition-colors duration-150 sm:text-sm",
                isSelected
                  ? "border-primary bg-primary text-primary-foreground shadow-xs"
                  : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-muted"
              )}
            >
              {category.label}
            </button>
          );
        })}
      </div>

      {/* Main Directory Grid: Desktop Sidebar + Listings Column */}
      <div className="grid items-start gap-8 lg:grid-cols-12">
        {/* Desktop Sidebar */}
        <aside
          aria-label="Directory filters"
          className="hidden rounded-xl border border-border bg-card p-5 shadow-xs lg:sticky lg:top-22 lg:col-span-3 lg:block"
        >
          <ShopFilterControls
            filters={filters}
            activeCount={secondaryFilterCount}
            onUpdate={updateFilters}
            onResetAll={resetAllFilters}
            idPrefix="desktop"
          />
        </aside>

        {/* Results Column */}
        <div className="min-w-0 space-y-5 lg:col-span-9">
          {/* Toolbar: Result Count + Sort */}
          <div className="flex flex-col gap-3 rounded-lg border border-border bg-card/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              Showing{" "}
              <span className="font-semibold text-foreground tabular-nums">
                {filteredShops.length}
              </span>{" "}
              of{" "}
              <span className="font-semibold text-foreground tabular-nums">
                {shops.length}
              </span>{" "}
              sample listings
            </p>

            <div className="flex items-center gap-2">
              <ArrowUpDown
                className="h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">
                Sort by
              </span>
              <Select
                value={filters.sort}
                onValueChange={(value) =>
                  updateFilters({ sort: value as ShopSortOption })
                }
              >
                <SelectTrigger
                  aria-label="Sort shops"
                  className="h-9 w-48 text-xs sm:text-sm"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SHOP_SORT_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Active Filter Chips */}
          {activeChips.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {activeChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={chip.onRemove}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground transition-colors hover:border-primary/40 hover:bg-muted"
                >
                  <span>{chip.label}</span>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              ))}
              <Button
                type="button"
                variant="link"
                size="sm"
                onClick={resetAllFilters}
                className="h-7 px-2 text-xs"
              >
                Clear all filters
              </Button>
            </div>
          ) : null}

          {/* Shop Grid or Contextual Empty State */}
          {filteredShops.length > 0 ? (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {filteredShops.map((shop) => (
                <Link
                  key={shop.id}
                  href={PUBLIC_ROUTES.SHOP_DETAIL(shop.slug)}
                  className="block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <ShopCard
                    showImage
                    imageUrl={shop.imageUrl}
                    imageAlt={shop.imageAlt}
                    name={shop.name}
                    category={shop.categoryLabel}
                    description={shop.shortDescription}
                    offerings={shop.offerings}
                    location={`${shop.location.landmark} · ${shop.location.zoneLabel}`}
                    hours={shop.hoursLabel}
                    status={shop.availability}
                    startingPrice={shop.startingPrice}
                    priceRangeLabel={shop.priceRangeLabel}
                    rating={shop.verifiedRating}
                    reviewCount={shop.verifiedReviewCount}
                    tag={
                      shop.isFeatured
                        ? "featured"
                        : shop.isNew
                          ? "new"
                          : undefined
                    }
                  />
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<Store className="h-5 w-5" aria-hidden="true" />}
              title={getEmptyStateContent().title}
              description={getEmptyStateContent().description}
              action={
                anyActiveFilter ? (
                  <Button type="button" onClick={resetAllFilters}>
                    Clear all filters
                  </Button>
                ) : undefined
              }
            />
          )}
        </div>
      </div>
    </div>
  );
}
