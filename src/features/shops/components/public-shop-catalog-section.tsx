"use client";

import * as React from "react";
import {
  CalendarClock,
  Clock,
  Info,
  Package,
  Search,
  Sparkles,
  Tag,
  Utensils,
  Wrench,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/layout/state-blocks";
import { PriceDisplay } from "@/components/shared/display-blocks";
import { ItemAvailabilityBadge } from "@/components/shared/status-indicators";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { AuthorizedImage } from "@/features/media/components/authorized-image";
import { formatCampusTimestamp } from "@/features/shops/lib/effective-status";
import { cn } from "@/lib/utils";
import type {
  DbCatalogMode,
  DbDietaryType,
  EffectiveShopStatus,
  PublicCatalogCategory,
  PublicCatalogItem,
} from "../types/public-shop";

interface PublicShopCatalogSectionProps {
  catalogMode: DbCatalogMode;
  categories: PublicCatalogCategory[];
  items: PublicCatalogItem[];
  shopEffectiveStatus?: EffectiveShopStatus;
}

const CATALOG_COPY: Record<
  DbCatalogMode,
  {
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    emptyTitle: string;
    emptyDescription: string;
    Icon: typeof Utensils;
  }
> = {
  menu: {
    title: "Menu & Prices",
    subtitle:
      "Published dishes, prices, dietary indicators, and item availability.",
    searchPlaceholder: "Search dishes, snacks, or drinks...",
    emptyTitle: "Menu or product information has not been added yet.",
    emptyDescription:
      "Menu categories and prices will appear here once updated by the shop.",
    Icon: Utensils,
  },
  products: {
    title: "Products & Supplies",
    subtitle:
      "Published products, unit prices, and current stock availability.",
    searchPlaceholder: "Search notebooks, supplies, or products...",
    emptyTitle: "Menu or product information has not been added yet.",
    emptyDescription:
      "Product listings and prices will appear here once updated by the shop.",
    Icon: Package,
  },
  services: {
    title: "Services & Rates",
    subtitle:
      "Published service rate card and indicative pricing.",
    searchPlaceholder: "Search services or rates...",
    emptyTitle: "Menu or product information has not been added yet.",
    emptyDescription:
      "Service descriptions and rates will appear here once updated by the shop.",
    Icon: Wrench,
  },
};

function formatPriceUpdatedIst(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

function DietaryIndicator({ dietary }: { dietary: DbDietaryType }) {
  const styles: Record<
    DbDietaryType,
    { label: string; border: string; dot: string }
  > = {
    veg: {
      label: "Veg",
      border: "border-status-open",
      dot: "bg-status-open",
    },
    "non-veg": {
      label: "Non-Veg",
      border: "border-destructive",
      dot: "bg-destructive",
    },
    egg: {
      label: "Egg",
      border: "border-warning",
      dot: "bg-warning",
    },
    vegan: {
      label: "Vegan",
      border: "border-primary",
      dot: "bg-primary",
    },
  };

  const config = styles[dietary];

  return (
    <span
      title={config.label}
      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground"
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border",
          config.border
        )}
      >
        <span className={cn("h-1.5 w-1.5 rounded-full", config.dot)} />
      </span>
      <span>{config.label}</span>
    </span>
  );
}

