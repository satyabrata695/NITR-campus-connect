import Link from "next/link";
import { ArrowRight, Clock, MapPin, Radio } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { SectionHeading } from "@/components/layout/section-heading";
import { EmptyState, ErrorState } from "@/components/layout/state-blocks";
import { PourReveal, PourWaveDivider } from "@/components/motion/pour-scroll";
import {
  LiveStatusIndicator,
  OpeningStatusBadge,
} from "@/components/shared/status-indicators";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PUBLIC_ROUTES } from "@/config/routes";
import { PublicRealtimeSync } from "@/features/realtime/components/public-realtime-sync";
import { publicCampusTopic } from "@/features/realtime/lib/realtime-types";
import { formatCampusTimestamp } from "@/features/shops/lib/effective-status";
import type { PublicShopSummary } from "@/features/shops/types/public-shop";

interface CampusLiveSectionProps {
  recentUpdates: PublicShopSummary[];
  errorMessage?: string | null;
  evaluatedAtIso?: string;
  transitionTimestamps?: ReadonlyArray<string | null | undefined>;
}

export function CampusLiveSection({
  recentUpdates,
  errorMessage,
  evaluatedAtIso,
  transitionTimestamps,
}: CampusLiveSectionProps) {
  return (
    <section className="relative bg-background">
      {/* Flowing Warm Cream -> Soft Cream-Caramel Pour Transition */}
      <PourWaveDivider
        fromClassName="bg-background"
        toFill="var(--pour-surface-soft)"
        accentFill="var(--brand-caramel)"
        variant="swell"
      />

      <div className="bg-pour-surface-soft py-12 sm:py-16">
        <PageContainer className="space-y-8">
          <PourReveal>
            <SectionHeading
              editorial
              eyebrow="Campus Live"
              title="Know What Is Open"
              italicAccent="before you walk over"
              description="Shopkeeper-confirmed availability updates stream automatically as verified campus shops update their status, schedules, or offers."
              action={
                <div className="flex flex-wrap items-center gap-2.5">
                  <PublicRealtimeSync
                    topic={publicCampusTopic()}
                    evaluatedAtIso={evaluatedAtIso}
                    transitionTimestamps={transitionTimestamps}
                  />
                  <Button asChild>
                    <Link href={PUBLIC_ROUTES.LIVE}>
                      Explore Campus Live
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
              }
            />
          </PourReveal>

          {errorMessage ? (
            <ErrorState
              title="Unable to load recent status updates"
              description={errorMessage}
            />
          ) : recentUpdates.length === 0 ? (
            <PourReveal delayMs={60}>
              <EmptyState
                icon={<Radio className="h-5 w-5" aria-hidden="true" />}
                title="No active shop status updates right now"
                description="When verified shopkeepers confirm open, busy, or temporary closure updates, they will appear here automatically."
                action={
                  <Button asChild variant="outline" size="sm">
                    <Link href={PUBLIC_ROUTES.SHOPS}>Browse Shops &amp; Hours</Link>
                  </Button>
                }
              />
            </PourReveal>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <LiveStatusIndicator label="Confirmed Shop Updates" />
                <span className="text-xs text-muted-foreground">
                  Showing active manual status overrides from published shops
                </span>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                {recentUpdates.map((shop, idx) => (
                  <PourReveal key={shop.id} delayMs={idx * 70}>
                    <Link
                      href={PUBLIC_ROUTES.SHOP_DETAIL(shop.slug)}
                      className="block h-full rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      <Card className="flex h-full flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/65 hover:shadow-md">
                        <CardContent className="space-y-3 p-5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <OpeningStatusBadge
                              status={shop.effectiveStatus.status}
                              label={shop.effectiveStatus.label}
                            />
                            {shop.effectiveStatus.freshnessLabel ? (
                              <Badge variant="outline" className="text-[11px] tabular-nums">
                                <Clock className="h-3 w-3" aria-hidden="true" />
                                {shop.effectiveStatus.freshnessLabel}
                              </Badge>
                            ) : shop.effectiveStatus.updatedAt ? (
                              <Badge variant="outline" className="text-[11px] tabular-nums">
                                <Clock className="h-3 w-3" aria-hidden="true" />
                                {formatCampusTimestamp(shop.effectiveStatus.updatedAt)}
                              </Badge>
                            ) : null}
                          </div>

                          <div>
                            <h3 className="font-heading text-base font-semibold text-foreground">
                              {shop.name}
                            </h3>
                            {shop.zone ? (
                              <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                                <MapPin
                                  className="h-3.5 w-3.5 text-primary/80"
                                  aria-hidden="true"
                                />
                                {shop.zone.name}
                              </p>
                            ) : null}
                          </div>

                          <p className="text-sm leading-relaxed text-muted-foreground">
                            {shop.effectiveStatus.message ??
                              shop.effectiveStatus.statusSummaryLine ??
                              shop.effectiveStatus.sourceLabel}
                          </p>
                          {shop.effectiveStatus.expiresAt ? (
                            <p className="text-[11px] text-muted-foreground tabular-nums">
                              Active until{" "}
                              {formatCampusTimestamp(shop.effectiveStatus.expiresAt)}{" "}
                              IST
                            </p>
                          ) : null}
                        </CardContent>
                      </Card>
                    </Link>
                  </PourReveal>
                ))}
              </div>
            </div>
          )}
        </PageContainer>
      </div>

      {/* Flowing Soft Cream back to Warm Cream Pour Transition */}
      <PourWaveDivider
        fromClassName="bg-pour-surface-soft"
        toFill="var(--background)"
        accentFill="var(--brand-honey)"
        variant="pour"
        flip
      />
    </section>
  );
}
