"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  Clock,
  ImagePlus,
  Loader2,
  Megaphone,
  Pin,
  Radio,
  Search,
  Sparkles,
  Tag,
  Trash2,
} from "lucide-react";
import { ItemAvailabilityBadge } from "@/components/shared/status-indicators";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { AuthorizedImage } from "@/features/media/components/authorized-image";
import { useRegisterUnsavedForm } from "@/features/realtime/components/realtime-edit-guard";
import { saveShopAnnouncementAction } from "../announcements-actions";
import {
  ANNOUNCEMENT_CATEGORY_META,
  ANNOUNCEMENT_CONTENT_MAX,
  ANNOUNCEMENT_TITLE_MAX,
  computePromotionalItemPrice,
  isOfferCategory,
  NOTICE_CATEGORIES,
  OFFER_CATEGORIES,
  PROMO_BADGE_MAX,
  resolveCampusDateTimeIso,
  toIstDateTimeInputs,
  type AnnouncementCategory,
  type DiscountType,
} from "../lib/announcements-validation";
import type {
  WorkspaceAnnouncement,
  WorkspaceLinkableItem,
} from "../lib/announcements-server";

interface AnnouncementFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shopId: string;
  shopName: string;
  actorMode: "shopkeeper" | "admin";
  editing: WorkspaceAnnouncement | null;
  linkableItems: WorkspaceLinkableItem[];
  onSaved: (message: string) => void;
}

interface LinkedItemSelection {
  selected: boolean;
  promoPriceInput: string;
}

function formatInr(amount: number): string {
  return `₹${Number.isInteger(amount) ? amount : amount.toFixed(2)}`;
}

