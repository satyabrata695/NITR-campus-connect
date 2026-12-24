import Link from "next/link";
import { ArrowLeft, Clock, Info, MapPin, Store } from "lucide-react";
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
import type { ShopDetail } from "../types/shop";

export function ShopDetailHeader({ shop }: { shop: ShopDetail }) {
  return (
    <section className="border-b border-border bg-card/70 py-6 sm:py-8">
      <PageContainer className="space-y-6">
        {/* Top Navigation Row: Breadcrumb + Back Link */}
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

          <Button asChild variant="outline" size="sm">
            <Link href={PUBLIC_ROUTES.SHOPS}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to Explore Shops
            </Link>
          </Button>
        </div>

        {/* Storefront Hero Grid */}
        <div className="grid items-start gap-6 lg:grid-cols-12 lg:gap-8">
          {/* Cover Image / Architectural Fallback */}
          <div className="lg:col-span-5">
            <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-border bg-secondary/75 shadow-xs">
              {shop.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={shop.imageUrl}
                  alt={shop.imageAlt ?? shop.name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="flex h-full w-full flex-col items-center justify-center gap-2.5 p-6 text-center"
                  style={{
                    backgroundImage:
                      "radial-gradient(circle at 1px 1px, var(--border) 1px, transparent 0)",
                    backgroundSize: "20px 20px",
                  }}
                >
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-card text-primary shadow-xs">
                    <Store className="h-7 w-7" />
                  </span>
                  <div className="space-y-0.5">
                    <p className="font-heading text-sm font-semibold text-foreground">
                      {shop.categoryLabel}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Sample storefront cover · Verified photos coming later
                    </p>
                  </div>
                </div>
              )}

              <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                {shop.isFeatured ? <ItemAvailabilityBadge state="featured" /> : null}
                {shop.isNew ? <ItemAvailabilityBadge state="new" /> : null}
              </div>
              <div className="absolute top-3 right-3">
                <OpeningStatusBadge status={shop.availability} />
              </div>
            </div>
          </div>

          {/* Shop Identity & Quick Facts */}
          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`${PUBLIC_ROUTES.SHOPS}?category=${shop.categorySlug}`}
                className="rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <Badge
                  variant="secondary"
                  className="transition-colors hover:border-primary/40"
                >
                  {shop.categoryLabel}
                </Badge>
              </Link>
              <Badge variant="outline">{shop.shopTypeLabel}</Badge>
              <Badge variant="outline" className="font-mono">
                {shop.priceRangeLabel}
              </Badge>
            </div>

            <div className="space-y-2">
              <h1 className="font-heading text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl lg:text-4xl">
                {shop.name}
              </h1>
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                {shop.shortDescription}
              </p>
            </div>

            <div className="grid gap-3 rounded-xl border border-border bg-background/80 p-4 sm:grid-cols-3">
              <div className="space-y-1">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Location
                </p>
                <p className="text-sm font-medium text-foreground">
                  {shop.location.landmark}
                </p>
                <p className="text-xs text-muted-foreground">
                  {shop.location.zoneLabel}
                </p>
              </div>

              <div className="space-y-1">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Typical Hours
                </p>
                <p className="text-sm font-medium text-foreground tabular-nums">
                  {shop.hoursLabel}
                </p>
                <p className="text-xs text-muted-foreground">
                  See full weekly schedule below
                </p>
              </div>

              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Starting Price
                </p>
                {shop.startingPrice !== undefined ? (
                  <PriceDisplay amount={shop.startingPrice} size="lg" />
                ) : (
                  <p className="text-sm font-medium text-foreground">
                    {shop.priceRangeLabel}
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  Illustrative INR pricing
                </p>
              </div>
            </div>

            {/* Sample data disclosure */}
            <div
              role="note"
              className="flex items-start gap-2 rounded-lg border border-info-border bg-info-subtle px-3.5 py-2.5 text-xs leading-relaxed text-info"
            >
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>
                <strong>Sample Shop Profile:</strong> Opening status, menu
                prices, and hours shown here are illustrative demonstration data
                and do not represent live NIT Rourkela campus availability.
              </p>
            </div>
          </div>
        </div>
      </PageContainer>
    </section>
  );
}
