"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Eye,
  EyeOff,
  History,
  Layers,
  Pencil,
  Percent,
  Search,
  Tag,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/layout/state-blocks";
import { PriceDisplay } from "@/components/shared/display-blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PublicShopCatalogSection } from "@/features/shops/components/public-shop-catalog-section";
import type {
  PublicCatalogCategory,
  PublicCatalogItem,
} from "@/features/shops/types/public-shop";
import { getShopPublicationMeta } from "@/features/shopkeeper/lib/dashboard-helpers";
import {
  computeDiscountMetrics,
  computePriceDelta,
  formatInrExact,
  getPricingWorkspaceCopy,
} from "../lib/pricing-validation";
import type {
  PricingWorkspaceData,
  PricingWorkspaceItem,
} from "../lib/pricing-server";
import { BulkPriceDialog } from "./bulk-price-dialog";
import { PriceEditDialog } from "./price-edit-dialog";
import { PriceHistoryDialog } from "./price-history-dialog";

type PricingFilterMode =
  | "all"
  | "priced"
  | "discounted"
  | "enquiry"
  | "free"
  | "archived";

function formatShortIst(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(d);
}

interface PricingWorkspaceProps {
  data: PricingWorkspaceData;
  actorMode: "shopkeeper" | "admin";
}

