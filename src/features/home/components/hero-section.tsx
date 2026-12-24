import Link from "next/link";
import { ArrowRight, Clock, Compass, MapPin, Store } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import {
  LiveStatusIndicator,
  OpeningStatusBadge,
} from "@/components/shared/status-indicators";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PUBLIC_ROUTES } from "@/config/routes";
import type { PublicShopSummary } from "@/features/shops/types/public-shop";
import { HeroSearchForm } from "./hero-search-form";

interface HeroSectionProps {
  totalPublishedShops: number | null;
  snapshotShops: PublicShopSummary[];
  hasError: boolean;
}

export function HeroSection({
  totalPublishedShops,
  snapshotShops,
  hasError,
}: HeroSectionProps) {
  const snapshotPreview = snapshotShops.slice(0, 2);

  return (
    <section className="relative overflow-hidden border-b border-border bg-background">
      {/* Subtle architectural campus grid backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-45"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, var(--border) 1px, transparent 0)",
          backgroundSize: "24px 24px",
        }}
      />

      <PageContainer className="relative py-12 sm:py-16 lg:py-20">
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Primary Editorial Column */}
          <div className="space-y-6 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">
                <Compass className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                NIT Rourkela Campus Discovery
              </Badge>
              {totalPublishedShops !== null ? (
                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                  {totalPublishedShops === 0
                    ? "Directory open · Listings onboarding"
                    : `${totalPublishedShops} published shop${totalPublishedShops === 1 ? "" : "s"} · No login required`}
                </span>
              ) : (
                <span className="text-xs font-medium text-muted-foreground">
                  Open browsing · No login required
                </span>
              )}
            </div>

            <div className="space-y-3">
              <h1 className="font-heading text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl lg:text-5xl lg:leading-[1.12]">
                Everything on Campus, Connected.
              </h1>
              <p className="max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                Discover shops, food, services and everything happening around
                NIT Rourkela.
              </p>
            </div>

            <HeroSearchForm />

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button asChild size="lg">
                <Link href={PUBLIC_ROUTES.SHOPS}>
                  <Store className="h-4 w-4" aria-hidden="true" />
                  Explore Shops
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link href={PUBLIC_ROUTES.MAP}>
                  <MapPin className="h-4 w-4 text-accent" aria-hidden="true" />
                  Explore Campus
                </Link>
              </Button>
            </div>
          </div>

          {/* Real Database-Backed Campus Snapshot */}
          <div className="lg:col-span-5">
            <div className="relative rounded-2xl border border-border bg-card p-5 shadow-md sm:p-6">
              <div className="flex items-center justify-between gap-2 border-b border-border pb-4">
                <div>
                  <p className="font-heading text-sm font-bold text-foreground">
                    Campus Snapshot
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {hasError
                      ? "Database temporarily unavailable"
                      : snapshotPreview.length > 0
                        ? "Published listings from Supabase"
                        : "Waiting for verified listings"}
                  </p>
                </div>
                {snapshotPreview.some((s) => s.effectiveStatus.isConfirmed) ? (
                  <LiveStatusIndicator label="Shop Updates" />
                ) : (
                  <Badge variant="outline" className="text-[11px]">
                    {hasError ? "Offline" : "Directory Ready"}
                  </Badge>
                )}
              </div>

              <div className="mt-4 space-y-3">
                {snapshotPreview.length > 0 ? (
                  snapshotPreview.map((shop) => (
                    <Link
                      key={shop.id}
                      href={PUBLIC_ROUTES.SHOP_DETAIL(shop.slug)}
                      className="block rounded-xl border border-border bg-background/80 p-3.5 transition-colors hover:border-primary/40"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-heading text-sm font-semibold text-foreground">
                          {shop.name}
                        </span>
                        <OpeningStatusBadge
                          status={shop.effectiveStatus.status}
                          label={shop.effectiveStatus.label}
                        />
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        {shop.zone ? (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                            {shop.zone.name}
                          </span>
                        ) : null}
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                          {shop.effectiveStatus.todayHoursSummary}
                        </span>
                      </div>
                    </Link>
                  ))
                ) : (
                  <div className="rounded-xl border border-dashed border-border bg-background/70 p-4 text-sm text-muted-foreground">
                    {hasError ? (
                      <p>
                        We could not reach the campus directory right now. Try
                        refreshing in a moment or visit Explore Shops.
                      </p>
                    ) : (
                      <p>
                        Verified campus shops and live availability updates will
                        appear here as soon as official listings are published.
                      </p>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="rounded-xl bg-primary p-3.5 text-primary-foreground">
                    <p className="text-[11px] font-medium opacity-80">
                      Published Shops
                    </p>
                    <p className="mt-1 font-heading text-lg font-bold tabular-nums">
                      {totalPublishedShops ?? "—"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-status-featured-border bg-status-featured-bg p-3.5 text-status-featured">
                    <p className="text-[11px] font-medium opacity-90">
                      Built for Mobile
                    </p>
                    <p className="mt-1 font-heading text-sm font-bold">
                      Quick Campus Lookup
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </PageContainer>
    </section>
  );
}
