"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  ImagePlus,
  LoaderCircle,
  Save,
  Star,
  X,
} from "lucide-react";
import { toast } from "sonner";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Enums } from "@/types/database.generated";
import { setShopCoverImage } from "@/features/shopkeeper/dashboard-actions";
import {
  createAdminShopAction,
  updateAdminShopAction,
} from "../shop-management-actions";
import type { ShopFormOptions } from "../lib/shop-management-server";
import {
  CATALOG_MODE_OPTIONS,
  PRICE_RANGE_OPTIONS,
  SHOP_TYPE_OPTIONS,
  slugifyShopName,
} from "../lib/shop-management-validation";

export interface AdminShopFormInitialValues {
  shopId?: string;
  name: string;
  slug: string;
  shopType: Enums<"shop_type">;
  catalogMode: Enums<"catalog_mode">;
  shortDescription: string;
  description: string;
  campusZoneId: string;
  locationDescription: string;
  nearbyLandmark: string;
  contactPhone: string;
  contactEmail: string;
  contactNote: string;
  priceRange: string;
  isFeatured: boolean;
  categoryIds: string[];
  publicationStatus?: Enums<"publication_status">;
  verificationStatus?: Enums<"verification_status">;
}

interface AdminShopFormProps {
  mode: "create" | "edit";
  initialValues?: AdminShopFormInitialValues;
  options: ShopFormOptions;
}

const DEFAULT_VALUES: AdminShopFormInitialValues = {
  name: "",
  slug: "",
  shopType: "cafe-canteen",
  catalogMode: "menu",
  shortDescription: "",
  description: "",
  campusZoneId: "",
  locationDescription: "",
  nearbyLandmark: "",
  contactPhone: "",
  contactEmail: "",
  contactNote: "",
  priceRange: "",
  isFeatured: false,
  categoryIds: [],
};

