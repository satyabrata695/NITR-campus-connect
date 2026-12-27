"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowUpDown,
  Info,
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
import { Pagination } from "@/components/ui/pagination";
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
import { AUTH_ROUTES, PUBLIC_ROUTES } from "@/config/routes";
import { cn } from "@/lib/utils";
import {
  buildPublicDirectoryQueryString,
  countPublicSecondaryFilters,
  DEFAULT_PUBLIC_FILTERS,
  PUBLIC_PRICE_OPTIONS,
  PUBLIC_SHOP_TYPE_OPTIONS,
  PUBLIC_SORT_OPTIONS,
  PUBLIC_STATUS_FILTER_OPTIONS,
} from "../lib/public-filters";
import type {
  PublicDirectoryData,
  PublicDirectoryFilters,
  PublicSortOption,
} from "../types/public-shop";
import { PublicFilterControls } from "./public-filter-controls";

interface PublicDirectoryClientProps {
  data: PublicDirectoryData;
}

export function PublicDirectoryClient({ data }: PublicDirectoryClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = React.useTransition();
  const [searchInput, setSearchInput] = React.useState(data.filters.q);
  const [mobileFiltersOpen, setMobileFiltersOpen] = React.useState(false);

  const filters = data.filters;

  React.useEffect(() => {
    setSearchInput(data.filters.q);
  }, [data.filters.q]);

  const navigateWithFilters = React.useCallback(
    (next: PublicDirectoryFilters) => {
      const qs = buildPublicDirectoryQueryString(next);
      startTransition(() => {
        router.replace(`${pathname}${qs}`, { scroll: false });
      });
    },
    [pathname, router]
  );

  const updateFilters = React.useCallback(
    (patch: Partial<PublicDirectoryFilters>) => {
      navigateWithFilters({
        ...filters,
        ...patch,
      });
    },
    [filters, navigateWithFilters]
  );

  // Debounce search text changes so typing does not trigger excessive server requests.
  React.useEffect(() => {
    const trimmedInput = searchInput.trim();
    if (trimmedInput === filters.q.trim()) return;
    const timer = window.setTimeout(() => {
      updateFilters({ q: trimmedInput, page: 1 });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, filters.q, updateFilters]);

  const handleSearchSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    updateFilters({ q: searchInput.trim(), page: 1 });
  };

  const resetAllFilters = React.useCallback(() => {
    setSearchInput("");
    navigateWithFilters(DEFAULT_PUBLIC_FILTERS);
  }, [navigateWithFilters]);

  const secondaryFilterCount = countPublicSecondaryFilters(filters);
  const hasAnyActive =
    filters.q.trim().length > 0 ||
    filters.category !== "all" ||
    secondaryFilterCount > 0;

  const selectedCategory = data.categories.find(
    (c) => c.slug === filters.category
  );

  const activeChips: { key: string; label: string; onRemove: () => void }[] = [];
  if (filters.q.trim()) {
    activeChips.push({
      key: "q",
      label: `Search: "${filters.q.trim()}"`,
      onRemove: () => {
        setSearchInput("");
        updateFilters({ q: "", page: 1 });
      },
    });
  }
  if (filters.category !== "all") {
    activeChips.push({
      key: "category",
      label: selectedCategory?.name ?? filters.category,
      onRemove: () => updateFilters({ category: "all", page: 1 }),
    });
  }
  if (filters.status !== "all") {
    const label =
      PUBLIC_STATUS_FILTER_OPTIONS.find((s) => s.value === filters.status)
        ?.label ?? filters.status;
    activeChips.push({
      key: "status",
      label,
      onRemove: () => updateFilters({ status: "all", page: 1 }),
    });
  }
  if (filters.price !== "all") {
    const label =
      PUBLIC_PRICE_OPTIONS.find((p) => p.value === filters.price)?.label ??
      filters.price;
    activeChips.push({
      key: "price",
      label,
      onRemove: () => updateFilters({ price: "all", page: 1 }),
    });
  }
  if (filters.location !== "all") {
    const zoneName =
      data.zones.find((z) => z.slug === filters.location)?.name ??
      filters.location;
    activeChips.push({
      key: "location",
      label: zoneName,
      onRemove: () => updateFilters({ location: "all", page: 1 }),
    });
  }
  if (filters.type !== "all") {
    const label =
      PUBLIC_SHOP_TYPE_OPTIONS.find((t) => t.value === filters.type)?.label ??
      filters.type;
    activeChips.push({
      key: "type",
      label,
      onRemove: () => updateFilters({ type: "all", page: 1 }),
    });
  }

  return (
    <div className="space-y-6">
      {/* Search Bar */}
      <div className="rounded-xl border border-border bg-card p-3 shadow-xs">
        <form
          onSubmit={handleSearchSubmit}
          role="search"
          aria-label="Search published campus shops"
          className="flex flex-col gap-2.5 sm:flex-row sm:items-center"
        >
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search by shop name, menu item, service, category, or zone..."
              aria-label="Search campus shops"
              className="h-11 pr-9 pl-9"
            />
            {searchInput ? (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  updateFilters({ q: "", page: 1 });
                }}
                aria-label="Clear search query"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          <Button type="submit" className="h-11 sm:px-5">
            Search
          </Button>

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
                  Filter published listings by opening status, price range, campus zone, or shop type.
                </SheetDescription>
              </SheetHeader>
              <PublicFilterControls
                filters={filters}
                zones={data.zones}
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
                  Show {data.totalMatchingShops} result
                  {data.totalMatchingShops === 1 ? "" : "s"}
                </Button>
              </div>
            </SheetContent>
          </Sheet>
        </form>
      </div>

      {/* Category Filter Pills from Database */}
      <div
        role="tablist"
        aria-label="Shop categories"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
      >
        <button
          type="button"
          role="tab"
          aria-selected={filters.category === "all"}
          onClick={() => updateFilters({ category: "all", page: 1 })}
          className={cn(
            "shrink-0 cursor-pointer rounded-full border px-3.5 py-2 text-xs font-medium transition-colors duration-150 sm:text-sm",
            filters.category === "all"
              ? "border-primary bg-primary text-primary-foreground shadow-xs"
              : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-muted"
          )}
        >
          All Shops ({data.totalPublishedShops})
        </button>

        {data.categories.map((category) => {
          const isSelected = filters.category === category.slug;
          return (
            <button
              key={category.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => updateFilters({ category: category.slug, page: 1 })}
              className={cn(
                "shrink-0 cursor-pointer rounded-full border px-3.5 py-2 text-xs font-medium transition-colors duration-150 sm:text-sm",
                isSelected
                  ? "border-primary bg-primary text-primary-foreground shadow-xs"
                  : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-muted"
              )}
            >
              {category.name} ({category.publishedShopCount})
            </button>
          );
        })}
      </div>

      {data.isTruncated ? (
        <div
          role="note"
          className="flex items-start gap-2 rounded-lg border border-warning-border bg-warning-subtle px-4 py-2.5 text-xs text-warning"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            Showing the first 200 matching published shops. Narrow your category,
            zone, or shop-type filters to explore specific areas.
          </p>
        </div>
      ) : null}

      {/* Main Grid: Desktop Sidebar + Results Column */}
      <div className="grid items-start gap-8 lg:grid-cols-12">
        <aside
          aria-label="Directory filters"
          className="hidden rounded-xl border border-border bg-card p-5 shadow-xs lg:sticky lg:top-22 lg:col-span-3 lg:block"
        >
          <PublicFilterControls
            filters={filters}
            zones={data.zones}
            activeCount={secondaryFilterCount}
            onUpdate={updateFilters}
            onResetAll={resetAllFilters}
            idPrefix="desktop"
          />
        </aside>

        <div
          aria-busy={isPending}
          className={cn(
            "min-w-0 space-y-5 transition-opacity lg:col-span-9",
            isPending && "opacity-70"
          )}
        >
          {/* Result Count + Sort Bar */}
          <div className="flex flex-col gap-3 rounded-lg border border-border bg-card/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              Showing{" "}
              <span className="font-semibold text-foreground tabular-nums">
                {data.shops.length}
              </span>{" "}
              of{" "}
              <span className="font-semibold text-foreground tabular-nums">
                {data.totalMatchingShops}
              </span>{" "}
              matching shop{data.totalMatchingShops === 1 ? "" : "s"}
              {isPending ? " · Updating..." : ""}
            </p>

            <div className="flex items-center gap-2">
              <ArrowUpDown
                className="h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span className="whitespace-nowrap text-xs font-medium text-muted-foreground">
                Sort by
              </span>
              <Select
                value={filters.sort}
                onValueChange={(value) =>
                  updateFilters({ sort: value as PublicSortOption, page: 1 })
                }
              >
                <SelectTrigger
                  aria-label="Sort shops"
                  className="h-9 w-48 text-xs sm:text-sm"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PUBLIC_SORT_OPTIONS.map((option) => (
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

          {/* Results or Honest Empty States */}
          {data.totalPublishedShops === 0 ? (
            <EmptyState
              icon={<Store className="h-5 w-5" aria-hidden="true" />}
              title="No published campus shops yet"
              description="The directory is connected to the live database, and no verified shops have been published yet. Genuine campus listings will appear here once added and verified."
              action={
                <div className="flex flex-wrap justify-center gap-2.5">
                  <Button asChild size="sm">
                    <Link href={AUTH_ROUTES.SHOPKEEPER_REQUEST}>
                      Request Shopkeeper Access
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <Link href={PUBLIC_ROUTES.HOME}>Back to Homepage</Link>
                  </Button>
                </div>
              }
            />
          ) : data.shops.length > 0 ? (
            <>
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {data.shops.map((shop) => (
                  <Link
                    key={shop.id}
                    href={PUBLIC_ROUTES.SHOP_DETAIL(shop.slug)}
                    className="block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <ShopCard
                      showImage
                      imageUrl={shop.coverImage?.url ?? null}
                      imageAlt={shop.coverImage?.altText ?? shop.name}
                      mediaFallbackLabel={
                        shop.primaryCategory?.name ?? shop.shopTypeLabel
                      }
                      mediaFallbackSublabel="No photo uploaded yet"
                      name={shop.name}
                      category={
                        shop.primaryCategory?.name ?? shop.shopTypeLabel
                      }
                      description={shop.shortDescription ?? undefined}
                      offerings={shop.offeringsPreview}
                      location={
                        shop.locationDescription && shop.zone
                          ? `${shop.locationDescription} · ${shop.zone.name}`
                          : shop.locationDescription ??
                            shop.zone?.name ??
                            "Location details pending"
                      }
                      hours={shop.effectiveStatus.todayHoursSummary}
                      status={shop.effectiveStatus.status}
                      statusLabel={shop.effectiveStatus.label}
                      statusSourceNote={
                        shop.effectiveStatus.statusSummaryLine ??
                        shop.effectiveStatus.sourceLabel
                      }
                      statusMessage={
                        shop.effectiveStatus.isConfirmed
                          ? shop.effectiveStatus.message
                          : null
                      }
                      startingPrice={shop.startingPrice}
                      startingPriceCurrency={shop.startingPriceCurrency}
                      priceRangeLabel={shop.priceRangeLabel ?? undefined}
                      tag={shop.isFeatured ? "featured" : undefined}
                    />
                  </Link>
                ))}
              </div>

              {data.totalPages > 1 ? (
                <div className="pt-2">
                  <Pagination
                    currentPage={data.page}
                    totalPages={data.totalPages}
                    onPageChange={(nextPage) => {
                      updateFilters({ page: nextPage });
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  />
                </div>
              ) : null}
            </>
          ) : (
            <EmptyState
              icon={<Store className="h-5 w-5" aria-hidden="true" />}
              title={
                filters.q.trim() &&
                filters.category === "all" &&
                secondaryFilterCount === 0
                  ? `No shops found for "${filters.q.trim()}"`
                  : selectedCategory &&
                      !filters.q.trim() &&
                      secondaryFilterCount === 0
                    ? `No published shops in ${selectedCategory.name}`
                    : "No shops match your selected filters"
              }
              description="Try clearing your search or adjusting one or more filters to browse all published campus listings."
              action={
                hasAnyActive ? (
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
