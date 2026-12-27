import Link from "next/link";
import { ArrowRight, Clock, MapPin, Radio, Store } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import {
  CaramelLiquidBubbles,
  HeroCaramelLiquidCrest,
  PourWaveDivider,
} from "@/components/motion/pour-scroll";
import { NitrWatermark } from "@/components/shared/nitr-watermark";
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
    <section className="relative overflow-hidden bg-background">
      {/* Upper Warm Cream / Deep Coffee Typography-Led Canvas */}
      <div className="relative pt-10 pb-8 sm:pt-14 sm:pb-10 lg:pt-16 lg:pb-12">
        {/* Low-opacity NIT Rourkela crest watermark with gentle parallax */}
        <NitrWatermark variant="hero" />

        <PageContainer className="relative z-10 space-y-6">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card/85 px-3.5 py-1.5 text-xs font-medium text-foreground shadow-xs">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-brand-caramel"
              />
              <span>NIT Rourkela Campus Discovery</span>
            </span>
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

          <h1 className="max-w-5xl font-heading text-[2.75rem] font-extrabold leading-[1.01] tracking-[-0.04em] text-foreground sm:text-6xl lg:text-[5.25rem]">
            Discover campus,
            <br />
            <span>connected </span>
            <span className="whitespace-nowrap font-editorial font-medium italic tracking-[-0.015em] text-brand-amber dark:text-brand-honey">
              your way.
            </span>
          </h1>
        </PageContainer>
      </div>

      {/* Multi-Layer Rising Caramel Liquid Crest with Specular Meniscus */}
      <HeroCaramelLiquidCrest className="-mt-4 sm:-mt-7 lg:-mt-9" />

      {/* Rich Golden Caramel -> Burnt Amber -> Dark Espresso Liquid Band */}
      <div className="bg-caramel-liquid relative text-[#FFFCF5]">
        <CaramelLiquidBubbles />

        <PageContainer className="relative z-10 pt-8 pb-12 sm:pt-10 sm:pb-14 lg:pt-12 lg:pb-16">
          <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Search & Primary Actions Column */}
            <div className="space-y-6 lg:col-span-7">
              <p className="max-w-xl text-base leading-relaxed text-[#F3E9D7] sm:text-lg">
                Browse verified campus shops, eateries, menus, prices, opening
                hours, and live availability around NIT Rourkela—before you walk
                over.
              </p>

              <HeroSearchForm onCaramelCanvas />

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button
                  asChild
                  size="lg"
                  className="rounded-full bg-[#FFFCF5] px-7 text-[#2C190E] shadow-md hover:bg-[#F3E9D7] hover:text-[#2C190E]"
                >
                  <Link href={PUBLIC_ROUTES.SHOPS}>
                    <Store className="h-4 w-4" aria-hidden="true" />
                    Explore Shops
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  size="lg"
                  className="rounded-full border-[#F3E9D7]/45 bg-[#2C190E]/25 px-7 text-[#FFFCF5] hover:border-[#E6AE60] hover:bg-[#2C190E]/45 hover:text-[#FFFCF5]"
                >
                  <Link href={PUBLIC_ROUTES.LIVE}>
                    <Radio
                      className="h-4 w-4 text-[#E6AE60]"
                      aria-hidden="true"
                    />
                    Campus Live
                  </Link>
                </Button>
              </div>
            </div>

            {/* Live Database-Backed Campus Snapshot Card */}
            <div className="lg:col-span-5">
              <div className="relative rounded-2xl border border-[#E6AE60]/35 bg-card p-5 text-card-foreground shadow-[0_24px_48px_-14px_rgb(20_10_4/0.55)] sm:p-6">
                <div className="flex items-center justify-between gap-2 border-b border-border pb-4">
                  <div>
                    <p className="font-heading text-base font-bold text-foreground">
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
                    <Badge variant="outline" className="rounded-full text-[11px]">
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
                        className="block rounded-xl border border-border bg-background/85 p-3.5 transition-all duration-200 hover:-translate-y-[1px] hover:border-brand-caramel/65 hover:shadow-xs"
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
                              <MapPin
                                className="h-3.5 w-3.5 text-primary"
                                aria-hidden="true"
                              />
                              {shop.zone.name}
                            </span>
                          ) : null}
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock
                              className="h-3.5 w-3.5 text-primary"
                              aria-hidden="true"
                            />
                            {shop.effectiveStatus.todayHoursSummary}
                          </span>
                        </div>
                      </Link>
                    ))
                  ) : (
                    <div className="rounded-xl border border-dashed border-border bg-background/75 p-4 text-sm text-muted-foreground">
                      {hasError ? (
                        <p>
                          We could not reach the campus directory right now. Try
                          refreshing in a moment or visit Explore Shops.
                        </p>
                      ) : (
                        <p>
                          Verified campus shops and live availability updates
                          will appear here as soon as official listings are
                          published.
                        </p>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="rounded-xl bg-[#2C190E] p-3.5 text-[#F3E9D7] ring-1 ring-[#E6AE60]/30 dark:bg-[#20140E]">
                      <p className="text-[11px] font-medium opacity-80">
                        Published Shops
                      </p>
                      <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#E6AE60]">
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

        {/* Smooth Espresso-to-Warm-Cream Pour Transition */}
        <PourWaveDivider
          toFill="var(--background)"
          accentFill="var(--brand-honey)"
          variant="pour"
        />
      </div>
    </section>
  );
}