export function AdminShopForm({
  mode,
  initialValues,
  options,
}: AdminShopFormProps) {
  const router = useRouter();
  const base = initialValues ?? DEFAULT_VALUES;
  const isArchived = mode === "edit" && base.publicationStatus === "archived";

  const [name, setName] = React.useState(base.name);
  const [slug, setSlug] = React.useState(base.slug);
  const [slugTouched, setSlugTouched] = React.useState(mode === "edit");
  const [shopType, setShopType] = React.useState<Enums<"shop_type">>(
    base.shopType
  );
  const [catalogMode, setCatalogMode] = React.useState<Enums<"catalog_mode">>(
    base.catalogMode
  );
  const [shortDescription, setShortDescription] = React.useState(
    base.shortDescription
  );
  const [description, setDescription] = React.useState(base.description);
  const [campusZoneId, setCampusZoneId] = React.useState(base.campusZoneId);
  const [locationDescription, setLocationDescription] = React.useState(
    base.locationDescription
  );
  const [nearbyLandmark, setNearbyLandmark] = React.useState(
    base.nearbyLandmark
  );
  const [contactPhone, setContactPhone] = React.useState(base.contactPhone);
  const [contactEmail, setContactEmail] = React.useState(base.contactEmail);
  const [contactNote, setContactNote] = React.useState(base.contactNote);
  const [priceRange, setPriceRange] = React.useState(base.priceRange);
  const [isFeatured, setIsFeatured] = React.useState(base.isFeatured);
  const [categoryIds, setCategoryIds] = React.useState<string[]>(
    base.categoryIds
  );

  // Create-only optional initial states (default strictly draft + unverified)
  const [initialVerification, setInitialVerification] = React.useState<
    "unverified" | "pending" | "verified"
  >("unverified");
  const [initialPublication, setInitialPublication] = React.useState<
    "draft" | "published"
  >("draft");
  const [auditNote, setAuditNote] = React.useState("");

  // Create-only optional initial images (uploaded via Step 11 private Storage right after shop creation)
  const [coverFile, setCoverFile] = React.useState<File | null>(null);
  const [galleryFiles, setGalleryFiles] = React.useState<File[]>([]);

  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [discardDialogOpen, setDiscardDialogOpen] = React.useState(false);

  const isDirty = React.useMemo(() => {
    const sameCats =
      categoryIds.length === base.categoryIds.length &&
      categoryIds.every((id, idx) => id === base.categoryIds[idx]);
    return (
      name !== base.name ||
      slug !== base.slug ||
      shopType !== base.shopType ||
      catalogMode !== base.catalogMode ||
      shortDescription !== base.shortDescription ||
      description !== base.description ||
      campusZoneId !== base.campusZoneId ||
      locationDescription !== base.locationDescription ||
      nearbyLandmark !== base.nearbyLandmark ||
      contactPhone !== base.contactPhone ||
      contactEmail !== base.contactEmail ||
      contactNote !== base.contactNote ||
      priceRange !== base.priceRange ||
      isFeatured !== base.isFeatured ||
      !sameCats ||
      auditNote.trim().length > 0 ||
      Boolean(coverFile) ||
      galleryFiles.length > 0
    );
  }, [
    name,
    slug,
    shopType,
    catalogMode,
    shortDescription,
    description,
    campusZoneId,
    locationDescription,
    nearbyLandmark,
    contactPhone,
    contactEmail,
    contactNote,
    priceRange,
    isFeatured,
    categoryIds,
    auditNote,
    coverFile,
    galleryFiles,
    base,
  ]);

  // Warn before accidental browser navigation when unsaved changes exist.
  React.useEffect(() => {
    if (!isDirty || submitting) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty, submitting]);

  function handleNameChange(next: string) {
    setName(next);
    if (mode === "create" && !slugTouched) {
      setSlug(next.trim() ? slugifyShopName(next) : "");
    }
  }

  function toggleCategory(catId: string) {
    setCategoryIds((prev) =>
      prev.includes(catId)
        ? prev.filter((id) => id !== catId)
        : prev.length < 8
          ? [...prev, catId]
          : prev
    );
  }

  async function uploadInitialMedia(shopId: string, shopName: string) {
    const failures: string[] = [];
    if (coverFile) {
      try {
        const fd = new FormData();
        fd.append("file", coverFile);
        fd.append("shopId", shopId);
        fd.append("kind", "cover");
        fd.append("altText", `${shopName} cover photograph`);
        const res = await fetch("/api/media/shop", {
          method: "POST",
          body: fd,
        });
        if (res.ok) {
          const json = (await res.json()) as { id?: string };
          if (json.id) {
            const coverForm = new FormData();
            coverForm.set("shopId", shopId);
            coverForm.set("mediaId", json.id);
            await setShopCoverImage(coverForm);
          }
        } else {
          failures.push("cover photo");
        }
      } catch {
        failures.push("cover photo");
      }
    }

    for (let i = 0; i < galleryFiles.length; i++) {
      const f = galleryFiles[i];
      if (!f) continue;
      try {
        const fd = new FormData();
        fd.append("file", f);
        fd.append("shopId", shopId);
        fd.append("kind", "gallery");
        fd.append("altText", `${shopName} gallery photo ${i + 1}`);
        const res = await fetch("/api/media/shop", {
          method: "POST",
          body: fd,
        });
        if (!res.ok) failures.push(f.name);
      } catch {
        failures.push(f.name);
      }
    }

    return failures;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const fd = new FormData();
      if (mode === "edit" && base.shopId) fd.set("shopId", base.shopId);
      fd.set("name", name);
      fd.set("slug", slug);
      fd.set("shopType", shopType);
      fd.set("catalogMode", catalogMode);
      fd.set("shortDescription", shortDescription);
      fd.set("description", description);
      fd.set("campusZoneId", campusZoneId);
      fd.set("locationDescription", locationDescription);
      fd.set("nearbyLandmark", nearbyLandmark);
      fd.set("contactPhone", contactPhone);
      fd.set("contactEmail", contactEmail);
      fd.set("contactNote", contactNote);
      fd.set("priceRange", priceRange);
      fd.set("isFeatured", isFeatured ? "true" : "false");
      categoryIds.forEach((id) => fd.append("categoryIds", id));
      fd.set("auditNote", auditNote);

      if (mode === "create") {
        fd.set("initialVerification", initialVerification);
        fd.set("initialPublication", initialPublication);
        const res = await createAdminShopAction(fd);
        if (!res.ok || !res.data?.shopId) {
          const msg = res.error ?? "Unable to create shop.";
          setErrorMsg(msg);
          toast.error(msg);
          return;
        }

        const mediaFailures = await uploadInitialMedia(
          res.data.shopId,
          name.trim()
        );
        if (mediaFailures.length > 0) {
          toast.warning(
            `Shop created, but some images could not be uploaded (${mediaFailures.join(", ")}). You can retry them below.`
          );
        } else {
          toast.success(
            res.message ?? `Shop created with slug /${res.data.slug}.`
          );
        }
        router.push(`/admin/shops/${res.data.shopId}/edit`);
        router.refresh();
      } else {
        const res = await updateAdminShopAction(fd);
        if (!res.ok) {
          const msg = res.error ?? "Unable to save shop updates.";
          setErrorMsg(msg);
          toast.error(msg);
          return;
        }
        setAuditNote("");
        toast.success(res.message ?? "Shop details saved.");
        router.refresh();
      }
    } catch {
      const msg = "Unable to connect right now. Your inputs were not saved.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate>
      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{errorMsg}</span>
        </div>
      )}

      {isDirty && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-warning-border bg-warning-subtle/40 px-4 py-2.5 text-xs text-foreground">
          <span>You have unsaved changes on this form.</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 text-xs"
            onClick={() => setDiscardDialogOpen(true)}
            disabled={submitting}
          >
            Discard changes
          </Button>
        </div>
      )}

      {/* Core Identity */}
      <Card>
        <CardHeader>
          <CardTitle className="font-heading text-base">
            Business Identity &amp; Classification
          </CardTitle>
          <CardDescription className="text-xs">
            Enter the official shop name, URL slug, type, and categories.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="shop-name">
                Shop or restaurant name <span className="text-destructive">*</span>
              </Label>
              <Input
                id="shop-name"
                name="name"
                required
                maxLength={120}
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="e.g., SAC Courtyard Café"
                disabled={submitting}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="shop-slug">
                URL slug{" "}
                {mode === "edit" && <span className="text-destructive">*</span>}
              </Label>
              <Input
                id="shop-slug"
                name="slug"
                maxLength={80}
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value.toLowerCase());
                }}
                placeholder="auto-generated-from-name"
                className="font-mono text-sm"
                disabled={submitting}
              />
              <p className="text-[11px] text-muted-foreground">
                {mode === "create"
                  ? "Auto-generated from name. Duplicate slugs automatically receive a numeric suffix."
                  : "Public path: /shops/" + (slug || "your-slug")}
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="shop-type">Shop type</Label>
              <select
                id="shop-type"
                name="shopType"
                value={shopType}
                onChange={(e) =>
                  setShopType(e.target.value as Enums<"shop_type">)
                }
                disabled={submitting}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                {SHOP_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="catalog-mode">Catalogue structure</Label>
              <select
                id="catalog-mode"
                name="catalogMode"
                value={catalogMode}
                onChange={(e) =>
                  setCatalogMode(e.target.value as Enums<"catalog_mode">)
                }
                disabled={submitting}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                {CATALOG_MODE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="price-range">Price range</Label>
              <select
                id="price-range"
                name="priceRange"
                value={priceRange}
                onChange={(e) => setPriceRange(e.target.value)}
                disabled={submitting}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                {PRICE_RANGE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Categories multi-select */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label>Categories</Label>
              <span className="text-[11px] text-muted-foreground">
                First selected category is marked primary ({categoryIds.length}/8)
              </span>
            </div>
            {options.categories.length === 0 ? (
              <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">
                No active categories configured yet. You can still save the shop
                and assign categories later.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {options.categories.map((cat) => {
                  const idx = categoryIds.indexOf(cat.id);
                  const checked = idx >= 0;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      disabled={submitting}
                      onClick={() => toggleCategory(cat.id)}
                      aria-pressed={checked}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                        checked
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-foreground hover:bg-muted"
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" aria-hidden="true" />}
                      <span>{cat.name}</span>
                      {idx === 0 && (
                        <span className="rounded bg-primary-foreground/20 px-1 text-[10px]">
                          Primary
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="short-description">Short description</Label>
            <Input
              id="short-description"
              name="shortDescription"
              maxLength={220}
              value={shortDescription}
              onChange={(e) => setShortDescription(e.target.value)}
              placeholder="Concise one-line summary shown on directory cards"
              disabled={submitting}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="detailed-description">Detailed description</Label>
            <Textarea
              id="detailed-description"
              name="description"
              rows={4}
              maxLength={2500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Specialties, services offered, seating, or helpful visitor details..."
              disabled={submitting}
            />
          </div>
        </CardContent>
      </Card>

      {/* Campus Location & Contact */}
      <Card>
        <CardHeader>
          <CardTitle className="font-heading text-base">
            Campus Location &amp; Public Contact
          </CardTitle>
          <CardDescription className="text-xs">
            Only include contact numbers or email addresses explicitly authorized
            for public campus display.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {options.zones.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="campus-zone">Campus zone</Label>
                <select
                  id="campus-zone"
                  name="campusZoneId"
                  value={campusZoneId}
                  onChange={(e) => setCampusZoneId(e.target.value)}
                  disabled={submitting}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <option value="">Not assigned</option>
                  {options.zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="location-description">Campus location</Label>
              <Input
                id="location-description"
                name="locationDescription"
                maxLength={240}
                value={locationDescription}
                onChange={(e) => setLocationDescription(e.target.value)}
                placeholder="e.g., Ground Floor, Student Activity Centre"
                disabled={submitting}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="nearby-landmark">Nearby landmark</Label>
              <Input
                id="nearby-landmark"
                name="nearbyLandmark"
                maxLength={160}
                value={nearbyLandmark}
                onChange={(e) => setNearbyLandmark(e.target.value)}
                placeholder="e.g., Opposite Central Library main steps"
                disabled={submitting}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="contact-phone">
                Contact number (optional, authorized for publication)
              </Label>
              <Input
                id="contact-phone"
                name="contactPhone"
                type="tel"
                maxLength={32}
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="+91 98765 43210"
                disabled={submitting}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="contact-email">Email address (optional)</Label>
              <Input
                id="contact-email"
                name="contactEmail"
                type="email"
                maxLength={160}
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="shop@example.com"
                disabled={submitting}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="contact-note">Contact note (optional)</Label>
            <Input
              id="contact-note"
              name="contactNote"
              maxLength={240}
              value={contactNote}
              onChange={(e) => setContactNote(e.target.value)}
              placeholder="e.g., Call during opening hours for bulk printing enquiries"
              disabled={submitting}
            />
          </div>
        </CardContent>
      </Card>

      {/* Initial Images on Create (reuses Step 11 private Storage immediately after shop creation) */}
      {mode === "create" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-heading text-base">
              <ImagePlus className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Initial Photographs (Optional)</span>
            </CardTitle>
            <CardDescription className="text-xs">
              Uploaded securely to private `campus-images` storage with server-side
              validation (JPEG, PNG, or WebP). You can also add or replace images
              anytime after creation.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="initial-cover">Cover photograph</Label>
              <Input
                id="initial-cover"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={submitting}
                onChange={(e) => setCoverFile(e.target.files?.[0] ?? null)}
              />
              {coverFile && (
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="truncate">{coverFile.name}</span>
                  <button
                    type="button"
                    onClick={() => setCoverFile(null)}
                    className="text-destructive hover:underline"
                  >
                    <X className="h-3.5 w-3.5" aria-label="Remove cover file" />
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="initial-gallery">
                Additional gallery photographs (up to 4)
              </Label>
              <Input
                id="initial-gallery"
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                disabled={submitting}
                onChange={(e) =>
                  setGalleryFiles(Array.from(e.target.files ?? []).slice(0, 4))
                }
              />
              {galleryFiles.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  {galleryFiles.length} gallery{" "}
                  {galleryFiles.length === 1 ? "photo" : "photos"} selected
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Visibility, Featured & Audit Note */}
      <Card>
        <CardHeader>
          <CardTitle className="font-heading text-base">
            Administrative Settings &amp; Audit Note
          </CardTitle>
          <CardDescription className="text-xs">
            {mode === "create"
              ? "New shops stay Draft and Unverified by default until verified and published."
              : "Use the Lifecycle Controls panel on this page to verify, publish, unpublish, archive, or restore this shop."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <label className="flex items-start gap-3 rounded-lg border border-border bg-secondary/20 p-3.5">
            <input
              type="checkbox"
              name="isFeatured"
              checked={isArchived ? false : isFeatured}
              disabled={submitting || isArchived}
              onChange={(e) => setIsFeatured(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-primary"
            />
            <span className="space-y-0.5 text-sm">
              <span className="flex items-center gap-1.5 font-medium text-foreground">
                <Star className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                Feature on homepage
              </span>
              <span className="block text-xs text-muted-foreground">
                Featured shops are highlighted on the public homepage once
                verified and published.
              </span>
            </span>
          </label>

          {mode === "create" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="initial-verification">
                  Initial verification status
                </Label>
                <select
                  id="initial-verification"
                  name="initialVerification"
                  value={initialVerification}
                  onChange={(e) => {
                    const next = e.target.value as
                      | "unverified"
                      | "pending"
                      | "verified";
                    setInitialVerification(next);
                    if (next !== "verified" && initialPublication === "published") {
                      setInitialPublication("draft");
                    }
                  }}
                  disabled={submitting}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <option value="unverified">Unverified (Default)</option>
                  <option value="pending">Pending verification</option>
                  <option value="verified">Verified</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="initial-publication">
                  Initial publication status
                </Label>
                <select
                  id="initial-publication"
                  name="initialPublication"
                  value={initialPublication}
                  onChange={(e) =>
                    setInitialPublication(
                      e.target.value as "draft" | "published"
                    )
                  }
                  disabled={submitting}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <option value="draft">Draft — Private (Default)</option>
                  <option
                    value="published"
                    disabled={initialVerification !== "verified"}
                  >
                    Published — Public (requires Verified)
                  </option>
                </select>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="audit-note">Administrative audit note (optional)</Label>
            <Input
              id="audit-note"
              name="auditNote"
              maxLength={500}
              value={auditNote}
              onChange={(e) => setAuditNote(e.target.value)}
              placeholder="e.g., Added official campus listing after in-person verification"
              disabled={submitting}
            />
          </div>
        </CardContent>
      </Card>

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={() => {
              if (isDirty) setDiscardDialogOpen(true);
              else router.push("/admin/shops");
            }}
          >
            Back to shops
          </Button>
          {isDirty && (
            <Badge variant="warning" className="text-[11px]">
              Unsaved changes
            </Badge>
          )}
        </div>

        <Button type="submit" disabled={submitting}>
          {submitting ? (
            <>
              <LoaderCircle
                className="h-4 w-4 animate-spin"
                aria-hidden="true"
              />
              <span>{mode === "create" ? "Creating shop…" : "Saving…"}</span>
            </>
          ) : (
            <>
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>
                {mode === "create" ? "Create shop" : "Save shop changes"}
              </span>
            </>
          )}
        </Button>
      </div>

      {/* Discard Unsaved Changes Confirmation Dialog */}
      <Dialog open={discardDialogOpen} onOpenChange={setDiscardDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Discard unsaved changes?</DialogTitle>
            <DialogDescription>
              You have unsaved edits on this shop form. Discarding will reset
              all fields back to their last saved state.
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
                setDiscardDialogOpen(false);
                router.push("/admin/shops");
              }}
            >
              Discard &amp; leave
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}
