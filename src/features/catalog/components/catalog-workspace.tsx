"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  CheckCircle2,
  ExternalLink,
  Eye,
  FolderCog,
  LoaderCircle,
  Package,
  PackageCheck,
  PauseCircle,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  UtensilsCrossed,
  Wrench,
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
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PUBLIC_ROUTES } from "@/config/routes";
import { AuthorizedImage } from "@/features/media/components/authorized-image";
import { PublicShopCatalogSection } from "@/features/shops/components/public-shop-catalog-section";
import type {
  PublicCatalogCategory,
  PublicCatalogItem,
} from "@/features/shops/types/public-shop";
import { updateItemAvailabilityAction } from "@/features/availability/availability-actions";
import { formatAvailabilityStateLabel } from "@/features/availability/lib/availability-validation";
import { setCatalogItemArchiveAction } from "../catalog-actions";
import type {
  CatalogWorkspaceData,
  CatalogWorkspaceItem,
} from "../lib/catalog-server";
import { getCatalogWorkspaceCopy } from "../lib/catalog-validation";
import { CatalogCategoryManager } from "./catalog-category-manager";
import { CatalogItemFormDialog } from "./catalog-item-form-dialog";

interface CatalogWorkspaceProps {
  data: CatalogWorkspaceData;
  actorMode: "shopkeeper" | "admin";
}

