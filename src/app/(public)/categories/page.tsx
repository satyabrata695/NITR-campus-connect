import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Store } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { SectionHeading } from "@/components/layout/section-heading";
import { EmptyState, ErrorState } from "@/components/layout/state-blocks";
import { CategoryCard } from "@/components/shared/campus-cards";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PUBLIC_ROUTES } from "@/config/routes";
import { renderCategoryIcon } from "@/features/home/components/categories-section";
import { getPublicCategories } from "@/features/shops/queries/public-shops";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Campus Categories",
  description:
    "Browse active shop and service categories across NIT Rourkela.",
};

export default async function CategoriesPage() {
  const result = await getPublicCategories();

  return (
    <main>
      <section className="border-b border-border bg-pour-surface-soft/80 py-9 sm:py-12">
        <PageContainer className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="secondary" className="tabular-nums">
              {result.ok
                ? `${result.data.categories.length} active categories · ${result.data.totalPublishedShops} published shops`
                : "Database unavailable"}
            </Badge>
            <Button asChild variant="outline" size="sm">
              <Link href={PUBLIC_ROUTES.SHOPS}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Explore All Shops
              </Link>
            </Button>
          </div>
          <SectionHeading
            as="h1"
            editorial
            eyebrow="Directory Index"
            title="Campus Shop Categories"
            description="Select a category to browse published shops, menus, and verified campus listings."
          />
        </PageContainer>
      </section>

      <section className="py-8 sm:py-12">
        <PageContainer>
          {!result.ok ? (
            <ErrorState
              title="Unable to load categories"
              description={result.message}
            />
          ) : result.data.categories.length === 0 ? (
            <EmptyState
              icon={<Store className="h-5 w-5" aria-hidden="true" />}
              title="No active categories yet"
              description="Categories will appear here once they are added by campus administrators."
              action={
                <Button asChild variant="outline">
                  <Link href={PUBLIC_ROUTES.HOME}>Back to Homepage</Link>
                </Button>
              }
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {result.data.categories.map((category) => (
                <Link
                  key={category.id}
                  href={`${PUBLIC_ROUTES.SHOPS}?category=${encodeURIComponent(category.slug)}`}
                  className="block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <CategoryCard
                    title={category.name}
                    description={category.description ?? undefined}
                    countLabel={`${category.publishedShopCount} ${category.publishedShopCount === 1 ? "shop" : "shops"}`}
                    icon={renderCategoryIcon(category.iconKey)}
                    className="h-full"
                  />
                </Link>
              ))}
            </div>
          )}
        </PageContainer>
      </section>
    </main>
  );
}
