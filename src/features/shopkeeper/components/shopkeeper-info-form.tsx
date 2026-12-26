"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, LoaderCircle, Lock, Save } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ShopFormOptions } from "@/features/admin/lib/shop-management-server";
import { PRICE_RANGE_OPTIONS } from "@/features/admin/lib/shop-management-validation";
import { updateShopkeeperShopInfoAction } from "../shop-info-actions";

export interface ShopkeeperInfoInitialValues {
  shopId: string;
  name: string;
  slug: string;
  shopTypeLabel: string;
  publicationLabel: string;
  verificationLabel: string;
  shortDescription: string;
  description: string;
  campusZoneId: string;
  locationDescription: string;
  nearbyLandmark: string;
  contactPhone: string;
  contactEmail: string;
  contactNote: string;
  priceRange: string;
  categoryIds: string[];
}

export function ShopkeeperInfoForm({
  initial,
  options,
}: {
  initial: ShopkeeperInfoInitialValues;
  options: ShopFormOptions;
}) {
  const router = useRouter();
  const [name, setName] = React.useState(initial.name);
  const [shortDescription, setShortDescription] = React.useState(
    initial.shortDescription
  );
  const [description, setDescription] = React.useState(initial.description);
  const [campusZoneId, setCampusZoneId] = React.useState(initial.campusZoneId);
  const [locationDescription, setLocationDescription] = React.useState(
    initial.locationDescription
  );
  const [nearbyLandmark, setNearbyLandmark] = React.useState(
    initial.nearbyLandmark
  );
  const [contactPhone, setContactPhone] = React.useState(initial.contactPhone);
  const [contactEmail, setContactEmail] = React.useState(initial.contactEmail);
  const [contactNote, setContactNote] = React.useState(initial.contactNote);
  const [priceRange, setPriceRange] = React.useState(initial.priceRange);
  const [categoryIds, setCategoryIds] = React.useState<string[]>(
    initial.categoryIds
  );

  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const isDirty = React.useMemo(() => {
    const sameCats =
      categoryIds.length === initial.categoryIds.length &&
      categoryIds.every((id, idx) => id === initial.categoryIds[idx]);
    return (
      name !== initial.name ||
      shortDescription !== initial.shortDescription ||
      description !== initial.description ||
      campusZoneId !== initial.campusZoneId ||
      locationDescription !== initial.locationDescription ||
      nearbyLandmark !== initial.nearbyLandmark ||
      contactPhone !== initial.contactPhone ||
      contactEmail !== initial.contactEmail ||
      contactNote !== initial.contactNote ||
      priceRange !== initial.priceRange ||
      !sameCats
    );
  }, [
    name,
    shortDescription,
    description,
    campusZoneId,
    locationDescription,
    nearbyLandmark,
    contactPhone,
    contactEmail,
    contactNote,
    priceRange,
    categoryIds,
    initial,
  ]);

  React.useEffect(() => {
    if (!isDirty || submitting) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty, submitting]);

  function toggleCategory(catId: string) {
    setCategoryIds((prev) =>
      prev.includes(catId)
        ? prev.filter((id) => id !== catId)
        : prev.length < 8
          ? [...prev, catId]
          : prev
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.set("shopId", initial.shopId);
      fd.set("name", name);
      fd.set("shortDescription", shortDescription);
      fd.set("description", description);
      fd.set("campusZoneId", campusZoneId);
      fd.set("locationDescription", locationDescription);
      fd.set("nearbyLandmark", nearbyLandmark);
      fd.set("contactPhone", contactPhone);
      fd.set("contactEmail", contactEmail);
      fd.set("contactNote", contactNote);
      fd.set("priceRange", priceRange);
      categoryIds.forEach((id) => fd.append("categoryIds", id));

      const res = await updateShopkeeperShopInfoAction(fd);
      if (!res.ok) {
        const msg = res.error ?? "Unable to save shop information.";
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }
      toast.success(res.message ?? "Shop information saved.");
      router.refresh();
    } catch {
      const msg = "Unable to connect right now. Your changes were not saved.";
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

      {/* Read-only administrator-controlled properties */}
      <Card className="border-border bg-secondary/25">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 font-heading text-sm">
            <Lock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <span>Administrator-controlled listing settings</span>
          </CardTitle>
          <CardDescription className="text-xs">
            URL slug, verification, publication status, featured placement, and
            archiving are managed by campus administrators.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant="outline" className="font-mono">
            /shops/{initial.slug}
          </Badge>
          <Badge variant="secondary">{initial.shopTypeLabel}</Badge>
          <Badge variant="secondary">{initial.publicationLabel}</Badge>
          <Badge variant="secondary">{initial.verificationLabel}</Badge>
        </CardContent>
      </Card>

      {/* Permitted Business Details */}
      <Card>
        <CardHeader>
          <CardTitle className="font-heading text-base">
            Business Details
          </CardTitle>
          <CardDescription className="text-xs">
            Keep your shop name, descriptions, categories, and price guide
            accurate for campus visitors.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sk-shop-name">
                Shop name <span className="text-destructive">*</span>
              </Label>
              <Input
                id="sk-shop-name"
                name="name"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={submitting}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sk-price-range">Price range</Label>
              <select
                id="sk-price-range"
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

          {options.categories.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label>Categories</Label>
                <span className="text-[11px] text-muted-foreground">
                  First selected is primary ({categoryIds.length}/8)
                </span>
              </div>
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
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="sk-short-desc">Short description</Label>
            <Input
              id="sk-short-desc"
              name="shortDescription"
              maxLength={220}
              value={shortDescription}
              onChange={(e) => setShortDescription(e.target.value)}
              placeholder="Brief summary displayed on directory cards"
              disabled={submitting}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sk-desc">Detailed description</Label>
            <Textarea
              id="sk-desc"
              name="description"
              rows={4}
              maxLength={2500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Tell students about your specialties, services, or seating..."
              disabled={submitting}
            />
          </div>
        </CardContent>
      </Card>

      {/* Location & Public Contact */}
      <Card>
        <CardHeader>
          <CardTitle className="font-heading text-base">
            Location &amp; Contact Information
          </CardTitle>
          <CardDescription className="text-xs">
            Only add phone numbers or email addresses you want displayed
            publicly when your shop is published.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {options.zones.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="sk-zone">Campus zone</Label>
                <select
                  id="sk-zone"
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
              <Label htmlFor="sk-location">Campus location</Label>
              <Input
                id="sk-location"
                name="locationDescription"
                maxLength={240}
                value={locationDescription}
                onChange={(e) => setLocationDescription(e.target.value)}
                placeholder="Building, floor, or shop number"
                disabled={submitting}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sk-landmark">Nearby landmark</Label>
              <Input
                id="sk-landmark"
                name="nearbyLandmark"
                maxLength={160}
                value={nearbyLandmark}
                onChange={(e) => setNearbyLandmark(e.target.value)}
                placeholder="e.g., Next to Hall 5 main entrance"
                disabled={submitting}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sk-phone">Contact phone (optional)</Label>
              <Input
                id="sk-phone"
                name="contactPhone"
                type="tel"
                maxLength={32}
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                disabled={submitting}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sk-email">Contact email (optional)</Label>
              <Input
                id="sk-email"
                name="contactEmail"
                type="email"
                maxLength={160}
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                disabled={submitting}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sk-contact-note">Contact note (optional)</Label>
            <Input
              id="sk-contact-note"
              name="contactNote"
              maxLength={240}
              value={contactNote}
              onChange={(e) => setContactNote(e.target.value)}
              disabled={submitting}
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {isDirty && (
            <Badge variant="warning" className="text-[11px]">
              Unsaved changes
            </Badge>
          )}
        </div>
        <Button type="submit" disabled={submitting || !isDirty}>
          {submitting ? (
            <>
              <LoaderCircle
                className="h-4 w-4 animate-spin"
                aria-hidden="true"
              />
              <span>Saving…</span>
            </>
          ) : (
            <>
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>Save shop information</span>
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
