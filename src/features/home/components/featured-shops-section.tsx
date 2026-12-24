import Link from "next/link";
import { ArrowRight, Store } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { SectionHeading } from "@/components/layout/section-heading";
import { EmptyState, ErrorState } from "@/components/layout/state-blocks";
import { ShopCard } from "@/components/shared/campus-cards";
import { Button } from "@/components/ui/button";
import { AUTH_ROUTES, PUBLIC_ROUTES } from "@/config/routes";
import type { PublicShopSummary } from "@/features/shops/types/public-shop";

interface FeaturedShopsSectionProps {
  featuredShops: PublicShopSummary[];
  totalPublishedShops: number;
  errorMessage?: string | null;
}

export function FeaturedShopsSection({
  featuredShops,
  totalPublishedShops,
  errorMessage,
}: FeaturedShopsSectionProps) {
  return (
    <section className="py-12 sm:py-16">
      <PageContainer className="space-y-8">
        <SectionHeading
          eyebrow="Shop Directory"
          title="Discover Campus Favourites"
          description="Featured verified shops and eateries from the NITR Campus Connect directory."
          action={
            <Button asChild variant="outline" size="sm">
              <Link href={PUBLIC_ROUTES.SHOPS}>
                Explore All Shops
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          }
        />

        {errorMessage ? (
          <ErrorState
            title="Unable to load featured shops"
            description={errorMessage}
          />
        ) : featuredShops.length === 0 ? (
          <EmptyState
            icon={<Store className="h-5 w-5" aria-hidden="true" />}
            title={
              totalPublishedShops === 0
                ? "Verified campus listings are coming soon"
                : "No featured shops selected yet"
            }
            description={
              totalPublishedShops === 0
                ? "No shops have been published yet. Campus shopkeepers can request onboarding to list their shop, menu, and hours."
                : "Explore the full directory to browse all currently published campus shops."
            }
            action={
              totalPublishedShops === 0 ? (
                <Button asChild size="sm">
                  <Link href={AUTH_ROUTES.SHOPKEEPER_REQUEST}>
                    Request Shopkeeper Access
                  </Link>
                </Button>
              ) : (
                <Button asChild variant="outline" size="sm">
                  <Link href={PUBLIC_ROUTES.SHOPS}>Browse All Shops</Link>
                </Button>
              )
            }
          />
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {featuredShops.map((shop) => (
              <Link
                key={shop.id}
                href={PUBLIC_ROUTES.SHOP_DETAIL(shop.slug)}
                className="block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <ShopCard
                  showImage
                  imageUrl={shop.coverImage?.url ?? null}
                  imageAlt={shop.coverImage?.altText ?? shop.name}
                  mediaFallbackLabel={shop.primaryCategory?.name ?? shop.shopTypeLabel}
                  mediaFallbackSublabel="No photo uploaded yet"
                  name={shop.name}
                  category={shop.primaryCategory?.name ?? shop.shopTypeLabel}
                  description={shop.shortDescription ?? undefined}
                  location={
                    shop.locationDescription ??
                    shop.zone?.name ??
                    "Location details pending"
                  }
                  hours={shop.effectiveStatus.todayHoursSummary}
                  status={shop.effectiveStatus.status}
                  statusLabel={shop.effectiveStatus.label}
                  statusSourceNote={shop.effectiveStatus.sourceLabel}
                  startingPrice={shop.startingPrice}
                  startingPriceCurrency={shop.startingPriceCurrency}
                  priceRangeLabel={shop.priceRangeLabel ?? undefined}
                  tag="featured"
                />
              </Link>
            ))}
          </div>
        )}
      </PageContainer>
    </section>
  );
}
