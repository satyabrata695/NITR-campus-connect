import Link from "next/link";
import { ArrowRight, Clock, MapPin, Radio } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { SectionHeading } from "@/components/layout/section-heading";
import { EmptyState, ErrorState } from "@/components/layout/state-blocks";
import {
  LiveStatusIndicator,
  OpeningStatusBadge,
} from "@/components/shared/status-indicators";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PUBLIC_ROUTES } from "@/config/routes";
import { formatCampusTimestamp } from "@/features/shops/lib/effective-status";
import type { PublicShopSummary } from "@/features/shops/types/public-shop";

interface CampusLiveSectionProps {
  recentUpdates: PublicShopSummary[];
  errorMessage?: string | null;
}

export function CampusLiveSection({
  recentUpdates,
  errorMessage,
}: CampusLiveSectionProps) {
  return (
    <section className="border-y border-border bg-secondary/45 py-12 sm:py-16">
      <PageContainer className="space-y-8">
        <SectionHeading
          eyebrow="Campus Live"
          title="Know What Is Open Before You Walk Over"
          description="Recent shopkeeper-confirmed availability updates from published campus shops. Automatic Realtime streaming is planned for a later step."
          action={
            <Button asChild>
              <Link href={PUBLIC_ROUTES.LIVE}>
                Explore Campus Live
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          }
        />

        {errorMessage ? (
          <ErrorState
            title="Unable to load recent status updates"
            description={errorMessage}
          />
        ) : recentUpdates.length === 0 ? (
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
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <LiveStatusIndicator label="Confirmed Shop Updates" />
              <span className="text-xs text-muted-foreground">
                Showing active manual status overrides from published shops
              </span>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {recentUpdates.map((shop) => (
                <Link
                  key={shop.id}
                  href={PUBLIC_ROUTES.SHOP_DETAIL(shop.slug)}
                  className="block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <Card className="flex h-full flex-col justify-between transition-colors hover:border-primary/40">
                    <CardContent className="space-y-3 p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <OpeningStatusBadge
                          status={shop.effectiveStatus.status}
                          label={shop.effectiveStatus.label}
                        />
                        {shop.effectiveStatus.updatedAt ? (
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
                          shop.effectiveStatus.sourceLabel}
                      </p>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          </div>
        )}
      </PageContainer>
    </section>
  );
}
