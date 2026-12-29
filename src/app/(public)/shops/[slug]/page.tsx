import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageContainer } from "@/components/layout/page-container";
import { ErrorState } from "@/components/layout/state-blocks";
import { Button } from "@/components/ui/button";
import { PUBLIC_ROUTES } from "@/config/routes";
import { PublicRealtimeSync } from "@/features/realtime/components/public-realtime-sync";
import { publicShopTopic } from "@/features/realtime/lib/realtime-types";
import { PublicShopAdditionalSections } from "@/features/shops/components/public-shop-additional-sections";
import { PublicShopCatalogSection } from "@/features/shops/components/public-shop-catalog-section";
import { PublicShopDetailHeader } from "@/features/shops/components/public-shop-detail-header";
import { PublicShopGallery } from "@/features/shops/components/public-shop-gallery";
import { PublicShopInfoSidebar } from "@/features/shops/components/public-shop-info-sidebar";
import { getPublicShopBySlug } from "@/features/shops/queries/public-shops";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const result = await getPublicShopBySlug(slug);

  if (!result.ok) {
    return { title: "Shop Unavailable" };
  }
  if (!result.data) {
    return { title: "Shop Not Found" };
  }

  return {
    title: result.data.name,
    description:
      result.data.shortDescription ??
      `Explore ${result.data.name} on NITR Campus Connect.`,
  };
}

export default async function ShopDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const result = await getPublicShopBySlug(slug);

  // Distinguish database/config failures from genuinely missing/unpublished shops.
  if (!result.ok) {
    return (
      <main>
        <PageContainer size="sm" spacing="lg">
          <ErrorState
            title="Unable to load shop details"
            description={result.message}
            action={
              <Button asChild variant="outline">
                <Link href={PUBLIC_ROUTES.SHOPS}>Back to Explore Shops</Link>
              </Button>
            }
          />
        </PageContainer>
      </main>
    );
  }

  if (!result.data) {
    notFound();
  }

  const shop = result.data;
  const evaluatedAtIso = new Date().toISOString();
  const transitionTimestamps: Array<string | null | undefined> = [
    shop.effectiveStatus.expiresAt,
    shop.effectiveStatus.nextTransitionIso,
    ...shop.announcements.flatMap((a) => [a.startsAt, a.expiresAt]),
  ];

  return (
    <main>
      <PublicShopDetailHeader
        shop={shop}
        realtimeSlot={
          <PublicRealtimeSync
            topic={publicShopTopic(shop.id)}
            evaluatedAtIso={evaluatedAtIso}
            transitionTimestamps={transitionTimestamps}
          />
        }
      />

      <section className="py-8 sm:py-10">
        <PageContainer>
          <div className="grid items-start gap-8 lg:grid-cols-12">
            <div className="min-w-0 space-y-10 lg:col-span-8">
              <PublicShopCatalogSection
                catalogMode={shop.catalogMode}
                categories={shop.catalogCategories}
                items={shop.catalogItems}
                shopEffectiveStatus={shop.effectiveStatus}
              />
              <PublicShopGallery
                galleryMedia={shop.galleryMedia}
                menuMedia={shop.menuMedia}
              />
              <PublicShopAdditionalSections shop={shop} />
            </div>

            <div className="min-w-0 lg:col-span-4">
              <PublicShopInfoSidebar shop={shop} />
            </div>
          </div>
        </PageContainer>
      </section>
    </main>
  );
}
