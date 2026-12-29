import type * as React from "react";
import Link from "next/link";
import { ArrowLeft, Clock, MapPin } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { PriceDisplay } from "@/components/shared/display-blocks";
import {
  ItemAvailabilityBadge,
  OpeningStatusBadge,
} from "@/components/shared/status-indicators";
import { Badge } from "@/components/ui/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { PUBLIC_ROUTES } from "@/config/routes";
import { AuthorizedImage } from "@/features/media/components/authorized-image";
import { formatCampusTimestamp } from "../lib/effective-status";
import type { PublicShopDetail } from "../types/public-shop";

export function PublicShopDetailHeader({
  shop,
  realtimeSlot,
}: {
  shop: PublicShopDetail;
  realtimeSlot?: React.ReactNode;
}) {
  const { effectiveStatus } = shop;

  return (
    <section className="border-b border-border bg-card/70 py-6 sm:py-8">
      <PageContainer className="space-y-6">
        {/* Top Navigation Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <Link
                  href={PUBLIC_ROUTES.HOME}
                  className="transition-colors hover:text-foreground"
                >
                  Home
                </Link>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <Link
                  href={PUBLIC_ROUTES.SHOPS}
                  className="transition-colors hover:text-foreground"
                >
                  Explore Shops
                </Link>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>{shop.name}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>

          <div className="flex flex-wrap items-center gap-2">
            {realtimeSlot}
            <Button asChild variant="outline" size="sm">
              <Link href={PUBLIC_ROUTES.SHOPS}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to Explore Shops
              </Link>
            </Button>
          </div>
        </div>

        {/* Storefront Hero Grid */}
        <div className="grid items-start gap-6 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-5">
            <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-border bg-secondary/75 shadow-xs">
              <AuthorizedImage
                src={shop.coverImage?.url ?? null}
                alt={shop.coverImage?.altText ?? shop.name}
                loading="eager"
                fallbackLabel={shop.primaryCategory?.name ?? shop.shopTypeLabel}
                fallbackSublabel="No storefront photo uploaded yet"
              />

              <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                {shop.isFeatured ? <ItemAvailabilityBadge state="featured" /> : null}
              </div>
              <div className="absolute top-3 right-3">
                <OpeningStatusBadge
                  status={effectiveStatus.status}
                  label={effectiveStatus.label}
                />
              </div>
            </div>
          </div>

          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              {shop.categories.map((cat) => (
                <Link
                  key={cat.id}
                  href={`${PUBLIC_ROUTES.SHOPS}?category=${encodeURIComponent(cat.slug)}`}
                  className="rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <Badge
                    variant={cat.isPrimary ? "secondary" : "outline"}
                    className="transition-colors hover:border-primary/40"
                  >
                    {cat.name}
                  </Badge>
                </Link>
              ))}
              <Badge variant="outline">{shop.shopTypeLabel}</Badge>
              {shop.priceRangeLabel ? (
                <Badge variant="outline" className="font-mono">
                  {shop.priceRangeLabel}
                </Badge>
              ) : null}
            </div>

            <div className="space-y-2">
              <h1 className="font-heading text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl lg:text-4xl">
                {shop.name}
              </h1>
              {shop.shortDescription ? (
                <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                  {shop.shortDescription}
                </p>
              ) : null}
            </div>

            <div className="grid gap-3 rounded-xl border border-border bg-background/80 p-4 sm:grid-cols-3">
              <div className="space-y-1">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Location
                </p>
                <p className="text-sm font-medium text-foreground">
                  {shop.zone?.name ?? "Location not specified"}
                </p>
                {shop.locationDescription ? (
                  <p className="text-xs text-muted-foreground">
                    {shop.locationDescription}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Today&apos;s Hours (IST)
                </p>
                <p className="text-sm font-medium text-foreground tabular-nums">
                  {effectiveStatus.todayHoursSummary}
                </p>
                <p className="text-xs text-muted-foreground">
                  {effectiveStatus.nextTransitionLabel ??
                    effectiveStatus.sourceLabel}
                </p>
              </div>

              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Starting Price
                </p>
                {shop.startingPrice !== null ? (
                  <PriceDisplay
                    amount={shop.startingPrice}
                    currency={shop.startingPriceCurrency}
                    size="lg"
                  />
                ) : (
                  <p className="text-sm font-medium text-muted-foreground">
                    {shop.priceRangeLabel ?? "Price on enquiry"}
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  From published catalog items
                </p>
              </div>
            </div>

            {/* Active Manual Override Callout (clearly distinguishes live confirmation from schedule) */}
            {effectiveStatus.isConfirmed ? (
              <div
                role="status"
                className="rounded-lg border border-border bg-secondary/60 px-4 py-3 text-xs leading-relaxed text-foreground sm:text-sm"
              >
                <p className="font-medium">
                  {effectiveStatus.statusSummaryLine ??
                    `Shopkeeper-confirmed status: ${effectiveStatus.label}`}
                  {effectiveStatus.updatedAt
                    ? ` · Updated ${formatCampusTimestamp(effectiveStatus.updatedAt)} IST`
                    : ""}
                  {effectiveStatus.expiresAt
                    ? ` · Active until ${formatCampusTimestamp(effectiveStatus.expiresAt)} IST`
                    : ""}
                </p>
                {effectiveStatus.message &&
                !(effectiveStatus.statusSummaryLine ?? "").includes(
                  effectiveStatus.message
                ) ? (
                  <p className="mt-1 text-muted-foreground">
                    {effectiveStatus.message}
                  </p>
                ) : null}
              </div>
            ) : (
              <div
                role="note"
                className="rounded-lg border border-border bg-muted/60 px-4 py-2.5 text-xs text-muted-foreground"
              >
                <span className="font-medium text-foreground">
                  {effectiveStatus.statusSummaryLine ??
                    effectiveStatus.sourceLabel}
                </span>
                {effectiveStatus.message
                  ? ` · ${effectiveStatus.message}`
                  : effectiveStatus.nextTransitionLabel
                    ? ` · ${effectiveStatus.nextTransitionLabel}`
                    : ""}
              </div>
            )}
          </div>
        </div>
      </PageContainer>
    </section>
  );
}