export function AnnouncementFormDialog({
  open,
  onOpenChange,
  shopId,
  shopName,
  actorMode,
  editing,
  linkableItems,
  onSaved,
}: AnnouncementFormDialogProps) {
  const [title, setTitle] = React.useState("");
  const [content, setContent] = React.useState("");
  const [category, setCategory] = React.useState<AnnouncementCategory>("general");
  const [publicationStatus, setPublicationStatus] = React.useState<"draft" | "published">("draft");
  const [isPinned, setIsPinned] = React.useState(false);
  const [showUpcomingPublicly, setShowUpcomingPublicly] = React.useState(false);
  const [startDate, setStartDate] = React.useState("");
  const [startTime, setStartTime] = React.useState("");
  const [expiryDate, setExpiryDate] = React.useState("");
  const [expiryTime, setExpiryTime] = React.useState("");
  const [discountType, setDiscountType] = React.useState<DiscountType | "none">("none");
  const [discountValueInput, setDiscountValueInput] = React.useState("");
  const [promoBadge, setPromoBadge] = React.useState("");
  const [itemSearch, setItemSearch] = React.useState("");
  const [selectedItems, setSelectedItems] = React.useState<
    Record<string, LinkedItemSelection>
  >({});

  // Image management
  const [existingImageUrl, setExistingImageUrl] = React.useState<string | null>(null);
  const [existingImagePath, setExistingImagePath] = React.useState<string | null>(null);
  const [imageAltText, setImageAltText] = React.useState("");
  const [pendingFile, setPendingFile] = React.useState<File | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = React.useState<string | null>(null);
  const [removeExistingImage, setRemoveExistingImage] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const [isDirty, setIsDirty] = React.useState(false);
  useRegisterUnsavedForm("announcement-form", open && isDirty);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = React.useState(false);
  const [confirmPublishOpen, setConfirmPublishOpen] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;

    setErrorMsg(null);
    setConfirmDiscardOpen(false);
    setConfirmPublishOpen(false);
    setItemSearch("");
    setPendingFile(null);
    setRemoveExistingImage(false);
    setIsDirty(false);

    if (editing) {
      setTitle(editing.title);
      setContent(editing.content);
      setCategory(editing.category);
      setPublicationStatus(
        editing.publicationStatus === "published" ? "published" : "draft"
      );
      setIsPinned(editing.isPinned);
      setShowUpcomingPublicly(editing.showUpcomingPublicly);
      const startIst = toIstDateTimeInputs(editing.startsAt);
      setStartDate(startIst.date);
      setStartTime(startIst.time);
      const expIst = toIstDateTimeInputs(editing.expiresAt);
      setExpiryDate(expIst.date);
      setExpiryTime(expIst.time);
      setDiscountType(editing.discountType ?? "none");
      setDiscountValueInput(
        editing.discountValue !== null ? String(editing.discountValue) : ""
      );
      setPromoBadge(editing.promoBadge ?? "");
      setExistingImageUrl(editing.imageSignedUrl);
      setExistingImagePath(editing.imageStoragePath);
      setImageAltText(editing.imageAltText ?? "");

      const nextMap: Record<string, LinkedItemSelection> = {};
      for (const li of editing.linkedItems) {
        nextMap[li.itemId] = {
          selected: true,
          promoPriceInput: li.promoPrice !== null ? String(li.promoPrice) : "",
        };
      }
      setSelectedItems(nextMap);
    } else {
      setTitle("");
      setContent("");
      setCategory("general");
      setPublicationStatus("draft");
      setIsPinned(false);
      setShowUpcomingPublicly(false);
      setStartDate("");
      setStartTime("");
      setExpiryDate("");
      setExpiryTime("");
      setDiscountType("none");
      setDiscountValueInput("");
      setPromoBadge("");
      setExistingImageUrl(null);
      setExistingImagePath(null);
      setImageAltText("");
      setSelectedItems({});
    }
  }, [open, editing]);

  React.useEffect(() => {
    if (!pendingFile) {
      setPendingPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(pendingFile);
    setPendingPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingFile]);

  const isOffer = isOfferCategory(category);
  const categoryMeta = ANNOUNCEMENT_CATEGORY_META[category];
  const actorPrefix = actorMode === "admin" ? "/admin" : "/shopkeeper";

  const filteredLinkableItems = React.useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    if (!q) return linkableItems;
    return linkableItems.filter(
      (it) =>
        it.name.toLowerCase().includes(q) ||
        it.categoryName.toLowerCase().includes(q)
    );
  }, [linkableItems, itemSearch]);

  const selectedIds = React.useMemo(
    () =>
      Object.entries(selectedItems)
        .filter(([, v]) => v.selected)
        .map(([id]) => id),
    [selectedItems]
  );

  const parsedDiscountValue = React.useMemo(() => {
    if (!isOffer || discountType === "none") return null;
    const trimmed = discountValueInput.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    return Number.isFinite(num) ? num : null;
  }, [isOffer, discountType, discountValueInput]);

  // Live preview of promotional pricing for every selected item
  const itemPricePreviews = React.useMemo(() => {
    if (!isOffer || discountType === "none") return new Map();
    const map = new Map<
      string,
      ReturnType<typeof computePromotionalItemPrice>
    >();
    for (const id of selectedIds) {
      const item = linkableItems.find((x) => x.id === id);
      if (!item) continue;
      const baseRegular = item.originalPrice ?? item.price;
      const perItemRaw = selectedItems[id]?.promoPriceInput?.trim();
      const perItemPrice =
        discountType === "special_price" && perItemRaw
          ? Number(perItemRaw)
          : null;
      map.set(
        id,
        computePromotionalItemPrice({
          baseRegularPrice: baseRegular,
          discountType,
          discountValue: parsedDiscountValue,
          itemPromoPrice:
            perItemPrice !== null && Number.isFinite(perItemPrice)
              ? perItemPrice
              : null,
        })
      );
    }
    return map;
  }, [
    isOffer,
    discountType,
    parsedDiscountValue,
    selectedIds,
    linkableItems,
    selectedItems,
  ]);

  function handleRequestClose(nextOpen: boolean) {
    if (nextOpen) {
      onOpenChange(true);
      return;
    }
    if (submitting) return;
    if (isDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    onOpenChange(false);
  }

  function toggleItem(itemId: string) {
    setIsDirty(true);
    setSelectedItems((prev) => {
      const curr = prev[itemId];
      if (curr?.selected) {
        const next = { ...prev };
        delete next[itemId];
        return next;
      }
      return {
        ...prev,
        [itemId]: { selected: true, promoPriceInput: "" },
      };
    });
  }

  function updateItemPromoPrice(itemId: string, val: string) {
    setIsDirty(true);
    setSelectedItems((prev) => ({
      ...prev,
      [itemId]: { selected: true, promoPriceInput: val },
    }));
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg("Announcement image must be 5 MB or smaller.");
      e.target.value = "";
      return;
    }
    setErrorMsg(null);
    setPendingFile(file);
    setRemoveExistingImage(false);
    setIsDirty(true);
  }

  async function executeSave() {
    setErrorMsg(null);

    const startRes = resolveCampusDateTimeIso(startDate, startTime);
    if (!startRes.ok) {
      setErrorMsg(`Start time: ${startRes.error}`);
      return;
    }
    const expRes = resolveCampusDateTimeIso(expiryDate, expiryTime);
    if (!expRes.ok) {
      setErrorMsg(`Expiry time: ${expRes.error}`);
      return;
    }

    const linkedItemsPayload: Array<{ itemId: string; promoPrice: number | null }> = [];
    for (const id of selectedIds) {
      const rawPromo = selectedItems[id]?.promoPriceInput?.trim();
      let promoPrice: number | null = null;
      if (isOffer && discountType === "special_price" && rawPromo) {
        const parsed = Number(rawPromo);
        if (!Number.isFinite(parsed) || parsed < 0) {
          setErrorMsg("Enter valid promotional prices (₹0 or higher) for selected items.");
          return;
        }
        promoPrice = parsed;
      }
      linkedItemsPayload.push({ itemId: id, promoPrice });
    }

    if (isOffer && discountType !== "none") {
      for (const [id, preview] of itemPricePreviews.entries()) {
        if (!preview.ok) {
          const item = linkableItems.find((x) => x.id === id);
          setErrorMsg(`${item?.name ?? "Linked item"}: ${preview.error}`);
          return;
        }
      }
    }

    setSubmitting(true);
    try {
      const saveResult = await saveShopAnnouncementAction({
        shopId,
        announcementId: editing?.id ?? null,
        title,
        content,
        category,
        publicationStatus,
        isPinned,
        showUpcomingPublicly,
        startsAtIso: startRes.iso,
        expiresAtIso: expRes.iso,
        discountType: isOffer && discountType !== "none" ? discountType : null,
        discountValue:
          isOffer && discountType !== "none" ? parsedDiscountValue : null,
        promoBadge: isOffer ? promoBadge : null,
        linkedItems: linkedItemsPayload,
        expectedUpdatedAt: editing?.updatedAt ?? null,
        checkConcurrency: Boolean(editing),
      });

      if (!saveResult.ok) {
        setErrorMsg(saveResult.error ?? "Unable to save this announcement.");
        setSubmitting(false);
        return;
      }

      const savedId = saveResult.id ?? editing?.id ?? null;

      // Sync optional image via private Storage route /api/media/announcement
      if (savedId && pendingFile) {
        const formData = new FormData();
        formData.set("shopId", shopId);
        formData.set("announcementId", savedId);
        formData.set("altText", imageAltText.trim() || title.trim());
        formData.set("file", pendingFile);

        const imgRes = await fetch("/api/media/announcement", {
          method: "POST",
          body: formData,
        });
        if (!imgRes.ok) {
          const body = (await imgRes.json().catch(() => null)) as {
            error?: string;
          } | null;
          setErrorMsg(
            `Announcement saved, but image upload failed: ${body?.error ?? "Please retry uploading the photo."}`
          );
          setSubmitting(false);
          return;
        }
      } else if (savedId && removeExistingImage && existingImagePath) {
        const delRes = await fetch("/api/media/announcement", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ shopId, announcementId: savedId }),
        });
        if (!delRes.ok) {
          const body = (await delRes.json().catch(() => null)) as {
            error?: string;
          } | null;
          setErrorMsg(
            `Announcement saved, but photo removal failed: ${body?.error ?? "Please retry."}`
          );
          setSubmitting(false);
          return;
        }
      }

      setSubmitting(false);
      setIsDirty(false);
      setConfirmPublishOpen(false);
      onOpenChange(false);
      onSaved(
        editing
          ? `Updated "${title.trim()}".`
          : publicationStatus === "published"
            ? `Published "${title.trim()}".`
            : `Saved draft "${title.trim()}".`
      );
    } catch {
      setErrorMsg("Unable to reach the server. Please try again.");
      setSubmitting(false);
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const isGoingLive =
      publicationStatus === "published" &&
      (!editing || editing.publicationStatus !== "published");
    if (isGoingLive) {
      setConfirmPublishOpen(true);
      return;
    }
    void executeSave();
  }

  const displayedImageUrl =
    pendingPreviewUrl ?? (!removeExistingImage ? existingImageUrl : null);

  return (
    <>
      <Dialog open={open} onOpenChange={handleRequestClose}>
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-heading text-xl">
              {isOffer ? (
                <Tag className="h-5 w-5 text-accent" aria-hidden="true" />
              ) : (
                <Megaphone className="h-5 w-5 text-primary" aria-hidden="true" />
              )}
              <span>
                {editing
                  ? "Edit announcement or offer"
                  : "Create announcement or offer"}
              </span>
            </DialogTitle>
            <DialogDescription>
              {`Publishing for ${shopName}. All dates and times use Campus Standard Time (Asia/Kolkata).`}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleFormSubmit} className="space-y-5">
            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
              >
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Category & Publication status */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ann-category">Content type</Label>
                <select
                  id="ann-category"
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value as AnnouncementCategory);
                    setIsDirty(true);
                  }}
                  className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <optgroup label="Shop Notices">
                    {NOTICE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {ANNOUNCEMENT_CATEGORY_META[c].label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Promotional Offers">
                    {OFFER_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {ANNOUNCEMENT_CATEGORY_META[c].label}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ann-status">Publication state</Label>
                <select
                  id="ann-status"
                  value={publicationStatus}
                  onChange={(e) => {
                    setPublicationStatus(
                      e.target.value as "draft" | "published"
                    );
                    setIsDirty(true);
                  }}
                  className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <option value="draft">Draft (private preview only)</option>
                  <option value="published">
                    Published (visible during validity window)
                  </option>
                </select>
              </div>
            </div>

            {/* Contextual shortcut when creating hours/closure notices */}
            {categoryMeta.suggestsScheduleShortcut && (
              <div className="rounded-lg border border-warning-border bg-warning-subtle/35 p-3 text-xs text-foreground">
                <p className="font-medium">
                  Notice does not automatically change your operating hours or
                  live status
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  To update what students see on your Open/Closed badge, use the
                  dedicated schedule or live status workspace as well:
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button asChild type="button" size="sm" variant="outline" className="h-7 text-xs">
                    <Link href={`${actorPrefix}/shops/${shopId}/status`}>
                      <Radio className="h-3 w-3" aria-hidden="true" />
                      <span>Update live status</span>
                    </Link>
                  </Button>
                  <Button asChild type="button" size="sm" variant="outline" className="h-7 text-xs">
                    <Link href={`${actorPrefix}/shops/${shopId}/hours`}>
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      <span>Edit opening hours</span>
                    </Link>
                  </Button>
                </div>
              </div>
            )}

            {/* Title */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="ann-title">Title</Label>
                <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                  {title.length}/{ANNOUNCEMENT_TITLE_MAX}
                </span>
              </div>
              <Input
                id="ann-title"
                value={title}
                maxLength={ANNOUNCEMENT_TITLE_MAX}
                required
                onChange={(e) => {
                  setTitle(e.target.value);
                  setIsDirty(true);
                }}
                placeholder={
                  isOffer
                    ? "e.g. Evening 15% Off on Cold Coffee & Sandwiches"
                    : "e.g. Fresh Stock of A4 Notebooks & Lab Records"
                }
              />
            </div>

            {/* Description */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="ann-content">Description</Label>
                <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                  {content.length}/{ANNOUNCEMENT_CONTENT_MAX}
                </span>
              </div>
              <Textarea
                id="ann-content"
                value={content}
                maxLength={ANNOUNCEMENT_CONTENT_MAX}
                rows={4}
                required
                onChange={(e) => {
                  setContent(e.target.value);
                  setIsDirty(true);
                }}
                placeholder="Share accurate details students need to know, including any offer conditions or pickup timings."
              />
            </div>

            {/* Promotional pricing section (offer categories only) */}
            {isOffer && (
              <div className="space-y-3 rounded-xl border border-accent/35 bg-secondary/25 p-4">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
                  <h3 className="font-heading text-sm font-bold text-foreground">
                    Promotional Offer Pricing
                  </h3>
                </div>
                <p className="text-xs text-muted-foreground">
                  Optional: attach an exact discount to linked catalogue items.
                  Active promotional prices automatically apply while this offer
                  is live and revert to regular prices once expired.
                </p>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="ann-discount-type" className="text-xs">
                      Discount type
                    </Label>
                    <select
                      id="ann-discount-type"
                      value={discountType}
                      onChange={(e) => {
                        setDiscountType(
                          e.target.value as DiscountType | "none"
                        );
                        setIsDirty(true);
                      }}
                      className="flex h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      <option value="none">Highlight / Special only</option>
                      <option value="percentage">Percentage off (%)</option>
                      <option value="fixed_amount">Fixed INR off (₹)</option>
                      <option value="special_price">
                        Special promo price (₹)
                      </option>
                    </select>
                  </div>

                  {discountType !== "none" && (
                    <div className="space-y-1.5">
                      <Label htmlFor="ann-discount-value" className="text-xs">
                        {discountType === "percentage"
                          ? "Discount (%)"
                          : discountType === "fixed_amount"
                            ? "Discount amount (₹)"
                            : "Default promo price (₹)"}
                      </Label>
                      <Input
                        id="ann-discount-value"
                        type="number"
                        step="0.01"
                        min={discountType === "special_price" ? "0" : "0.01"}
                        max={discountType === "percentage" ? "99.99" : "999999.99"}
                        value={discountValueInput}
                        onChange={(e) => {
                          setDiscountValueInput(e.target.value);
                          setIsDirty(true);
                        }}
                        placeholder={
                          discountType === "percentage"
                            ? "e.g. 15"
                            : discountType === "fixed_amount"
                              ? "e.g. 20"
                              : "e.g. 49"
                        }
                        className="h-9 text-xs"
                      />
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="ann-promo-badge" className="text-xs">
                      Offer badge (optional)
                    </Label>
                    <Input
                      id="ann-promo-badge"
                      value={promoBadge}
                      maxLength={PROMO_BADGE_MAX}
                      onChange={(e) => {
                        setPromoBadge(e.target.value);
                        setIsDirty(true);
                      }}
                      placeholder="e.g. Weekend Deal"
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Schedule & Validity Window (IST) */}
            <div className="space-y-3 rounded-xl border border-border bg-card p-4">
              <h3 className="font-heading text-sm font-bold text-foreground">
                Schedule &amp; Validity (IST)
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label className="text-xs">
                    Start date &amp; time (blank = start immediately)
                  </Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      type="date"
                      aria-label="Start date (IST)"
                      value={startDate}
                      onChange={(e) => {
                        setStartDate(e.target.value);
                        if (e.target.value && !startTime) setStartTime("09:00");
                        setIsDirty(true);
                      }}
                      className="h-9 text-xs"
                    />
                    <Input
                      type="time"
                      aria-label="Start time (IST)"
                      value={startTime}
                      onChange={(e) => {
                        setStartTime(e.target.value);
                        setIsDirty(true);
                      }}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">
                    Expiry date &amp; time (blank = no auto-expiry)
                  </Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      type="date"
                      aria-label="Expiry date (IST)"
                      value={expiryDate}
                      onChange={(e) => {
                        setExpiryDate(e.target.value);
                        if (e.target.value && !expiryTime) setExpiryTime("22:00");
                        setIsDirty(true);
                      }}
                      className="h-9 text-xs"
                    />
                    <Input
                      type="time"
                      aria-label="Expiry time (IST)"
                      value={expiryTime}
                      onChange={(e) => {
                        setExpiryTime(e.target.value);
                        setIsDirty(true);
                      }}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2.5">
                  <Switch
                    id="ann-pinned"
                    checked={isPinned}
                    onCheckedChange={(v) => {
                      setIsPinned(v);
                      setIsDirty(true);
                    }}
                  />
                  <Label htmlFor="ann-pinned" className="cursor-pointer text-xs">
                    <span className="inline-flex items-center gap-1 font-medium">
                      <Pin className="h-3 w-3 text-primary" aria-hidden="true" />
                      Pin to top of shop page
                    </span>
                  </Label>
                </div>

                <div className="flex items-center gap-2.5">
                  <Switch
                    id="ann-upcoming-public"
                    checked={showUpcomingPublicly}
                    onCheckedChange={(v) => {
                      setShowUpcomingPublicly(v);
                      setIsDirty(true);
                    }}
                  />
                  <Label
                    htmlFor="ann-upcoming-public"
                    className="cursor-pointer text-xs"
                  >
                    Announce upcoming before start time
                  </Label>
                </div>
              </div>
            </div>

            {/* Related Catalogue Items */}
            {linkableItems.length > 0 && (
              <div className="space-y-2.5 rounded-xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-heading text-sm font-bold text-foreground">
                      Related Catalogue Items ({selectedIds.length} selected)
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      Link specific items to highlight them or apply promotional
                      pricing.
                    </p>
                  </div>
                  <div className="relative w-full sm:w-52">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <Input
                      type="search"
                      value={itemSearch}
                      onChange={(e) => setItemSearch(e.target.value)}
                      placeholder="Filter items..."
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                </div>

                <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                  {filteredLinkableItems.map((item) => {
                    const isChecked = Boolean(selectedItems[item.id]?.selected);
                    const preview = itemPricePreviews.get(item.id);
                    const baseRegular = item.originalPrice ?? item.price;

                    return (
                      <div
                        key={item.id}
                        className={`rounded-lg border px-3 py-2 text-xs transition-colors ${
                          isChecked
                            ? "border-primary/50 bg-secondary/40"
                            : "border-border bg-background"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleItem(item.id)}
                              className="h-4 w-4 rounded border-input accent-primary"
                            />
                            <span className="truncate font-medium text-foreground">
                              {item.name}
                            </span>
                            <span className="text-[11px] text-muted-foreground">
                              ({item.categoryName})
                            </span>
                            {!item.isActive && (
                              <Badge variant="outline" className="text-[10px]">
                                Draft item
                              </Badge>
                            )}
                          </label>

                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {baseRegular !== null
                                ? formatInr(baseRegular)
                                : "Enquiry"}
                            </span>
                            <ItemAvailabilityBadge
                              state={item.availabilityStatus}
                            />
                          </div>
                        </div>

                        {isChecked &&
                          isOffer &&
                          discountType === "special_price" && (
                            <div className="mt-2 flex items-center gap-2 pl-6">
                              <Label
                                htmlFor={`promo-price-${item.id}`}
                                className="text-[11px] text-muted-foreground"
                              >
                                Item promo price (₹):
                              </Label>
                              <Input
                                id={`promo-price-${item.id}`}
                                type="number"
                                step="0.01"
                                min="0"
                                value={selectedItems[item.id]?.promoPriceInput ?? ""}
                                onChange={(e) =>
                                  updateItemPromoPrice(item.id, e.target.value)
                                }
                                placeholder={
                                  discountValueInput || "Custom ₹"
                                }
                                className="h-7 w-28 text-xs"
                              />
                            </div>
                          )}

                        {isChecked && preview && (
                          <div className="mt-1.5 pl-6 text-[11px]">
                            {preview.ok ? (
                              <span className="inline-flex items-center gap-1.5 font-medium text-status-open">
                                <Check className="h-3 w-3" aria-hidden="true" />
                                <span>
                                  {`${formatInr(preview.regularPrice)} -> ${formatInr(preview.promoPrice)} (Save ${formatInr(preview.savingsAmount)} / ${preview.savingsPercent}%)`}
                                </span>
                              </span>
                            ) : (
                              <span className="text-destructive">
                                {preview.error}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Optional Announcement Image (Private Storage) */}
            <div className="space-y-2.5 rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-heading text-sm font-bold text-foreground">
                    Optional Promotional Image
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    Stored in private Storage (WebP, max 5 MB). Only signed for
                    authorized viewers.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{displayedImageUrl ? "Replace photo" : "Upload photo"}</span>
                  </Button>
                  {displayedImageUrl && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      onClick={() => {
                        setPendingFile(null);
                        setRemoveExistingImage(true);
                        setIsDirty(true);
                        if (fileInputRef.current) fileInputRef.current.value = "";
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Remove</span>
                    </Button>
                  )}
                </div>
              </div>

              {displayedImageUrl && (
                <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
                  <div className="relative aspect-[16/10] overflow-hidden rounded-lg border border-border bg-muted">
                    {pendingPreviewUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={pendingPreviewUrl}
                        alt={imageAltText || title || "Announcement preview"}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <AuthorizedImage
                        src={displayedImageUrl}
                        alt={imageAltText || title || "Announcement image"}
                        fallbackLabel="Announcement"
                      />
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ann-img-alt" className="text-xs">
                      Image description (alt text)
                    </Label>
                    <Input
                      id="ann-img-alt"
                      value={imageAltText}
                      maxLength={200}
                      onChange={(e) => {
                        setImageAltText(e.target.value);
                        setIsDirty(true);
                      }}
                      placeholder="Describe the photo for accessibility"
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
              )}
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={() => handleRequestClose(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                <span>
                  {editing
                    ? "Save changes"
                    : publicationStatus === "published"
                      ? "Publish now"
                      : "Save draft"}
                </span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Unsaved changes guard */}
      <Dialog open={confirmDiscardOpen} onOpenChange={setConfirmDiscardOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Discard unsaved changes?</DialogTitle>
            <DialogDescription>
              You have unsaved edits to this announcement. Closing now will
              discard them.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmDiscardOpen(false)}
            >
              Keep editing
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setConfirmDiscardOpen(false);
                setIsDirty(false);
                onOpenChange(false);
              }}
            >
              Discard changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Publish confirmation dialog */}
      <Dialog open={confirmPublishOpen} onOpenChange={setConfirmPublishOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Publish to NITR Campus Connect?</DialogTitle>
            <DialogDescription>
              {`This will publish "${title.trim()}" for ${shopName}. Students will see it during its active validity window once the shop is published and verified.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => setConfirmPublishOpen(false)}
            >
              Review again
            </Button>
            <Button
              type="button"
              disabled={submitting}
              onClick={() => void executeSave()}
            >
              {submitting && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>Confirm publish</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
