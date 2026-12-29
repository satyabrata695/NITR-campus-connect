import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Megaphone } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { SectionHeading } from "@/components/layout/section-heading";
import { ErrorState } from "@/components/layout/state-blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PUBLIC_ROUTES } from "@/config/routes";
import { PublicAnnouncementsClient } from "@/features/announcements/components/public-announcements-client";
import { getPublicAnnouncementsPageData } from "@/features/announcements/lib/announcements-server";
import { PublicRealtimeSync } from "@/features/realtime/components/public-realtime-sync";
import { publicCampusTopic } from "@/features/realtime/lib/realtime-types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Shop Announcements & Offers | NITR Campus Connect",
  description:
    "Discover active offers, daily specials, restock notices, and shop updates published by verified campus shops around NIT Rourkela.",
};

export default async function PublicAnnouncementsPage() {
  const result = await getPublicAnnouncementsPageData();
  const transitionTimestamps = result.ok
    ? result.data.announcements.flatMap((a) => [
        a.startsAt,
        a.expiresAt,
        a.shopEffectiveStatus.expiresAt,
        a.shopEffectiveStatus.nextTransitionIso,
      ])
    : [];

  return (
    <div className="py-10 sm:py-14">
      <PageContainer className="space-y-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="w-fit">
                <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Campus Shop Bulletin</span>
              </Badge>
              <PublicRealtimeSync
                topic={publicCampusTopic()}
                evaluatedAtIso={result.ok ? result.data.evaluatedAtIso : undefined}
                transitionTimestamps={transitionTimestamps}
              />
            </div>
            <SectionHeading
              editorial
              title="Shop Announcements & Offers"
              description="Active promotional offers, daily specials, and shop notices published directly by verified campus shops — no login required."
            />
          </div>

          <Button asChild variant="outline" size="sm" className="w-fit">
            <Link href={PUBLIC_ROUTES.SHOPS}>
              <span>Browse all shops</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>

        <p className="rounded-xl border border-border bg-secondary/35 px-4 py-2.5 text-xs text-muted-foreground">
          Each notice or offer is published by its respective campus shop. NITR
          Campus Connect is an independent discovery platform and does not issue
          official NIT Rourkela institute notices here.
        </p>

        {!result.ok ? (
          <ErrorState
            title="Unable to load announcements"
            description={result.message}
          />
        ) : (
          <PublicAnnouncementsClient data={result.data} />
        )}
      </PageContainer>
    </div>
  );
}