export function PricingWorkspace({ data, actorMode }: PricingWorkspaceProps) {
  const [search, setSearch] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [pricingFilter, setPricingFilter] =
    React.useState<PricingFilterMode>("all");
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [showPublicPreview, setShowPublicPreview] = React.useState(false);

  const [editingItem, setEditingItem] =
    React.useState<PricingWorkspaceItem | null>(null);
  const [historyItem, setHistoryItem] =
    React.useState<PricingWorkspaceItem | null>(null);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [bannerMessage, setBannerMessage] = React.useState<string | null>(null);

  const copy = getPricingWorkspaceCopy(
    data.shop.shopType,
    data.shop.catalogMode
  );
  const pubMeta = getShopPublicationMeta(
    data.shop.publicationStatus,
    data.shop.verificationStatus
  );
  const isShopArchived = data.shop.publicationStatus === "archived";

  const menuHref =
    actorMode === "admin"
      ? `/admin/shops/${data.shop.id}/menu`
      : `/shopkeeper/shops/${data.shop.id}/menu`;

  // Keep selectedIds synced with non-archived items present in data
  React.useEffect(() => {
    const validIds = new Set(
      data.items.filter((i) => !i.isArchived).map((i) => i.id)
    );
    setSelectedIds((prev) => {
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) next.add(id);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [data.items]);

  const filteredItems = React.useMemo(() => {
    const needle = search.trim().toLowerCase();
    return data.items.filter((item) => {
      if (pricingFilter === "archived") {
        if (!item.isArchived) return false;
      } else {
        if (item.isArchived) return false;
        if (pricingFilter === "priced" && item.price === null) return false;
        if (pricingFilter === "enquiry" && item.price !== null) return false;
        if (pricingFilter === "free" && item.price !== 0) return false;
        if (
          pricingFilter === "discounted" &&
          !(item.originalPrice !== null && item.price !== null && item.originalPrice > item.price)
        ) {
          return false;
        }
      }

      if (categoryFilter !== "all" && item.categoryId !== categoryFilter) {
        return false;
      }

      if (needle) {
        const hay =
          `${item.name} ${item.categoryName} ${item.unit ?? ""} ${item.description ?? ""}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [data.items, search, categoryFilter, pricingFilter]);

  const selectableVisibleItems = React.useMemo(
    () => filteredItems.filter((i) => !i.isArchived),
    [filteredItems]
  );

  const selectedItems = React.useMemo(
    () => data.items.filter((i) => !i.isArchived && selectedIds.has(i.id)),
    [data.items, selectedIds]
  );

  const allVisibleSelected =
    selectableVisibleItems.length > 0 &&
    selectableVisibleItems.every((i) => selectedIds.has(i.id));

  function toggleSelectOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectVisible() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const item of selectableVisibleItems) next.delete(item.id);
      } else {
        for (const item of selectableVisibleItems) next.add(item.id);
      }
      return next;
    });
  }

  // Public preview datasets (strictly mirrors public visibility: active category + active non-archived item)
  const publicPreviewCategories: PublicCatalogCategory[] = React.useMemo(
    () =>
      data.categories
        .filter((c) => c.isActive)
        .map((c) => ({
          id: c.id,
          name: c.name,
          description: c.description,
          sortOrder: c.sortOrder,
        })),
    [data.categories]
  );

  const activeCategoryIds = React.useMemo(
    () => new Set(publicPreviewCategories.map((c) => c.id)),
    [publicPreviewCategories]
  );

  const publicPreviewItems: PublicCatalogItem[] = React.useMemo(
    () =>
      data.items
        .filter(
          (i) =>
            i.isActive && !i.isArchived && activeCategoryIds.has(i.categoryId)
        )
        .map((i) => ({
          id: i.id,
          categoryId: i.categoryId,
          name: i.name,
          description: i.description,
          itemType: i.itemType,
          price: i.price,
          originalPrice: i.originalPrice,
          currency: i.currency,
          unit: i.unit,
          availabilityStatus: i.availabilityStatus,
          dietaryType: i.dietaryType,
          isFeatured: i.isFeatured,
          sortOrder: i.sortOrder,
          priceUpdatedAt: i.priceUpdatedAt,
          image: i.image,
        })),
    [data.items, activeCategoryIds]
  );

  function showSuccess(msg: string) {
    setBannerMessage(msg);
    setSelectedIds(new Set());
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={pubMeta.publicationVariant}>
              {pubMeta.publicationLabel}
            </Badge>
            <Badge variant={pubMeta.verificationVariant}>
              {pubMeta.verificationLabel}
            </Badge>
            {actorMode === "admin" && (
              <Badge variant="outline">Administrator pricing view</Badge>
            )}
          </div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {copy.heading}
          </h1>
          <p className="text-sm text-muted-foreground">
            {data.shop.name} — {copy.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setShowPublicPreview((v) => !v)}
          >
            {showPublicPreview ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {showPublicPreview ? "Hide public preview" : "Public price preview"}
            </span>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link href={menuHref}>
              <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
              <span>Catalogue items</span>
            </Link>
          </Button>
        </div>
      </div>

      {/* Archived shop notice */}
      {isShopArchived && (
        <div
          role="note"
          className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs text-destructive"
        >
          This shop is currently archived. Price editing and bulk updates are
          locked until an administrator restores the shop to draft. Historical
          price records remain readable.
        </div>
      )}

      {/* Feedback banner */}
      {bannerMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-status-open-border bg-status-open-bg px-4 py-3 text-sm text-status-open"
        >
          <span className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{bannerMessage}</span>
          </span>
          <button
            type="button"
            aria-label="Dismiss notice"
            onClick={() => setBannerMessage(null)}
            className="cursor-pointer rounded-md p-1 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 4 Summary Metric Cards */}
      <section
        aria-label="Pricing summary metrics"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Priced items</CardDescription>
            <CardTitle className="font-mono text-2xl font-bold">
              {data.metrics.pricedItems}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            of {data.metrics.totalNonArchivedItems} active/draft{" "}
            {copy.itemNounPlural}
            {data.metrics.freeItems > 0
              ? ` · ${data.metrics.freeItems} free (₹0)`
              : ""}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Price on enquiry
            </CardDescription>
            <CardTitle className="font-mono text-2xl font-bold">
              {data.metrics.enquiryOnlyItems}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Items without a confirmed INR rate
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Discounted items
            </CardDescription>
            <CardTitle className="font-mono text-2xl font-bold text-primary">
              {data.metrics.discountedItems}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Active item-level discounts shown publicly
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Updated (last 7 days)
            </CardDescription>
            <CardTitle className="font-mono text-2xl font-bold">
              {data.metrics.recentlyUpdatedItems}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Confirmed price changes recorded in IST
          </CardContent>
        </Card>
      </section>

      {/* Optional inline public preview */}
      {showPublicPreview && (
        <Card className="border-primary/25 bg-secondary/20">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="font-heading text-base">
                  Public Price Preview
                </CardTitle>
                <CardDescription className="text-xs">
                  Exact presentation of active items, INR prices, discounts,
                  savings, and update timestamps as students see them. Draft and
                  archived items, editor names, and internal notes are hidden.
                </CardDescription>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setShowPublicPreview(false)}
              >
                Close preview
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <PublicShopCatalogSection
              catalogMode={data.shop.catalogMode}
              categories={publicPreviewCategories}
              items={publicPreviewItems}
            />
          </CardContent>
        </Card>
      )}

      {/* Search, filters & bulk bar */}
      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={copy.searchPlaceholder}
                aria-label={copy.searchPlaceholder}
                className="h-10 pr-9 pl-9"
              />
              {search && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearch("")}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-1 text-muted-foreground hover:bg-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <select
              aria-label="Filter by catalogue category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-10 rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:w-56"
            >
              <option value="all">All categories</option>
              {data.categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                  {!cat.isActive ? " (Archived)" : ""}
                </option>
              ))}
            </select>
          </div>

          {/* Pricing filter pills */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "all", label: "All active & draft" },
                  { id: "priced", label: "Priced" },
                  { id: "discounted", label: "Discounted" },
                  { id: "enquiry", label: "Price on enquiry" },
                  { id: "free", label: "Free (₹0)" },
                  { id: "archived", label: "Archived" },
                ] as const
              ).map((tab) => {
                const active = pricingFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPricingFilter(tab.id)}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-secondary/50"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {!isShopArchived && pricingFilter !== "archived" && (
              <div className="flex flex-wrap items-center gap-2">
                {selectableVisibleItems.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={toggleSelectVisible}
                  >
                    {allVisibleSelected
                      ? "Deselect visible"
                      : `Select visible (${selectableVisibleItems.length})`}
                  </Button>
                )}
                {selectedItems.length > 0 && (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setSelectedIds(new Set())}
                    >
                      Clear ({selectedItems.length})
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setBulkOpen(true)}
                    >
                      <Layers className="h-4 w-4" aria-hidden="true" />
                      <span>Bulk update ({selectedItems.length})</span>
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Main pricing list: Desktop table + Mobile cards */}
      {data.items.length === 0 ? (
        <EmptyState
          icon={<Tag className="h-5 w-5" aria-hidden="true" />}
          title={`No ${copy.itemNounPlural} in this catalogue yet`}
          description={`Add ${copy.itemNounPlural} in the catalogue workspace first, then return here to manage prices, discounts, bulk adjustments, and history.`}
          action={
            <Button asChild size="sm">
              <Link href={menuHref}>Open catalogue workspace</Link>
            </Button>
          }
        />
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={<Search className="h-5 w-5" aria-hidden="true" />}
          title="No matching items"
          description="Try clearing your search term or switching category or pricing filters."
          action={
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setSearch("");
                setCategoryFilter("all");
                setPricingFilter("all");
              }}
            >
              Reset filters
            </Button>
          }
        />
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden overflow-hidden rounded-xl border border-border bg-card shadow-xs md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-secondary/50 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="w-10 px-3 py-3">
                      {!isShopArchived && pricingFilter !== "archived" && (
                        <input
                          type="checkbox"
                          aria-label="Select all visible items for bulk update"
                          checked={allVisibleSelected}
                          onChange={toggleSelectVisible}
                          className="h-4 w-4 accent-primary"
                        />
                      )}
                    </th>
                    <th className="px-3 py-3 font-semibold">Item &amp; Category</th>
                    <th className="px-3 py-3 font-semibold">Current Price</th>
                    <th className="px-3 py-3 font-semibold">Discount</th>
                    <th className="px-3 py-3 font-semibold">Last Price Update</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredItems.map((item) => {
                    const discount = computeDiscountMetrics(
                      item.originalPrice,
                      item.price
                    );
                    const updatedLabel = formatShortIst(item.priceUpdatedAt);
                    const checked = selectedIds.has(item.id);
                    return (
                      <tr
                        key={item.id}
                        className={`transition-colors hover:bg-secondary/25 ${
                          checked ? "bg-primary/5" : ""
                        }`}
                      >
                        <td className="px-3 py-3 align-middle">
                          {!item.isArchived && !isShopArchived && (
                            <input
                              type="checkbox"
                              aria-label={`Select ${item.name}`}
                              checked={checked}
                              onChange={() => toggleSelectOne(item.id)}
                              className="h-4 w-4 accent-primary"
                            />
                          )}
                        </td>
                        <td className="px-3 py-3 align-middle">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-heading font-semibold text-foreground">
                              {item.name}
                            </span>
                            {item.lifecycleState === "draft" && (
                              <Badge variant="outline" className="text-[10px]">
                                Draft
                              </Badge>
                            )}
                            {item.lifecycleState === "archived" && (
                              <Badge variant="secondary" className="text-[10px]">
                                Archived
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {item.categoryName}
                            {item.unit ? ` · per ${item.unit}` : ""}
                          </p>
                        </td>
                        <td className="px-3 py-3 align-middle">
                          <PriceDisplay
                            amount={item.price}
                            originalAmount={item.originalPrice}
                            currency={item.currency}
                            unit={item.unit}
                            size="md"
                          />
                        </td>
                        <td className="px-3 py-3 align-middle">
                          {discount ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-status-open-border bg-status-open-bg px-2.5 py-0.5 font-mono text-xs font-medium text-status-open">
                              <Percent className="h-3 w-3" aria-hidden="true" />
                              Save {formatInrExact(discount.savingsAmount)} (
                              {discount.discountPercent}%)
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3 align-middle font-mono text-xs text-muted-foreground">
                          {updatedLabel ? `${updatedLabel} IST` : "Not recorded"}
                        </td>
                        <td className="px-4 py-3 text-right align-middle">
                          <div className="inline-flex items-center gap-1.5">
                            {!item.isArchived && !isShopArchived && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs"
                                onClick={() => setEditingItem(item)}
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Edit price</span>
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-8 text-xs"
                              onClick={() => setHistoryItem(item)}
                            >
                              <History className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>History</span>
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {filteredItems.map((item) => {
              const discount = computeDiscountMetrics(
                item.originalPrice,
                item.price
              );
              const updatedLabel = formatShortIst(item.priceUpdatedAt);
              const checked = selectedIds.has(item.id);
              return (
                <Card
                  key={item.id}
                  className={checked ? "border-primary/60 bg-primary/5" : ""}
                >
                  <CardContent className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        {!item.isArchived && !isShopArchived && (
                          <input
                            type="checkbox"
                            aria-label={`Select ${item.name}`}
                            checked={checked}
                            onChange={() => toggleSelectOne(item.id)}
                            className="mt-1 h-4 w-4 accent-primary"
                          />
                        )}
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-heading text-sm font-semibold text-foreground">
                              {item.name}
                            </p>
                            {item.lifecycleState !== "active" && (
                              <Badge variant="outline" className="text-[10px]">
                                {item.lifecycleState}
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {item.categoryName}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary/35 px-3 py-2">
                      <PriceDisplay
                        amount={item.price}
                        originalAmount={item.originalPrice}
                        currency={item.currency}
                        unit={item.unit}
                        showSavings
                        size="md"
                      />
                      {!discount && updatedLabel && (
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {updatedLabel} IST
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {updatedLabel
                          ? `Updated ${updatedLabel} IST`
                          : "Update time not recorded"}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {!item.isArchived && !isShopArchived && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs"
                            onClick={() => setEditingItem(item)}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Edit</span>
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-8 text-xs"
                          onClick={() => setHistoryItem(item)}
                        >
                          <History className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>History</span>
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {/* Recent Shop-Wide Price Activity */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 font-heading text-lg">
            <History className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Recent Price History ({data.recentHistory.length})</span>
          </CardTitle>
          <CardDescription className="text-xs">
            Latest append-only price revisions across {data.shop.name}. Click
            &ldquo;History&rdquo; on any item above for its complete timeline
            and trend chart.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.recentHistory.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border bg-secondary/20 px-4 py-6 text-center text-xs text-muted-foreground">
              No price changes recorded yet. Updates from this pricing workspace,
              bulk adjustments, or the catalogue editor will appear here
              automatically.
            </p>
          ) : (
            <div className="divide-y divide-border rounded-lg border border-border">
              {data.recentHistory.slice(0, 12).map((entry) => {
                const delta = computePriceDelta(
                  entry.previousPrice,
                  entry.newPrice
                );
                return (
                  <div
                    key={entry.id}
                    className="flex flex-col gap-1.5 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-foreground">
                          {entry.itemName}
                        </span>
                        <Badge variant="outline" className="text-[10px]">
                          {entry.changeSource}
                        </Badge>
                        {delta.direction === "up" && delta.rupeeDiff !== null && (
                          <span className="inline-flex items-center font-mono text-[11px] font-semibold text-accent">
                            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                            +{formatInrExact(delta.rupeeDiff)}
                          </span>
                        )}
                        {delta.direction === "down" &&
                          delta.rupeeDiff !== null && (
                            <span className="inline-flex items-center font-mono text-[11px] font-semibold text-status-open">
                              <ArrowDownRight
                                className="h-3 w-3"
                                aria-hidden="true"
                              />
                              −{formatInrExact(Math.abs(delta.rupeeDiff))}
                            </span>
                          )}
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {entry.previousPrice === null
                          ? "Enquiry"
                          : formatInrExact(entry.previousPrice)}{" "}
                        →{" "}
                        <span className="font-mono font-semibold text-foreground">
                          {entry.newPrice === null
                            ? "Enquiry"
                            : formatInrExact(entry.newPrice)}
                        </span>
                        {" · "}
                        {entry.actorName}
                        {entry.reason ? ` · "${entry.reason}"` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                      {formatShortIst(entry.createdAt)} IST
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Dialogs */}
      <PriceEditDialog
        open={Boolean(editingItem)}
        onOpenChange={(o) => !o && setEditingItem(null)}
        shopId={data.shop.id}
        catalogMode={data.shop.catalogMode}
        item={editingItem}
        onSaved={showSuccess}
      />

      <BulkPriceDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        shopId={data.shop.id}
        selectedItems={selectedItems}
        onApplied={showSuccess}
      />

      <PriceHistoryDialog
        open={Boolean(historyItem)}
        onOpenChange={(o) => !o && setHistoryItem(null)}
        shopId={data.shop.id}
        item={historyItem}
      />
    </div>
  );
}
