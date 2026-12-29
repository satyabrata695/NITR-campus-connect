import Link from "next/link";
import {
  ArrowRight,
  Clock,
  ExternalLink,
  EyeOff,
  Image as ImageIcon,
  Info,
  Mail,
  MapPin,
  Megaphone,
  PackageCheck,
  Phone,
  Radio,
  Tag,
  UtensilsCrossed,
} from "lucide-react";
import { EmptyState } from "@/components/layout/state-blocks";
import {
  ItemAvailabilityBadge,
  OpeningStatusBadge,
} from "@/components/shared/status-indicators";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { PUBLIC_ROUTES } from "@/config/routes";
import { AuthorizedImage } from "@/features/media/components/authorized-image";
import { QuickStatusBar } from "@/features/status/components/quick-status-bar";
import {
  formatCatalogModeLabel,
  formatShopTypeLabel,
  getShopPublicationMeta,
} from "../lib/dashboard-helpers";
import type { ShopkeeperShopDetail } from "../lib/dashboard-server";

function formatTimestamp(iso: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

function formatPrice(price: number | null, currency: string): string {
  if (price === null || price === undefined) return "Enquiry / varies";
  if (currency === "INR") return `₹${price}`;
  return `${currency} ${price}`;
}

export function ShopOverviewView({
  shop,
  totalAssignedShops,
}: {
  shop: ShopkeeperShopDetail;
  totalAssignedShops: number;
}) {
  const pub = getShopPublicationMeta(
    shop.publicationStatus,
    shop.verificationStatus
  );
  const lastLiveUpdate = formatTimestamp(shop.liveStatusUpdatedAt);

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      {/* Top header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={pub.publicationVariant}>{pub.publicationLabel}</Badge>
            <Badge variant={pub.verificationVariant}>
              {pub.verificationLabel}
            </Badge>
            <Badge variant="outline">Role: {shop.assignmentRole}</Badge>
            <OpeningStatusBadge
              status={shop.effectiveStatus.status}
              label={shop.effectiveStatus.label}
            />
          </div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {shop.name}
          </h1>
          <p className="text-sm text-muted-foreground">
            {shop.shortDescription ||
              "Overview of your assigned campus shop, catalogue counts, hours, and photographs."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm">
            <Link href={`/shopkeeper/shops/${shop.shopId}/media`}>
              <ImageIcon className="h-4 w-4" aria-hidden="true" />
              <span>Manage photos</span>
            </Link>
          </Button>
          {pub.isPubliclyDiscoverable && (
            <Button asChild size="sm" variant="outline">
              <Link href={PUBLIC_ROUTES.SHOP_DETAIL(shop.slug)}>
                <span>View public page</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
          )}
          {totalAssignedShops > 1 && (
            <Button asChild size="sm" variant="ghost">
              <Link href="/shopkeeper/shops">All shops ({totalAssignedShops})</Link>
            </Button>
          )}
        </div>
      </div>

      {/* Publication / draft awareness notice */}
      {!pub.isPubliclyDiscoverable && (
        <div
          role="note"
          className="flex items-start gap-3 rounded-xl border border-warning-border bg-warning-subtle/40 px-4 py-3.5 text-sm text-foreground"
        >
          <EyeOff
            className="mt-0.5 h-4 w-4 shrink-0 text-warning"
            aria-hidden="true"
          />
          <div>
            <p className="font-medium">Not publicly visible yet</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {pub.visibilityExplanation} You can still prepare shop photographs
              and review your business details privately here.
            </p>
          </div>
        </div>
      )}

      {/* Prominent Quick Live Status Controls (Step 24) */}
      <QuickStatusBar
        shopId={shop.shopId}
        shopName={shop.name}
        isArchived={shop.publicationStatus === "archived"}
        totalAssignedShops={totalAssignedShops}
        effectiveStatus={shop.effectiveStatus}
        liveStatusUpdatedAt={shop.liveStatusUpdatedAt}
      />

      {/* Real database metrics grid (no fabricated analytics) */}
      <section aria-label="Shop summary counts" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Catalogue items</CardDescription>
            <CardTitle className="font-mono text-2xl font-bold">
              {shop.metrics.totalItems}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {shop.metrics.availableItems} available ·{" "}
            {shop.metrics.unavailableItems} unavailable
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Catalogue categories
            </CardDescription>
            <CardTitle className="font-mono text-2xl font-bold">
              {shop.metrics.categoryCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {formatCatalogModeLabel(shop.catalogMode)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Shop photographs
            </CardDescription>
            <CardTitle className="font-mono text-2xl font-bold">
              {shop.metrics.photoCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs">
            <Link
              href={`/shopkeeper/shops/${shop.shopId}/media`}
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Manage photos &amp; cover
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">
              Active announcements
            </CardDescription>
            <CardTitle className="font-mono text-2xl font-bold">
              {shop.metrics.activeAnnouncementCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {shop.announcements.length} total recorded
          </CardContent>
        </Card>
      </section>

      {/* Operating status & Shop information */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 font-heading text-lg">
                <Clock className="h-5 w-5 text-primary" aria-hidden="true" />
                <span>Operating hours &amp; status</span>
              </CardTitle>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="text-[11px]">
                  Asia/Kolkata
                </Badge>
                <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                  <Link href={`/shopkeeper/shops/${shop.shopId}/status`}>
                    <Radio className="h-3 w-3" aria-hidden="true" />
                    <span>Live status</span>
                  </Link>
                </Button>
                <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                  <Link href={`/shopkeeper/shops/${shop.shopId}/hours`}>
                    Manage hours
                  </Link>
                </Button>
              </div>
            </div>
            <CardDescription className="text-xs">
              Weekly opening hours, special schedules, and active manual live
              status overrides in IST.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-secondary/35 p-3.5">
              <div className="space-y-0.5">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Current effective status
                </p>
                <p className="text-xs text-muted-foreground">
                  {shop.effectiveStatus.sourceLabel} (
                  {shop.effectiveStatus.isConfirmed
                    ? "manually confirmed"
                    : shop.effectiveStatus.source === "unknown"
                      ? "unknown"
                      : "schedule-derived"}
                  )
                </p>
              </div>
              <OpeningStatusBadge
                status={shop.effectiveStatus.status}
                label={shop.effectiveStatus.label}
              />
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Today&apos;s operating hours
              </p>
              {shop.todaySessions.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No regular hours or date exceptions are configured for today.
                </p>
              ) : (
                <ul className="space-y-1.5 text-sm">
                  {shop.todaySessions.map((session, idx) => (
                    <li
                      key={idx}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2"
                    >
                      <span className="font-mono text-xs font-medium text-foreground">
                        {session.label}
                      </span>
                      {session.note && (
                        <span className="text-xs text-muted-foreground">
                          {session.note}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {lastLiveUpdate && (
              <p className="text-xs text-muted-foreground">
                Last reported live status update: {lastLiveUpdate}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 font-heading text-lg">
                <Info className="h-5 w-5 text-primary" aria-hidden="true" />
                <span>Shop information summary</span>
              </CardTitle>
              <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                <Link href={`/shopkeeper/shops/${shop.shopId}/info`}>
                  Edit info
                </Link>
              </Button>
            </div>
            <CardDescription className="text-xs">
              Edit permitted business details, categories, location, and public
              contact information.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <dl className="grid gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Shop type
                </dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {formatShopTypeLabel(shop.shopType)}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Categories
                </dt>
                <dd className="mt-0.5 text-foreground">
                  {shop.categoryNames.length > 0
                    ? shop.categoryNames.join(", ")
                    : "Not assigned yet"}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Campus location</span>
                </dt>
                <dd className="mt-0.5 text-foreground">
                  {shop.locationLabel || "Location not added yet"}
                </dd>
              </div>
              <div>
                <dt className="flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Contact phone</span>
                </dt>
                <dd className="mt-0.5 text-foreground">
                  {shop.contactPhone || "Not provided"}
                </dd>
              </div>
              <div>
                <dt className="flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Contact email</span>
                </dt>
                <dd className="mt-0.5 break-all text-foreground">
                  {shop.contactEmail || "Not provided"}
                </dd>
              </div>
            </dl>
            {shop.description && (
              <>
                <Separator />
                <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                  {shop.description}
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Catalogue summary & management shortcut */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 font-heading text-lg">
                <UtensilsCrossed
                  className="h-5 w-5 text-primary"
                  aria-hidden="true"
                />
                <span>{formatCatalogModeLabel(shop.catalogMode)} summary</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Manage categories, items, INR prices, photographs, and archive
                status from the catalogue workspace.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">
                {shop.metrics.totalItems}{" "}
                {shop.metrics.totalItems === 1 ? "item" : "items"}
              </Badge>
              <Button asChild size="sm" variant="outline">
                <Link href={`/shopkeeper/shops/${shop.shopId}/pricing`}>
                  <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Manage prices</span>
                </Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href={`/shopkeeper/shops/${shop.shopId}/availability`}>
                  <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Item availability</span>
                </Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href={`/shopkeeper/shops/${shop.shopId}/menu`}>
                  <span>Manage catalogue</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {shop.catalogCategories.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {shop.catalogCategories.map((cat) => (
                <Badge key={cat.id} variant="outline" className="text-xs">
                  {cat.name} ({cat.itemCount})
                </Badge>
              ))}
            </div>
          )}

          {shop.catalogPreview.length === 0 ? (
            <EmptyState
              icon={
                <UtensilsCrossed className="h-5 w-5" aria-hidden="true" />
              }
              title="No catalogue items yet"
              description="Add categories, items, INR prices, and photos from your catalogue workspace."
              action={
                <Button asChild size="sm">
                  <Link href={`/shopkeeper/shops/${shop.shopId}/menu`}>
                    Open catalogue manager
                  </Link>
                </Button>
              }
            />
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {shop.catalogPreview.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {item.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {item.categoryName}
                      {item.unit ? ` · ${item.unit}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="font-mono text-xs font-semibold text-foreground">
                      {formatPrice(item.price, item.currency)}
                    </span>
                    <ItemAvailabilityBadge state={item.availabilityStatus} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Photos preview & Announcements */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 font-heading text-lg">
                <ImageIcon className="h-5 w-5 text-primary" aria-hidden="true" />
                <span>Photos &amp; gallery ({shop.metrics.photoCount})</span>
              </CardTitle>
              <Button asChild size="sm" variant="outline">
                <Link href={`/shopkeeper/shops/${shop.shopId}/media`}>
                  <span>Open gallery</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {shop.media.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border bg-secondary/25 px-4 py-6 text-center text-sm text-muted-foreground">
                No photographs uploaded yet. Add a cover photo to present your
                shop clearly.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {shop.media.slice(0, 4).map((m) => (
                  <div
                    key={m.id}
                    className="relative aspect-[16/10] overflow-hidden rounded-lg border border-border"
                  >
                    <AuthorizedImage
                      src={m.signedUrl}
                      alt={m.altText}
                      fallbackLabel="Photo"
                    />
                    {m.isCover && (
                      <Badge
                        variant="default"
                        className="absolute top-1.5 left-1.5 px-1.5 py-0 text-[10px]"
                      >
                        Cover
                      </Badge>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 font-heading text-lg">
                <Megaphone className="h-5 w-5 text-accent" aria-hidden="true" />
                <span>Announcements &amp; Offers ({shop.announcements.length})</span>
              </CardTitle>
              <Button asChild size="sm" variant="outline">
                <Link href={`/shopkeeper/shops/${shop.shopId}/announcements`}>
                  <span>Manage announcements</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </div>
            <CardDescription className="text-xs">
              Publish notices, daily specials, and limited-time promotional
              offers for students.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {shop.announcements.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border bg-secondary/25 px-4 py-6 text-center text-sm text-muted-foreground">
                No announcements recorded for this shop yet.
              </p>
            ) : (
              shop.announcements.map((ann) => (
                <div
                  key={ann.id}
                  className="rounded-lg border border-border bg-secondary/25 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-heading text-sm font-semibold text-foreground">
                      {ann.title}
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      {ann.announcementType} · {ann.publicationStatus}
                    </Badge>
                  </div>
                  <p className="mt-1 line-clamp-2 text-muted-foreground">
                    {ann.content}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
