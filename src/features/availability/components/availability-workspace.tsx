"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  Clock,
  ExternalLink,
  History,
  Loader2,
  PackageCheck,
  PauseCircle,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  UtensilsCrossed,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/layout/state-blocks";
import { PriceDisplay } from "@/components/shared/display-blocks";
import { ItemAvailabilityBadge } from "@/components/shared/status-indicators";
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
import { PUBLIC_ROUTES } from "@/config/routes";
import { getShopPublicationMeta } from "@/features/shopkeeper/lib/dashboard-helpers";
import { formatCampusTimestamp } from "@/features/shops/lib/effective-status";
import { cn } from "@/lib/utils";
import type {
  AvailabilityWorkspaceItem,
  ShopAvailabilityWorkspaceData,
} from "../lib/availability-server";
import {
  formatAvailabilitySourceLabel,
  formatAvailabilityStateLabel,
  getAvailabilityWorkspaceCopy,
  type PrimaryAvailabilityState,
} from "../lib/availability-validation";
import { updateItemAvailabilityAction } from "../availability-actions";
import { BulkAvailabilityDialog } from "./bulk-availability-dialog";
import { ItemAvailabilityDialog } from "./item-availability-dialog";

interface AvailabilityWorkspaceProps {
  data: ShopAvailabilityWorkspaceData;
  actorMode: "shopkeeper" | "admin";
}

type AvailabilityFilter =
  | "all"
  | "available"
  | "out_of_stock"
  | "temporarily_unavailable"
  | "unknown";

