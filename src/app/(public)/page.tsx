import { CampusLiveSection } from "@/features/home/components/campus-live-section";
import { CategoriesSection } from "@/features/home/components/categories-section";
import { EventsAnnouncementsSection } from "@/features/home/components/events-announcements-section";
import { FeaturedShopsSection } from "@/features/home/components/featured-shops-section";
import { HeroSection } from "@/features/home/components/hero-section";
import { ServicesPreviewSection } from "@/features/home/components/services-preview-section";
import { ShopkeeperCtaSection } from "@/features/home/components/shopkeeper-cta-section";
import { ValuePropositionSection } from "@/features/home/components/value-proposition-section";
import { getPublicHomepageData } from "@/features/shops/queries/public-shops";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const result = await getPublicHomepageData();

  const data = result.ok ? result.data : null;
  const errorMessage = result.ok ? null : result.message;

  const snapshotShops = data
    ? data.recentUpdates.length > 0
      ? data.recentUpdates
      : data.featuredShops
    : [];

  const transitionTimestamps: Array<string | null | undefined> = data
    ? [
        ...data.recentUpdates.flatMap((s) => [
          s.effectiveStatus.expiresAt,
          s.effectiveStatus.nextTransitionIso,
        ]),
        ...data.featuredShops.flatMap((s) => [
          s.effectiveStatus.expiresAt,
          s.effectiveStatus.nextTransitionIso,
        ]),
        ...data.announcements.flatMap((a) => [a.startsAt, a.expiresAt]),
      ]
    : [];

  return (
    <main>
      <HeroSection
        totalPublishedShops={data ? data.totalPublishedShops : null}
        snapshotShops={snapshotShops}
        hasError={!result.ok}
      />
      <CategoriesSection
        categories={data?.categories ?? []}
        errorMessage={errorMessage}
      />
      <CampusLiveSection
        recentUpdates={data?.recentUpdates ?? []}
        errorMessage={errorMessage}
        evaluatedAtIso={data?.evaluatedAtIso}
        transitionTimestamps={transitionTimestamps}
      />
      <FeaturedShopsSection
        featuredShops={data?.featuredShops ?? []}
        totalPublishedShops={data?.totalPublishedShops ?? 0}
        errorMessage={errorMessage}
      />
      <ServicesPreviewSection />
      <EventsAnnouncementsSection
        announcements={data?.announcements ?? []}
        errorMessage={errorMessage}
      />
      <ValuePropositionSection />
      <ShopkeeperCtaSection />
    </main>
  );
}