export function PublicShopCatalogSection({
  catalogMode,
  categories,
  items,
  shopEffectiveStatus,
}: PublicShopCatalogSectionProps) {
  const [selectedCategory, setSelectedCategory] = React.useState<string>("all");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [availableOnly, setAvailableOnly] = React.useState(false);

  const copy = CATALOG_COPY[catalogMode];
  const HeaderIcon = copy.Icon;
  const shopIsNotOpen = Boolean(
    shopEffectiveStatus &&
      shopEffectiveStatus.status !== "open" &&
      shopEffectiveStatus.status !== "busy"
  );

  const filteredItems = React.useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();

    return items.filter((item) => {
      if (selectedCategory !== "all" && item.categoryId !== selectedCategory) {
        return false;
      }
      if (availableOnly && item.availabilityStatus !== "available") {
        return false;
      }
      if (needle) {
        const text =
          `${item.name} ${item.description ?? ""} ${item.availabilityMessage ?? ""}`.toLowerCase();
        if (!text.includes(needle)) return false;
      }
      return true;
    });
  }, [items, selectedCategory, searchQuery, availableOnly]);

  const groupedByCategory = React.useMemo(() => {
    return categories
      .map((category) => ({
        category,
        items: filteredItems.filter((item) => item.categoryId === category.id),
      }))
      .filter((group) => group.items.length > 0);
  }, [categories, filteredItems]);

  const hasActiveFilter =
    selectedCategory !== "all" ||
    searchQuery.trim().length > 0 ||
    availableOnly;

  const resetFilters = () => {
    setSelectedCategory("all");
    setSearchQuery("");
    setAvailableOnly(false);
  };

  if (items.length === 0) {
    return (
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 font-heading text-xl font-bold text-foreground sm:text-2xl">
          <HeaderIcon className="h-5 w-5 text-primary" aria-hidden="true" />
          {copy.title}
        </h2>
        <EmptyState
          icon={<HeaderIcon className="h-5 w-5" aria-hidden="true" />}
          title={copy.emptyTitle}
          description={copy.emptyDescription}
        />
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-heading text-xl font-bold text-foreground sm:text-2xl">
            <HeaderIcon className="h-5 w-5 text-primary" aria-hidden="true" />
            {copy.title}
          </h2>
          <Badge variant="outline" className="tabular-nums">
            {items.length} item{items.length === 1 ? "" : "s"}
          </Badge>
        </div>
        <p className="text-sm text-muted-foreground">{copy.subtitle}</p>
      </div>

      {/* Explicit separation between shop opening status and item stock availability */}
      {shopIsNotOpen && shopEffectiveStatus ? (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-xl border border-border bg-secondary/45 px-4 py-3 text-xs leading-relaxed text-foreground"
        >
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-primary"
            aria-hidden="true"
          />
          <p>
            <strong className="font-semibold">
              Shop status: {shopEffectiveStatus.label}.
            </strong>{" "}
            Item availability below reflects catalogue stock separately from
            opening hours
            {shopEffectiveStatus.nextTransitionLabel
              ? ` — ${shopEffectiveStatus.nextTransitionLabel}.`
              : " — items marked Available can be purchased once the shop is open."}
          </p>
        </div>
      ) : null}

      {/* Search + Available Only */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder={copy.searchPlaceholder}
            aria-label={copy.searchPlaceholder}
            className="h-10 pr-9 pl-9"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear catalog search"
              className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-2.5 sm:justify-end">
          <Switch
            id="public-catalog-available-only"
            checked={availableOnly}
            onCheckedChange={setAvailableOnly}
          />
          <Label
            htmlFor="public-catalog-available-only"
            className="cursor-pointer whitespace-nowrap text-xs font-medium sm:text-sm"
          >
            Available only
          </Label>
        </div>
      </div>

      {/* Category Pills */}
      {categories.length > 1 ? (
        <div
          role="tablist"
          aria-label="Catalog categories"
          className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategory === "all"}
            onClick={() => setSelectedCategory("all")}
            className={cn(
              "shrink-0 cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors sm:text-sm",
              selectedCategory === "all"
                ? "border-primary bg-primary text-primary-foreground shadow-xs"
                : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-muted"
            )}
          >
            All ({items.length})
          </button>

          {categories.map((category) => {
            const count = items.filter(
              (item) => item.categoryId === category.id
            ).length;
            if (count === 0) return null;
            const active = selectedCategory === category.id;

            return (
              <button
                key={category.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategory(category.id)}
                className={cn(
                  "shrink-0 cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors sm:text-sm",
                  active
                    ? "border-primary bg-primary text-primary-foreground shadow-xs"
                    : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-muted"
                )}
              >
                {category.name} ({count})
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Grouped Items */}
      {groupedByCategory.length > 0 ? (
        <div className="space-y-8">
          {groupedByCategory.map(({ category, items: groupItems }) => (
            <div key={category.id} className="space-y-3.5">
              <div className="border-b border-border pb-2">
                <h3 className="font-heading text-base font-bold text-foreground sm:text-lg">
                  {category.name}
                </h3>
                {category.description ? (
                  <p className="text-xs text-muted-foreground">
                    {category.description}
                  </p>
                ) : null}
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                {groupItems.map((item) => {
                  const isSoldOut = item.availabilityStatus === "out_of_stock";
                  const isTempUnavailable =
                    item.availabilityStatus === "temporarily_unavailable";
                  const isMutedCard = isSoldOut || isTempUnavailable;

                  return (
                    <Card
                      key={item.id}
                      className={cn(
                        "flex flex-col overflow-hidden transition-colors",
                        item.isFeatured &&
                          !isMutedCard &&
                          "border-accent/40 bg-card",
                        isSoldOut && "bg-muted/45 opacity-90",
                        isTempUnavailable && "bg-muted/30"
                      )}
                    >
                      {item.image?.url ? (
                        <div className="aspect-[16/9] w-full overflow-hidden border-b border-border bg-muted">
                          <AuthorizedImage
                            src={item.image.url}
                            alt={item.image.altText}
                            fallbackLabel={item.name}
                          />
                        </div>
                      ) : null}

                      <CardContent className="flex h-full flex-col justify-between gap-3 p-4">
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              {item.itemType === "food" && item.dietaryType ? (
                                <DietaryIndicator dietary={item.dietaryType} />
                              ) : null}
                              {item.activePromotion ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent">
                                  <Tag className="h-3 w-3" aria-hidden="true" />
                                  {item.activePromotion.badgeLabel}
                                </span>
                              ) : null}
                              {item.isFeatured ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-status-featured-border bg-status-featured-bg px-2 py-0.5 text-[11px] font-medium text-status-featured">
                                  <Sparkles
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                  Featured
                                </span>
                              ) : null}
                            </div>

                            <ItemAvailabilityBadge
                              state={item.availabilityStatus}
                            />
                          </div>

                          <h4 className="font-heading text-sm font-bold text-foreground sm:text-base">
                            {item.name}
                          </h4>
                          {item.description ? (
                            <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                              {item.description}
                            </p>
                          ) : null}

                          {/* Optional public availability message & expected restock estimate */}
                          {(item.availabilityMessage ||
                            item.expectedRestockAt) && (
                            <div className="space-y-1 rounded-lg border border-border/70 bg-secondary/35 px-2.5 py-2 text-[11px]">
                              {item.availabilityMessage ? (
                                <p className="font-medium text-foreground">
                                  {item.availabilityMessage}
                                </p>
                              ) : null}
                              {item.expectedRestockAt ? (
                                <p className="flex items-center gap-1 text-muted-foreground tabular-nums">
                                  <CalendarClock
                                    className="h-3 w-3 shrink-0 text-primary"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    Expected restock:{" "}
                                    {formatCampusTimestamp(
                                      item.expectedRestockAt
                                    )}{" "}
                                    IST (estimated)
                                  </span>
                                </p>
                              ) : null}
                            </div>
                          )}
                        </div>

                        <div className="space-y-1.5 border-t border-border/70 pt-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <PriceDisplay
                              amount={item.price}
                              originalAmount={item.originalPrice}
                              currency={item.currency}
                              unit={item.unit}
                              showSavings
                              size="md"
                            />
                            {isSoldOut ? (
                              <span className="text-[11px] font-medium text-status-closed">
                                Sold out
                              </span>
                            ) : isTempUnavailable ? (
                              <span className="text-[11px] font-medium text-status-unavailable">
                                Temporarily unavailable
                              </span>
                            ) : null}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                            {item.activePromotion?.expiresAt ? (
                              <span className="inline-flex items-center gap-1 tabular-nums text-accent">
                                <CalendarClock
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                                {`Offer valid until ${formatCampusTimestamp(
                                  item.activePromotion.expiresAt
                                )} IST`}
                              </span>
                            ) : null}
                            {item.availabilityUpdatedAt ? (
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <Clock className="h-3 w-3" aria-hidden="true" />
                                Availability confirmed{" "}
                                {formatCampusTimestamp(
                                  item.availabilityUpdatedAt
                                )}{" "}
                                IST
                              </span>
                            ) : null}
                            {item.priceUpdatedAt ? (
                              <span>
                                Price updated{" "}
                                {formatPriceUpdatedIst(item.priceUpdatedAt)}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          title="No matching items found"
          description="Try clearing your catalog search or turning off the available-only filter."
          action={
            hasActiveFilter ? (
              <Button type="button" variant="outline" onClick={resetFilters}>
                Reset catalog filters
              </Button>
            ) : undefined
          }
        />
      )}
    </section>
  );
}