export function AvailabilityWorkspace({
  data,
  actorMode,
}: AvailabilityWorkspaceProps) {
  const router = useRouter();
  const { shop, categories, items, history, counts, lastConfirmedAt, todayIso } =
    data;
  const copy = getAvailabilityWorkspaceCopy(shop.shopType, shop.catalogMode);
  const pubMeta = getShopPublicationMeta(
    shop.publicationStatus,
    shop.verificationStatus
  );
  const isArchivedShop = shop.publicationStatus === "archived";

  const [search, setSearch] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState<string>("all");
  const [availabilityFilter, setAvailabilityFilter] =
    React.useState<AvailabilityFilter>("all");
  const [showArchivedItems, setShowArchivedItems] = React.useState(false);

  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [pendingItemIds, setPendingItemIds] = React.useState<Set<string>>(
    new Set()
  );
  const inFlightItemsRef = React.useRef<Set<string>>(new Set());

  const [detailItem, setDetailItem] =
    React.useState<AvailabilityWorkspaceItem | null>(null);
  const [bulkDialogStatus, setBulkDialogStatus] =
    React.useState<PrimaryAvailabilityState | null>(null);

  const filteredItems = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (!showArchivedItems && item.isArchived) return false;
      if (categoryFilter !== "all" && item.categoryId !== categoryFilter) {
        return false;
      }
      if (availabilityFilter !== "all") {
        if (availabilityFilter === "temporarily_unavailable") {
          if (
            item.availabilityStatus !== "temporarily_unavailable" &&
            item.availabilityStatus !== "low_stock"
          ) {
            return false;
          }
        } else if (item.availabilityStatus !== availabilityFilter) {
          return false;
        }
      }
      if (q) {
        const hay =
          `${item.name} ${item.categoryName} ${item.availabilityMessage ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, search, categoryFilter, availabilityFilter, showArchivedItems]);

  const selectableVisibleItems = React.useMemo(
    () => filteredItems.filter((i) => !i.isArchived),
    [filteredItems]
  );

  const selectedItems = React.useMemo(
    () => items.filter((i) => !i.isArchived && selectedIds.has(i.id)),
    [items, selectedIds]
  );

  function toggleSelection(itemId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  }

  function selectAllVisible() {
    setSelectedIds(new Set(selectableVisibleItems.map((i) => i.id)));
  }

  function selectCategoryItems(catId: string) {
    const matching = items.filter((i) => !i.isArchived && i.categoryId === catId);
    if (matching.length === 0) {
      toast.info("No editable items in this category.");
      return;
    }
    setSelectedIds(new Set(matching.map((i) => i.id)));
    const catName =
      categories.find((c) => c.id === catId)?.name ?? "selected category";
    toast.success(`Selected ${matching.length} items in "${catName}".`);
  }

  async function handleQuickToggle(
    item: AvailabilityWorkspaceItem,
    nextStatus: PrimaryAvailabilityState
  ) {
    if (
      isArchivedShop ||
      item.isArchived ||
      inFlightItemsRef.current.has(item.id)
    ) {
      return;
    }

    inFlightItemsRef.current.add(item.id);
    setPendingItemIds(new Set(inFlightItemsRef.current));

    try {
      const res = await updateItemAvailabilityAction({
        shopId: shop.id,
        itemId: item.id,
        status: nextStatus,
        availabilityMessage:
          nextStatus === "available" || nextStatus === "unknown"
            ? null
            : item.availabilityMessage,
        expectedRestockAtIso:
          nextStatus === "available" || nextStatus === "unknown"
            ? null
            : item.expectedRestockAt,
        changeSource: actorMode === "admin" ? "admin" : "quick",
        expectedUpdatedAt: item.updatedAt,
        checkConcurrency: true,
      });

      if (!res.ok) {
        toast.error(res.error ?? "Unable to update availability.");
        return;
      }
      toast.success(
        `${item.name}: ${formatAvailabilityStateLabel(nextStatus)}`
      );
      router.refresh();
    } finally {
      inFlightItemsRef.current.delete(item.id);
      setPendingItemIds(new Set(inFlightItemsRef.current));
    }
  }

  const menuHref =
    actorMode === "admin"
      ? `/admin/shops/${shop.id}/menu`
      : `/shopkeeper/shops/${shop.id}/menu`;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={pubMeta.publicationVariant}>
              {pubMeta.publicationLabel}
            </Badge>
            <Badge variant={pubMeta.verificationVariant}>
              {pubMeta.verificationLabel}
            </Badge>
            {actorMode === "admin" && (
              <Badge variant="info">Admin Mode · Audited</Badge>
            )}
          </div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {copy.title}
          </h1>
          <p className="text-sm text-muted-foreground">
            {shop.name} — {copy.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="outline">
            <Link href={menuHref}>
              <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
              <span>Catalogue manager</span>
            </Link>
          </Button>
          {pubMeta.isPubliclyDiscoverable && (
            <Button asChild size="sm" variant="outline">
              <Link
                href={PUBLIC_ROUTES.SHOP_DETAIL(shop.slug)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span>Preview public page</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* Archived shop guard */}
      {isArchivedShop && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3.5 text-sm text-destructive"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">This shop is archived</p>
            <p className="mt-0.5 text-xs">
              Item availability cannot be modified while a shop is archived.
              Restore the shop to draft first.
            </p>
          </div>
        </div>
      )}

      {/* Metrics Row */}
      <section
        aria-label="Item availability metrics"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Active catalogue items
            </CardDescription>
            <CardTitle className="font-mono text-2xl font-bold">
              {counts.totalActiveItems}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-0.5 text-xs text-muted-foreground">
            <p>
              {counts.draftItems} draft · {counts.archivedItems} archived
            </p>
            <p className="font-mono text-[11px]">
              {lastConfirmedAt
                ? `Last confirmed ${formatCampusTimestamp(lastConfirmedAt)} IST`
                : "No availability confirmed yet"}
            </p>
          </CardContent>
        </Card>

        <Card className="border-status-open-border/70">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs text-status-open">
              Available
            </CardDescription>
            <CardTitle className="font-mono text-2xl font-bold text-status-open">
              {counts.availableActiveItems}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Confirmed available for students
          </CardContent>
        </Card>

        <Card className="border-status-closed-border/70">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs text-status-closed">
              Sold out
            </CardDescription>
            <CardTitle className="font-mono text-2xl font-bold text-status-closed">
              {counts.soldOutActiveItems}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Still visible with price &amp; details
          </CardContent>
        </Card>

        <Card className="border-status-unavailable-border/70">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs text-status-unavailable">
              Temporarily unavailable
            </CardDescription>
            <CardTitle className="font-mono text-2xl font-bold text-status-unavailable">
              {counts.tempUnavailableActiveItems}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {counts.unknownActiveItems} with unknown availability
          </CardContent>
        </Card>
      </section>

      {/* Main Content + History Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Controls & Items */}
        <div className="min-w-0 space-y-4 lg:col-span-8">
          {/* Search + Filters */}
          <Card>
            <CardContent className="space-y-3 p-4">
              <div className="grid gap-3 sm:grid-cols-12">
                <div className="relative sm:col-span-5">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={copy.searchPlaceholder}
                    aria-label="Search items by name"
                    className="pr-8 pl-9"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      aria-label="Clear search"
                      className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-1 text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  aria-label="Filter by catalogue category"
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring sm:col-span-4"
                >
                  <option value="all">
                    All categories ({categories.length})
                  </option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.activeItemCount} active)
                    </option>
                  ))}
                </select>

                <select
                  value={availabilityFilter}
                  onChange={(e) =>
                    setAvailabilityFilter(e.target.value as AvailabilityFilter)
                  }
                  aria-label="Filter by availability state"
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring sm:col-span-3"
                >
                  <option value="all">All availability</option>
                  <option value="available">Available</option>
                  <option value="out_of_stock">Sold out</option>
                  <option value="temporarily_unavailable">
                    Temp. unavailable
                  </option>
                  <option value="unknown">Unknown</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  {!isArchivedShop && selectableVisibleItems.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={selectAllVisible}
                    >
                      <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Select visible ({selectableVisibleItems.length})</span>
                    </Button>
                  )}
                  {!isArchivedShop && categoryFilter !== "all" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="h-7 text-xs"
                      onClick={() => selectCategoryItems(categoryFilter)}
                    >
                      Select entire category
                    </Button>
                  )}
                </div>

                {counts.archivedItems > 0 && (
                  <label className="flex cursor-pointer items-center gap-1.5 text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={showArchivedItems}
                      onChange={(e) => setShowArchivedItems(e.target.checked)}
                      className="h-3.5 w-3.5 accent-primary"
                    />
                    <span>Show archived ({counts.archivedItems})</span>
                  </label>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Sticky Bulk Selection Bar */}
          {selectedItems.length > 0 && !isArchivedShop && (
            <div
              role="region"
              aria-label="Bulk availability controls"
              className="sticky top-16 z-20 flex flex-col gap-3 rounded-xl border border-primary/35 bg-card/95 p-3.5 shadow-md backdrop-blur-sm sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-center gap-2">
                <Badge variant="default" className="font-mono">
                  {selectedItems.length} selected
                </Badge>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  Clear
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setBulkDialogStatus("available")}
                  className="h-8 border-status-open-border bg-status-open-bg/70 text-xs text-status-open hover:bg-status-open-bg"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Mark available</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setBulkDialogStatus("out_of_stock")}
                  className="h-8 border-status-closed-border bg-status-closed-bg/70 text-xs text-status-closed hover:bg-status-closed-bg"
                >
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Mark sold out</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setBulkDialogStatus("temporarily_unavailable")}
                  className="h-8 border-status-unavailable-border bg-status-unavailable-bg/70 text-xs text-status-unavailable hover:bg-status-unavailable-bg"
                >
                  <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Temp. unavailable</span>
                </Button>
              </div>
            </div>
          )}

          {/* Items List */}
          {items.length === 0 ? (
            <EmptyState
              icon={<PackageCheck className="h-5 w-5" aria-hidden="true" />}
              title={`No ${copy.itemPlural} added yet`}
              description="Add items in the Catalogue Manager first, then manage their real-time stock and sold-out status here."
              action={
                <Button asChild size="sm">
                  <Link href={menuHref}>Open Catalogue Manager</Link>
                </Button>
              }
            />
          ) : filteredItems.length === 0 ? (
            <EmptyState
              title="No matching items"
              description="Try clearing your search or switching category and availability filters."
              action={
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSearch("");
                    setCategoryFilter("all");
                    setAvailabilityFilter("all");
                  }}
                >
                  Reset filters
                </Button>
              }
            />
          ) : (
            <div className="space-y-3">
              {filteredItems.map((item) => {
                const isBusy = pendingItemIds.has(item.id);
                const isSelected = selectedIds.has(item.id);
                const disabled = isArchivedShop || item.isArchived || isBusy;

                return (
                  <Card
                    key={item.id}
                    className={cn(
                      "transition-colors",
                      isSelected && "border-primary/50 bg-secondary/20",
                      item.isArchived && "opacity-75"
                    )}
                  >
                    <CardContent className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-3">
                          {!item.isArchived && !isArchivedShop && (
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelection(item.id)}
                              aria-label={`Select ${item.name}`}
                              className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-primary"
                            />
                          )}
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h2 className="font-heading text-sm font-bold text-foreground sm:text-base">
                                {item.name}
                              </h2>
                              <ItemAvailabilityBadge
                                state={item.availabilityStatus}
                              />
                              {item.lifecycleState !== "active" && (
                                <Badge
                                  variant={
                                    item.lifecycleState === "archived"
                                      ? "destructive"
                                      : "secondary"
                                  }
                                  className="text-[10px]"
                                >
                                  {item.lifecycleState === "archived"
                                    ? "Archived (hidden)"
                                    : "Draft (hidden publicly)"}
                                </Badge>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground">
                              <span>{item.categoryName}</span>
                              <span>·</span>
                              <PriceDisplay
                                amount={item.price}
                                originalAmount={item.originalPrice}
                                currency={item.currency}
                                unit={item.unit}
                                size="sm"
                              />
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Optional message, restock estimate & last confirmed timestamp */}
                      {(item.availabilityMessage ||
                        item.expectedRestockAt ||
                        item.availabilityUpdatedAt) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-secondary/35 px-3 py-2 text-[11px] text-muted-foreground">
                          {item.availabilityMessage && (
                            <span className="font-medium text-foreground">
                              &ldquo;{item.availabilityMessage}&rdquo;
                            </span>
                          )}
                          {item.expectedRestockAt && (
                            <span className="inline-flex items-center gap-1 text-foreground tabular-nums">
                              <CalendarClock
                                className="h-3 w-3 text-primary"
                                aria-hidden="true"
                              />
                              Expected restock:{" "}
                              {formatCampusTimestamp(item.expectedRestockAt)}{" "}
                              IST
                            </span>
                          )}
                          {item.availabilityUpdatedAt && (
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              Confirmed{" "}
                              {formatCampusTimestamp(
                                item.availabilityUpdatedAt
                              )}{" "}
                              IST
                            </span>
                          )}
                        </div>
                      )}

                      {/* Quick mobile-friendly availability actions */}
                      {!item.isArchived && (
                        <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={
                              disabled ||
                              item.availabilityStatus === "available"
                            }
                            onClick={() =>
                              handleQuickToggle(item, "available")
                            }
                            aria-label={`Mark ${item.name} available`}
                            className="h-8 border-status-open-border bg-status-open-bg/60 px-2.5 text-xs text-status-open hover:bg-status-open-bg"
                          >
                            {isBusy ? (
                              <Loader2
                                className="h-3.5 w-3.5 animate-spin"
                                aria-hidden="true"
                              />
                            ) : (
                              <CheckCircle2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            )}
                            <span>
                              {item.availabilityStatus === "available"
                                ? "Available"
                                : "Restore available"}
                            </span>
                          </Button>

                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={
                              disabled ||
                              item.availabilityStatus === "out_of_stock"
                            }
                            onClick={() =>
                              handleQuickToggle(item, "out_of_stock")
                            }
                            aria-label={`Mark ${item.name} sold out`}
                            className="h-8 border-status-closed-border bg-status-closed-bg/60 px-2.5 text-xs text-status-closed hover:bg-status-closed-bg"
                          >
                            <XCircle
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>{copy.soldOutActionLabel}</span>
                          </Button>

                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={
                              disabled ||
                              item.availabilityStatus ===
                                "temporarily_unavailable"
                            }
                            onClick={() =>
                              handleQuickToggle(item, "temporarily_unavailable")
                            }
                            aria-label={`Mark ${item.name} temporarily unavailable`}
                            className="h-8 border-status-unavailable-border bg-status-unavailable-bg/60 px-2.5 text-xs text-status-unavailable hover:bg-status-unavailable-bg"
                          >
                            <PauseCircle
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Temp. unavailable</span>
                          </Button>

                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={disabled}
                            onClick={() => setDetailItem(item)}
                            aria-label={`Set restock time or message for ${item.name}`}
                            className="h-8 px-2.5 text-xs"
                          >
                            <SlidersHorizontal
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Restock &amp; note</span>
                          </Button>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Private Append-Only Availability History */}
        <Card className="lg:col-span-4 lg:self-start">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 font-heading text-base">
                <History className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>Availability History</span>
              </CardTitle>
              <Badge variant="outline" className="font-mono text-[11px]">
                {history.length}
              </Badge>
            </div>
            <CardDescription className="text-xs">
              Private append-only audit trail of item availability updates.
              Never exposed publicly.
            </CardDescription>
          </CardHeader>

          <CardContent>
            {history.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border bg-secondary/25 px-4 py-8 text-center text-xs text-muted-foreground">
                No availability changes have been recorded yet.
              </div>
            ) : (
              <ol className="max-h-[38rem] space-y-2.5 overflow-y-auto pr-1">
                {history.map((entry) => (
                  <li
                    key={entry.id}
                    className="rounded-lg border border-border bg-background/80 p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-semibold text-foreground">
                        {entry.itemName}
                      </span>
                      <Badge variant="secondary" className="text-[10px]">
                        {formatAvailabilitySourceLabel(entry.changeSource)}
                      </Badge>
                    </div>

                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {entry.previousStatus
                        ? `${formatAvailabilityStateLabel(entry.previousStatus)} → `
                        : "Set to "}
                      <span className="font-medium text-foreground">
                        {formatAvailabilityStateLabel(entry.newStatus)}
                      </span>
                    </p>

                    {entry.newMessage && (
                      <p className="mt-1.5 rounded bg-secondary/45 px-2 py-1 text-foreground">
                        &ldquo;{entry.newMessage}&rdquo;
                      </p>
                    )}

                    {entry.newExpectedRestockAt && (
                      <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                        Expected restock:{" "}
                        {formatCampusTimestamp(entry.newExpectedRestockAt)} IST
                      </p>
                    )}

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-border/60 pt-1.5 text-[11px] text-muted-foreground">
                      <span>By {entry.changedByName}</span>
                      <time className="font-mono tabular-nums">
                        {formatCampusTimestamp(entry.createdAt)} IST
                      </time>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Dialogs */}
      <ItemAvailabilityDialog
        open={Boolean(detailItem)}
        onOpenChange={(o) => !o && setDetailItem(null)}
        shopId={shop.id}
        actorMode={actorMode}
        item={detailItem}
        todayIso={todayIso}
        restockHeading={copy.restockHeading}
      />

      <BulkAvailabilityDialog
        open={Boolean(bulkDialogStatus)}
        onOpenChange={(o) => !o && setBulkDialogStatus(null)}
        shopId={shop.id}
        actorMode={actorMode}
        selectedItems={selectedItems}
        targetStatus={bulkDialogStatus ?? "available"}
        todayIso={todayIso}
        onApplied={() => setSelectedIds(new Set())}
      />
    </div>
  );
}
