import Link from "next/link";
import { Compass, Info, Mail, MapPin, Phone } from "lucide-react";
import { LocationBlock } from "@/components/shared/display-blocks";
import { OpeningStatusBadge } from "@/components/shared/status-indicators";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { PUBLIC_ROUTES } from "@/config/routes";
import { formatCampusTimestamp } from "../lib/effective-status";
import type { PublicShopDetail } from "../types/public-shop";
import { PublicShopOperatingHours } from "./public-shop-operating-hours";

export function PublicShopInfoSidebar({ shop }: { shop: PublicShopDetail }) {
  const hasContact =
    Boolean(shop.contactPhone) ||
    Boolean(shop.contactEmail) ||
    Boolean(shop.contactNote);

  return (
    <aside className="space-y-6">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Info className="h-4 w-4 text-primary" aria-hidden="true" />
            Shop Information
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {shop.description ? (
            <p className="leading-relaxed text-muted-foreground">
              {shop.description}
            </p>
          ) : shop.shortDescription ? (
            <p className="leading-relaxed text-muted-foreground">
              {shop.shortDescription}
            </p>
          ) : null}

          <Separator />

          <dl className="space-y-2.5 text-xs">
            {shop.primaryCategory ? (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">Category</dt>
                <dd className="font-medium text-foreground">
                  <Link
                    href={`${PUBLIC_ROUTES.SHOPS}?category=${encodeURIComponent(shop.primaryCategory.slug)}`}
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    {shop.primaryCategory.name}
                  </Link>
                </dd>
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Shop Type</dt>
              <dd className="font-medium text-foreground">
                {shop.shopTypeLabel}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Status</dt>
              <dd>
                <OpeningStatusBadge
                  status={shop.effectiveStatus.status}
                  label={shop.effectiveStatus.label}
                />
              </dd>
            </div>
            {shop.priceRangeLabel ? (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">Price Range</dt>
                <dd className="font-mono font-medium text-foreground">
                  {shop.priceRangeLabel}
                </dd>
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Listing Updated</dt>
              <dd className="text-muted-foreground tabular-nums">
                {formatCampusTimestamp(shop.updatedAt)} IST
              </dd>
            </div>
          </dl>

          {hasContact ? (
            <>
              <Separator />
              <div className="space-y-2 text-xs">
                {shop.contactPhone ? (
                  <p className="flex items-center gap-2 text-foreground">
                    <Phone
                      className="h-3.5 w-3.5 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <a
                      href={`tel:${shop.contactPhone}`}
                      className="hover:underline tabular-nums"
                    >
                      {shop.contactPhone}
                    </a>
                  </p>
                ) : null}
                {shop.contactEmail ? (
                  <p className="flex items-center gap-2 text-foreground">
                    <Mail
                      className="h-3.5 w-3.5 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <a
                      href={`mailto:${shop.contactEmail}`}
                      className="truncate hover:underline"
                    >
                      {shop.contactEmail}
                    </a>
                  </p>
                ) : null}
                {shop.contactNote ? (
                  <p className="rounded-lg bg-muted/60 p-2.5 text-muted-foreground">
                    {shop.contactNote}
                  </p>
                ) : null}
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>

      <PublicShopOperatingHours
        businessHours={shop.businessHours}
        upcomingExceptions={shop.upcomingExceptions}
        effectiveStatus={shop.effectiveStatus}
        scheduleUpdatedAt={shop.scheduleUpdatedAt}
      />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
            Campus Location
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <LocationBlock
            landmark={
              shop.nearbyLandmark ??
              shop.zone?.name ??
              "Campus location pending"
            }
            note={
              [shop.zone?.name && shop.nearbyLandmark ? shop.zone.name : null, shop.locationDescription]
                .filter(Boolean)
                .join(" · ") || undefined
            }
          />

          <div
            className="relative flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-secondary/50 px-4 py-7 text-center"
            style={{
              backgroundImage:
                "radial-gradient(circle at 1px 1px, var(--border) 1px, transparent 0)",
              backgroundSize: "18px 18px",
            }}
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-primary shadow-xs">
              <Compass className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-foreground">
                Interactive Campus Map Coming Later
              </p>
              <p className="max-w-xs text-[11px] text-muted-foreground">
                Leaflet + OpenStreetMap pins are scheduled for a later step.
              </p>
            </div>
            <Button asChild variant="outline" size="sm" className="mt-1">
              <Link href={PUBLIC_ROUTES.MAP}>Explore Campus Map</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </aside>
  );
}
