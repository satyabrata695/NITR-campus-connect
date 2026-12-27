"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ImagePlus,
  LoaderCircle,
  Save,
  Star,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AuthorizedImage } from "@/features/media/components/authorized-image";
import {
  createCatalogItemAction,
  updateCatalogItemAction,
} from "../catalog-actions";
import type {
  CatalogWorkspaceCategory,
  CatalogWorkspaceItem,
} from "../lib/catalog-server";
import {
  AVAILABILITY_OPTIONS,
  DIETARY_OPTIONS,
  type CatalogAvailability,
  type CatalogItemType,
  type CatalogWorkspaceCopy,
} from "../lib/catalog-validation";

interface CatalogItemFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shopId: string;
  copy: CatalogWorkspaceCopy;
  categories: CatalogWorkspaceCategory[];
  editingItem: CatalogWorkspaceItem | null;
}

export function CatalogItemFormDialog({
  open,
  onOpenChange,
  shopId,
  copy,
  categories,
  editingItem,
}: CatalogItemFormDialogProps) {
  const router = useRouter();
  const activeCategories = React.useMemo(
    () => categories.filter((c) => c.isActive),
    [categories]
  );

  const isEdit = Boolean(editingItem);
  const initialCatId =
    editingItem?.categoryId ?? activeCategories[0]?.id ?? "";
  const initialItemType: CatalogItemType =
    editingItem?.itemType ?? copy.defaultItemType;

  const [name, setName] = React.useState(editingItem?.name ?? "");
  const [categoryId, setCategoryId] = React.useState(initialCatId);
  const [description, setDescription] = React.useState(
    editingItem?.description ?? ""
  );
  const [itemType, setItemType] =
    React.useState<CatalogItemType>(initialItemType);
  const [price, setPrice] = React.useState(
    editingItem?.price !== null && editingItem?.price !== undefined
      ? String(editingItem.price)
      : ""
  );
  const [unit, setUnit] = React.useState(editingItem?.unit ?? "");
  const [availabilityStatus, setAvailabilityStatus] =
    React.useState<CatalogAvailability>(
      editingItem?.availabilityStatus ?? "available"
    );
  const [dietaryType, setDietaryType] = React.useState(
    editingItem?.dietaryType ?? ""
  );
  const [isFeatured, setIsFeatured] = React.useState(
    editingItem?.isFeatured ?? false
  );
  const [visibilityState, setVisibilityState] = React.useState<
    "active" | "draft"
  >(editingItem ? (editingItem.isActive ? "active" : "draft") : "active");
  const [sortOrder, setSortOrder] = React.useState(
    String(editingItem?.sortOrder ?? 0)
  );

  const [photoFile, setPhotoFile] = React.useState<File | null>(null);
  const [removeExistingPhoto, setRemoveExistingPhoto] = React.useState(false);

  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = React.useState(false);

  // Reset fields whenever dialog opens or editingItem changes
  React.useEffect(() => {
    if (!open) return;
    setName(editingItem?.name ?? "");
    setCategoryId(editingItem?.categoryId ?? activeCategories[0]?.id ?? "");
    setDescription(editingItem?.description ?? "");
    setItemType(editingItem?.itemType ?? copy.defaultItemType);
    setPrice(
      editingItem?.price !== null && editingItem?.price !== undefined
        ? String(editingItem.price)
        : ""
    );
    setUnit(editingItem?.unit ?? "");
    setAvailabilityStatus(editingItem?.availabilityStatus ?? "available");
    setDietaryType(editingItem?.dietaryType ?? "");
    setIsFeatured(editingItem?.isFeatured ?? false);
    setVisibilityState(
      editingItem ? (editingItem.isActive ? "active" : "draft") : "active"
    );
    setSortOrder(String(editingItem?.sortOrder ?? 0));
    setPhotoFile(null);
    setRemoveExistingPhoto(false);
    setErrorMsg(null);
  }, [open, editingItem, activeCategories, copy.defaultItemType]);

  const isDirty = React.useMemo(() => {
    const baseName = editingItem?.name ?? "";
    const baseCat = editingItem?.categoryId ?? activeCategories[0]?.id ?? "";
    const baseDesc = editingItem?.description ?? "";
    const basePrice =
      editingItem?.price !== null && editingItem?.price !== undefined
        ? String(editingItem.price)
        : "";
    const baseUnit = editingItem?.unit ?? "";
    const baseAvail = editingItem?.availabilityStatus ?? "available";
    const baseDiet = editingItem?.dietaryType ?? "";
    const baseFeat = editingItem?.isFeatured ?? false;
    const baseVis = editingItem
      ? editingItem.isActive
        ? "active"
        : "draft"
      : "active";
    const baseOrder = String(editingItem?.sortOrder ?? 0);

    return (
      name !== baseName ||
      categoryId !== baseCat ||
      description !== baseDesc ||
      price !== basePrice ||
      unit !== baseUnit ||
      availabilityStatus !== baseAvail ||
      dietaryType !== baseDiet ||
      isFeatured !== baseFeat ||
      visibilityState !== baseVis ||
      sortOrder !== baseOrder ||
      Boolean(photoFile) ||
      removeExistingPhoto
    );
  }, [
    name,
    categoryId,
    description,
    price,
    unit,
    availabilityStatus,
    dietaryType,
    isFeatured,
    visibilityState,
    sortOrder,
    photoFile,
    removeExistingPhoto,
    editingItem,
    activeCategories,
  ]);

  function handleRequestClose(nextOpen: boolean) {
    if (submitting) return;
    if (!nextOpen && isDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    onOpenChange(nextOpen);
  }

  async function syncItemPhoto(targetItemId: string, itemName: string) {
    const existingMediaId = editingItem?.image?.mediaId ?? null;

    if (removeExistingPhoto && existingMediaId && !photoFile) {
      const delRes = await fetch(`/api/media/shop/${existingMediaId}`, {
        method: "DELETE",
      });
      if (!delRes.ok) return "Item saved, but existing photo could not be removed.";
      return null;
    }

    if (photoFile) {
      if (existingMediaId) {
        const repFd = new FormData();
        repFd.append("file", photoFile);
        const repRes = await fetch(`/api/media/shop/${existingMediaId}`, {
          method: "PUT",
          body: repFd,
        });
        if (!repRes.ok) return "Item saved, but photo replacement failed.";
        return null;
      }

      const upFd = new FormData();
      upFd.append("file", photoFile);
      upFd.append("shopId", shopId);
      upFd.append("kind", "item");
      upFd.append("itemId", targetItemId);
      upFd.append("altText", `${itemName} photograph`);
      const upRes = await fetch("/api/media/shop", {
        method: "POST",
        body: upFd,
      });
      if (!upRes.ok) {
        return "Item saved, but image upload failed (check file type JPEG/PNG/WebP and size limit).";
      }
    }
    return null;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const fd = new FormData();
      fd.set("shopId", shopId);
      if (editingItem) fd.set("itemId", editingItem.id);
      fd.set("categoryId", categoryId);
      fd.set("name", name);
      fd.set("description", description);
      fd.set("itemType", itemType);
      fd.set("price", price);
      fd.set("unit", unit);
      fd.set("availabilityStatus", availabilityStatus);
      fd.set("dietaryType", itemType === "food" ? dietaryType : "");
      fd.set("isFeatured", isFeatured ? "true" : "false");
      fd.set("visibilityState", visibilityState);
      fd.set("sortOrder", sortOrder);

      const res = editingItem
        ? await updateCatalogItemAction(fd)
        : await createCatalogItemAction(fd);

      if (!res.ok || !res.data?.itemId) {
        const msg = res.error ?? "Unable to save item.";
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }

      const photoWarning = await syncItemPhoto(res.data.itemId, name.trim());
      if (photoWarning) {
        toast.warning(photoWarning);
      } else {
        toast.success(res.message ?? "Catalogue item saved.");
      }

      onOpenChange(false);
      router.refresh();
    } catch {
      const msg = "Unable to connect right now. Your changes were not saved.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  const showDietary = itemType === "food";

  return (
    <>
      <Dialog open={open} onOpenChange={handleRequestClose}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {isEdit
                ? `Edit ${copy.itemSingular}`
                : `Add ${copy.itemSingular}`}
            </DialogTitle>
            <DialogDescription>
              Prices are stored in exact INR (₹). Draft items stay private until
              activated.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
              >
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cat-item-name">
                  Item name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="cat-item-name"
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={copy.itemPlaceholder}
                  disabled={submitting}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cat-item-category">
                  Catalogue category <span className="text-destructive">*</span>
                </Label>
                <select
                  id="cat-item-category"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  disabled={submitting || activeCategories.length === 0}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {activeCategories.length === 0 ? (
                    <option value="">Create a category first</option>
                  ) : (
                    activeCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cat-item-desc">Description (optional)</Label>
              <Textarea
                id="cat-item-desc"
                rows={2}
                maxLength={500}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ingredients, specifications, paper size, or preparation notes..."
                disabled={submitting}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="cat-item-price">Current price (INR ₹)</Label>
                <Input
                  id="cat-item-price"
                  inputMode="decimal"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="e.g., 45 or 12.50"
                  className="font-mono"
                  disabled={submitting}
                />
                <p className="text-[11px] text-muted-foreground">
                  Leave blank for price on enquiry.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cat-item-unit">Unit (optional)</Label>
                <Input
                  id="cat-item-unit"
                  maxLength={48}
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder={copy.unitPlaceholder}
                  disabled={submitting}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cat-item-order">Display order</Label>
                <Input
                  id="cat-item-order"
                  type="number"
                  min={0}
                  max={9999}
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value)}
                  disabled={submitting}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="cat-item-type">Item type</Label>
                <select
                  id="cat-item-type"
                  value={itemType}
                  onChange={(e) => {
                    const next = e.target.value as CatalogItemType;
                    setItemType(next);
                    if (next !== "food") setDietaryType("");
                  }}
                  disabled={submitting}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <option value="food">Food &amp; Beverage</option>
                  <option value="product">Retail Product</option>
                  <option value="service">Service</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cat-item-avail">Initial availability</Label>
                <select
                  id="cat-item-avail"
                  value={availabilityStatus}
                  onChange={(e) =>
                    setAvailabilityStatus(e.target.value as CatalogAvailability)
                  }
                  disabled={submitting}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {AVAILABILITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cat-item-state">Catalogue state</Label>
                <select
                  id="cat-item-state"
                  value={visibilityState}
                  onChange={(e) =>
                    setVisibilityState(e.target.value as "active" | "draft")
                  }
                  disabled={submitting}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <option value="active">Active (eligible for public)</option>
                  <option value="draft">Draft (hidden publicly)</option>
                </select>
              </div>
            </div>

            {showDietary && (
              <div className="space-y-1.5">
                <Label htmlFor="cat-item-dietary">Food classification</Label>
                <select
                  id="cat-item-dietary"
                  value={dietaryType}
                  onChange={(e) => setDietaryType(e.target.value)}
                  disabled={submitting}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {DIETARY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-muted-foreground">
                  Select Vegan only when ingredients and preparation are
                  explicitly confirmed dairy- and animal-free.
                </p>
              </div>
            )}

            <label className="flex items-start gap-2.5 rounded-lg border border-border bg-secondary/20 p-3">
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
                disabled={submitting}
                className="mt-0.5 h-4 w-4 accent-primary"
              />
              <span className="space-y-0.5 text-xs">
                <span className="flex items-center gap-1 font-medium text-foreground">
                  <Star className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  Highlight as featured {copy.itemSingular}
                </span>
                <span className="block text-muted-foreground">
                  Adds a Featured badge on your public shop profile.
                </span>
              </span>
            </label>

            {/* Step 11 Private Item Photograph */}
            <div className="space-y-2 rounded-lg border border-border bg-card p-3.5">
              <Label
                htmlFor="cat-item-photo"
                className="flex items-center gap-1.5 text-xs font-medium"
              >
                <ImagePlus className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>Item photograph (optional, private Storage)</span>
              </Label>

              {editingItem?.image?.signedUrl && !removeExistingPhoto && (
                <div className="flex items-center gap-3 rounded-md border border-border bg-secondary/25 p-2">
                  <AuthorizedImage
                    src={editingItem.image.signedUrl}
                    alt={editingItem.image.altText}
                    className="h-14 w-14 rounded-md object-cover"
                  />
                  <div className="min-w-0 flex-1 text-xs">
                    <p className="font-medium text-foreground">Current photo</p>
                    <p className="text-muted-foreground">
                      Choose a new file below to replace, or remove it.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs text-destructive hover:text-destructive"
                    onClick={() => setRemoveExistingPhoto(true)}
                    disabled={submitting}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Remove</span>
                  </Button>
                </div>
              )}

              <Input
                id="cat-item-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={submitting}
                onChange={(e) => {
                  setPhotoFile(e.target.files?.[0] ?? null);
                  if (e.target.files?.[0]) setRemoveExistingPhoto(false);
                }}
              />
              <p className="text-[11px] text-muted-foreground">
                JPEG, PNG, or WebP. Server-validated and normalized to private
                WebP storage.
              </p>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={submitting}
                onClick={() => handleRequestClose(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={submitting || activeCategories.length === 0}
              >
                {submitting ? (
                  <>
                    <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                    <span>Saving…</span>
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isEdit ? "Save changes" : `Add ${copy.itemSingular}`}</span>
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Unsaved-changes discard confirmation */}
      <Dialog open={confirmDiscardOpen} onOpenChange={setConfirmDiscardOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Discard unsaved edits?</DialogTitle>
            <DialogDescription>
              You have unsaved changes for this item. Closing now will discard
              them.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <DialogClose asChild>
              <Button type="button" variant="outline" size="sm">
                Keep editing
              </Button>
            </DialogClose>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                setConfirmDiscardOpen(false);
                onOpenChange(false);
              }}
            >
              Discard
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