export function CatalogWorkspace({ data, actorMode }: CatalogWorkspaceProps) {
  const router = useRouter();
  const copy = getCatalogWorkspaceCopy(
    data.shop.shopType,
    data.shop.catalogMode
  );
  const isPublicShop =
    data.shop.publicationStatus === "published" &&
    data.shop.verificationStatus === "verified";

  const [search, setSearch] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [stateFilter, setStateFilter] = React.useState<
    "all" | "active" | "draft" | "archived"
  >("all");
  const [showPublicPreview, setShowPublicPreview] = React.useState(false);

  const [categoryDialogOpen, setCategoryDialogOpen] = React.useState(false);
  const [itemDialogOpen, setItemDialogOpen] = React.useState(false);
  const [editingItem, setEditingItem] =
    React.useState<CatalogWorkspaceItem | null>(null);

  const [archiveTarget, setArchiveTarget] =
    React.useState<CatalogWorkspaceItem | null>(null);
  const [archiveBusy, setArchiveBusy] = React.useState(false);
  const [availBusyIds, setAvailBusyIds] = React.useState<Set<string>>(
    new Set()
  );
  const availInFlightRef = React.useRef<Set<string>>(new Set());

  async function handleQuickAvailability(
    item: CatalogWorkspaceItem,
    nextStatus: "available" | "out_of_stock" | "temporarily_unavailable"
  ) {
    if (item.isArchived || availInFlightRef.current.has(item.id)) return;
    availInFlightRef.current.add(item.id);
    setAvailBusyIds(new Set(availInFlightRef.current));
    try {
      const res = await updateItemAvailabilityAction({
        shopId: data.shop.id,
        itemId: item.id,
        status: nextStatus,
        availabilityMessage: nextStatus === "available" ? null : undefined,
        expectedRestockAtIso: nextStatus === "available" ? null : undefined,
        changeSource: actorMode === "admin" ? "admin" : "catalog",
        expectedUpdatedAt: item.updatedAt,
        checkConcurrency: true,
      });
      if (!res.ok) {
        toast.error(res.error ?? "Unable to update item availability.");
        return;
      }
      toast.success(
        `${item.name}: ${formatAvailabilityStateLabel(nextStatus)}`
      );
      router.refresh();
    } finally {
      availInFlightRef.current.delete(item.id);
      setAvailBusyIds(new Set(availInFlightRef.current));
    }
  }

  const filteredItems = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.items.filter((it) => {
      if (categoryFilter !== "all" && it.categoryId !== categoryFilter) {
        return false;
      }
      if (stateFilter !== "all" && it.lifecycleState !== stateFilter) {
        return false;
      }
      if (q) {
        const hay =
          `${it.name} ${it.description ?? ""} ${it.categoryName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.items, search, categoryFilter, stateFilter]);

  const previewCategories: PublicCatalogCategory[] = React.useMemo(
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

  const previewItems: PublicCatalogItem[] = React.useMemo(() => {
    const activeCatIds = new Set(previewCategories.map((c) => c.id));
    return data.items
      .filter((i) => i.isActive && !i.isArchived && activeCatIds.has(i.categoryId))
      .map((i) => ({
        id: i.id,
        categoryId: i.categoryId,
        name: i.name,
        description: i.description,
        itemType: i.itemType,
        price: i.price,
        originalPrice: null,
        currency: i.currency,
        unit: i.unit,
        availabilityStatus: i.availabilityStatus,
        dietaryType: i.dietaryType,
        isFeatured: i.isFeatured,
        sortOrder: i.sortOrder,
        image: i.image
          ? { url: i.image.signedUrl, altText: i.image.altText }
          : null,
      }));
  }, [data.items, previewCategories]);

  async function handleConfirmArchive() {
    if (!archiveTarget || archiveBusy) return;
    setArchiveBusy(true);
    try {
      const fd = new FormData();
      fd.set("shopId", data.shop.id);
      fd.set("itemId", archiveTarget.id);
      fd.set("archive", archiveTarget.isArchived ? "false" : "true");
      const res = await setCatalogItemArchiveAction(fd);
      if (!res.ok) {
        toast.error(res.error ?? "Unable to update item status.");
        return;
      }
      toast.success(res.message ?? "Item status updated.");
      setArchiveTarget(null);
      router.refresh();
    } finally {
      setArchiveBusy(false);
    }
  }

  const PlaceholderIcon =
    data.shop.catalogMode === "menu"
      ? UtensilsCrossed
      : data.shop.catalogMode === "services"
        ? Wrench
        : Package;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {actorMode === "admin"
              ? `Administrator catalogue management · ${data.shop.name}`
              : data.shop.name}
          </p>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {copy.title}
          </h1>
          <p className="text-sm text-muted-foreground">{copy.subtitle}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            onClick={() => {
              if (data.counts.activeCategories === 0) {
                toast.info("Create at least one catalogue category first.");
                setCategoryDialogOpen(true);
                return;
              }
              setEditingItem(null);
              setItemDialogOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add {copy.itemSingular}</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setCategoryDialogOpen(true)}
          >
            <FolderCog className="h-4 w-4" aria-hidden="true" />
            <span>Manage categories ({data.counts.activeCategories})</span>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link
              href={
                actorMode === "admin"
                  ? `/admin/shops/${data.shop.id}/availability`
                  : `/shopkeeper/shops/${data.shop.id}/availability`
              }
            >
              <PackageCheck className="h-4 w-4" aria-hidden="true" />
              <span>Availability manager</span>
            </Link>
          </Button>
          <Button
            type="button"
            size="sm"
            variant={showPublicPreview ? "secondary" : "outline"}
            onClick={() => setShowPublicPreview((v) => !v)}
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
            <span>{showPublicPreview ? "Hide preview" : "Public preview"}</span>
          </Button>
          {isPublicShop && (
            <Button asChild size="sm" variant="ghost">
              <Link
                href={PUBLIC_ROUTES.SHOP_DETAIL(data.shop.slug)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                <span>Live page</span>
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* Metrics */}
      <section
        aria-label="Catalogue summary metrics"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Total items</CardDescription>
            <CardTitle className="font-mono text-2xl font-bold">
              {data.counts.totalItems}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {data.counts.activeItems} active · {data.counts.draftItems} draft
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Catalogue categories
            </CardDescription>
            <CardTitle className="font-mono text-2xl font-bold">
              {data.counts.activeCategories}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {data.counts.archivedCategories} archived
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Active items (publicly eligible)
            </CardDescription>
            <CardTitle className="font-mono text-2xl font-bold">
              {data.counts.activeItems}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {isPublicShop
              ? "Visible on public profile"
              : "Hidden until shop is verified & published"}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Archived items</CardDescription>
            <CardTitle className="font-mono text-2xl font-bold">
              {data.counts.archivedItems}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Preserved for history &amp; restoration
          </CardContent>
        </Card>
      </section>

      {/* Public Catalogue Preview Panel */}
      {showPublicPreview && (
        <Card className="border-primary/25 bg-background">
          <CardHeader className="border-b border-border pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="font-heading text-base">
                  Public Catalogue Preview
                </CardTitle>
                <CardDescription className="text-xs">
                  Shows only active items in active categories—exactly as
                  visitors see them once the shop is verified and published.
                </CardDescription>
              </div>
              <Badge variant={isPublicShop ? "success" : "secondary"}>
                {isPublicShop ? "Shop is live" : "Shop is currently private"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="pt-6">
            <PublicShopCatalogSection
              catalogMode={data.shop.catalogMode}
              categories={previewCategories}
              items={previewItems}
            />
          </CardContent>
        </Card>
      )}

      {/* Search & Filters */}
      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-12">
          <div className="relative sm:col-span-5">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${copy.itemPlural} by name or description...`}
              aria-label="Search catalogue items"
              className="pl-9"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by catalogue category"
            className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring sm:col-span-4"
          >
            <option value="all">All categories ({data.categories.length})</option>
            {data.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {!c.isActive ? "(Archived)" : ""} ({c.totalItemCount})
              </option>
            ))}
          </select>

          <select
            value={stateFilter}
            onChange={(e) =>
              setStateFilter(
                e.target.value as "all" | "active" | "draft" | "archived"
              )
            }
            aria-label="Filter by item state"
            className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring sm:col-span-3"
          >
            <option value="all">All states ({data.counts.totalItems})</option>
            <option value="active">Active ({data.counts.activeItems})</option>
            <option value="draft">Draft ({data.counts.draftItems})</option>
            <option value="archived">
              Archived ({data.counts.archivedItems})
            </option>
          </select>
        </CardContent>
      </Card>

      {/* Items list */}
      {data.categories.length === 0 ? (
        <EmptyState
          icon={<FolderCog className="h-5 w-5" aria-hidden="true" />}
          title="Start by creating your first catalogue category"
          description="Organize your items into clear sections first (for example: Beverages, Snacks, Notebooks, or Printing)."
          action={
            <Button
              type="button"
              size="sm"
              onClick={() => setCategoryDialogOpen(true)}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Create first category</span>
            </Button>
          }
        />
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={<PlaceholderIcon className="h-5 w-5" aria-hidden="true" />}
          title={
            data.items.length === 0
              ? `No ${copy.itemPlural} added yet`
              : "No items match your current filter"
          }
          description={
            data.items.length === 0
              ? `Add your first ${copy.itemSingular} with INR pricing, units, availability, and optional photography.`
              : "Try clearing your search term or switching category and status filters."
          }
          action={
            data.items.length === 0 ? (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setEditingItem(null);
                  setItemDialogOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add {copy.itemSingular}</span>
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setCategoryFilter("all");
                  setStateFilter("all");
                }}
              >
                Reset filters
              </Button>
            )
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => (
            <Card
              key={item.id}
              className={item.isArchived ? "opacity-80" : undefined}
            >
              <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3.5">
                  {item.image?.signedUrl ? (
                    <AuthorizedImage
                      src={item.image.signedUrl}
                      alt={item.image.altText}
                      className="h-16 w-16 shrink-0 rounded-lg border border-border object-cover"
                    />
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border border-dashed border-border bg-secondary/40 text-muted-foreground">
                      <PlaceholderIcon className="h-5 w-5" aria-hidden="true" />
                    </div>
                  )}

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h2 className="font-heading text-base font-semibold text-foreground">
                        {item.name}
                      </h2>
                      <Badge
                        variant={
                          item.lifecycleState === "active"
                            ? "success"
                            : item.lifecycleState === "archived"
                              ? "destructive"
                              : "secondary"
                        }
                      >
                        {item.lifecycleState === "active"
                          ? "Active"
                          : item.lifecycleState === "archived"
                            ? "Archived"
                            : "Draft"}
                      </Badge>
                      {item.isFeatured && (
                        <Badge variant="info" className="gap-1">
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          <span>Featured</span>
                        </Badge>
                      )}
                      {item.itemType === "food" && item.dietaryType && (
                        <Badge variant="outline" className="capitalize">
                          {item.dietaryType === "vegan"
                            ? "Vegan"
                            : item.dietaryType === "non-veg"
                              ? "Non-Veg"
                              : item.dietaryType === "egg"
                                ? "Egg"
                                : "Veg"}
                        </Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span>{item.categoryName}</span>
                      <span>·</span>
                      <span className="font-mono">Order {item.sortOrder}</span>
                      <span>·</span>
                      <ItemAvailabilityBadge state={item.availabilityStatus} />
                    </div>

                    {item.description && (
                      <p className="line-clamp-2 text-xs text-muted-foreground">
                        {item.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 sm:shrink-0 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
                  <div className="text-right">
                    {item.price !== null ? (
                      <PriceDisplay amount={item.price} unit={item.unit ?? undefined} />
                    ) : (
                      <span className="text-xs font-medium text-muted-foreground">
                        Price on enquiry
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {!item.isArchived && (
                      <>
                        {item.availabilityStatus !== "available" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={availBusyIds.has(item.id)}
                            className="h-7 border-status-open-border bg-status-open-bg/60 px-2 text-xs text-status-open hover:bg-status-open-bg"
                            onClick={() =>
                              handleQuickAvailability(item, "available")
                            }
                          >
                            <CheckCircle2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Restore</span>
                          </Button>
                        ) : (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={availBusyIds.has(item.id)}
                              className="h-7 border-status-closed-border bg-status-closed-bg/60 px-2 text-xs text-status-closed hover:bg-status-closed-bg"
                              onClick={() =>
                                handleQuickAvailability(item, "out_of_stock")
                              }
                            >
                              <XCircle
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Sold out</span>
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={availBusyIds.has(item.id)}
                              className="h-7 border-status-unavailable-border bg-status-unavailable-bg/60 px-2 text-xs text-status-unavailable hover:bg-status-unavailable-bg"
                              onClick={() =>
                                handleQuickAvailability(
                                  item,
                                  "temporarily_unavailable"
                                )
                              }
                            >
                              <PauseCircle
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Pause</span>
                            </Button>
                          </>
                        )}
                      </>
                    )}
                    {!item.isArchived && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2.5 text-xs"
                        onClick={() => {
                          setEditingItem(item);
                          setItemDialogOpen(true);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </Button>
                    )}
                    {item.isArchived ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="h-7 px-2.5 text-xs"
                        onClick={() => setArchiveTarget(item)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Restore</span>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2.5 text-xs text-destructive hover:text-destructive"
                        onClick={() => setArchiveTarget(item)}
                      >
                        <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Archive</span>
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Dialogs */}
      <CatalogCategoryManager
        open={categoryDialogOpen}
        onOpenChange={setCategoryDialogOpen}
        shopId={data.shop.id}
        categories={data.categories}
        placeholder={copy.categoryPlaceholder}
      />

      <CatalogItemFormDialog
        open={itemDialogOpen}
        onOpenChange={setItemDialogOpen}
        shopId={data.shop.id}
        copy={copy}
        categories={data.categories}
        editingItem={editingItem}
      />

      {/* Archive / Restore item confirmation dialog */}
      <Dialog
        open={Boolean(archiveTarget)}
        onOpenChange={(o) => !o && !archiveBusy && setArchiveTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {archiveTarget?.isArchived
                ? "Restore archived item?"
                : "Archive catalogue item?"}
            </DialogTitle>
            <DialogDescription>
              {archiveTarget?.isArchived
                ? `Restore "${archiveTarget.name}" as a private draft? You can review its price and details before activating it publicly.`
                : `Archive "${archiveTarget?.name}"? It will be removed from public display while preserving its record and image for future restoration.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <DialogClose asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={archiveBusy}
              >
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="button"
              size="sm"
              variant={archiveTarget?.isArchived ? "default" : "destructive"}
              disabled={archiveBusy}
              onClick={handleConfirmArchive}
            >
              {archiveBusy ? (
                <>
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                  <span>Updating…</span>
                </>
              ) : archiveTarget?.isArchived ? (
                "Restore to draft"
              ) : (
                "Archive item"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
