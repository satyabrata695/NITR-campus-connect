import type { Metadata } from "next";
import Link from "next/link";
import { Store } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { SectionHeading } from "@/components/layout/section-heading";
import { ErrorState } from "@/components/layout/state-blocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PUBLIC_ROUTES } from "@/config/routes";
import { PublicRealtimeSync } from "@/features/realtime/components/public-realtime-sync";
import { publicCampusTopic } from "@/features/realtime/lib/realtime-types";
import { PublicDirectoryClient } from "@/features/shops/components/public-directory-client";
import {
  parsePublicDirectoryParams,
  type RawPublicSearchParams,
} from "@/features/shops/lib/public-filters";
import { getPublicDirectoryData } from "@/features/shops/queries/public-shops";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Explore Campus Shops",
  description:
    "Browse verified restaurants, cafés, stationery stores, printing desks, and daily-needs shops around NIT Rourkela.",
};

export default async function ShopsDirectoryPage({
  searchParams,
}: {
  searchParams: Promise<RawPublicSearchParams>;
}) {
  const rawParams = await searchParams;
  const parsedFilters = parsePublicDirectoryParams(rawParams);
  const result = await getPublicDirectoryData(parsedFilters);
  const transitionTimestamps = result.ok
    ? result.data.shops.flatMap((s) => [
        s.effectiveStatus.expiresAt,
        s.effectiveStatus.nextTransitionIso,
      ])
    : [];

  return (
    <main>
      {/* Directory Header */}
      <section className="border-b border-border bg-pour-surface-soft/80 py-9 sm:py-12">
        <PageContainer className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="tabular-nums">
              <Store className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {result.ok
                ? `${result.data.totalPublishedShops} Published ${result.data.totalPublishedShops === 1 ? "Shop" : "Shops"}`
                : "Directory Unavailable"}
            </Badge>
            <Badge variant="outline">Open Public Directory · IST</Badge>
            <PublicRealtimeSync
              topic={publicCampusTopic()}
              evaluatedAtIso={result.ok ? result.data.evaluatedAtIso : undefined}
              transitionTimestamps={transitionTimestamps}
            />
          </div>

          <SectionHeading
            as="h1"
            editorial
            eyebrow="Shop & Restaurant Directory"
            title="Explore Campus Shops"
            description="Find verified restaurants, cafés, stationery stores, and essential campus services around NIT Rourkela."
          />
        </PageContainer>
      </section>

      {/* Live Directory or Honest Error State */}
      <section className="py-8 sm:py-10">
        <PageContainer>
          {result.ok ? (
            <PublicDirectoryClient data={result.data} />
          ) : (
            <ErrorState
              title="Unable to load campus shops"
              description={result.message}
              action={
                <Button asChild variant="outline">
                  <Link href={PUBLIC_ROUTES.HOME}>Back to Homepage</Link>
                </Button>
              }
            />
          )}
        </PageContainer>
      </section>
    </main>
  );
}
