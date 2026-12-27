import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Building2,
  Coffee,
  Dumbbell,
  Package,
  Printer,
  ShoppingBag,
  Store,
  Utensils,
  Wrench,
} from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { SectionHeading } from "@/components/layout/section-heading";
import { EmptyState, ErrorState } from "@/components/layout/state-blocks";
import { PourReveal } from "@/components/motion/pour-scroll";
import { CategoryCard } from "@/components/shared/campus-cards";
import { Button } from "@/components/ui/button";
import { PUBLIC_ROUTES } from "@/config/routes";
import type { PublicShopCategory } from "@/features/shops/types/public-shop";

export function renderCategoryIcon(iconKey: string | null) {
  switch (iconKey) {
    case "utensils":
      return <Utensils className="h-5 w-5" aria-hidden="true" />;
    case "coffee":
      return <Coffee className="h-5 w-5" aria-hidden="true" />;
    case "book":
    case "book-open":
      return <BookOpen className="h-5 w-5" aria-hidden="true" />;
    case "printer":
      return <Printer className="h-5 w-5" aria-hidden="true" />;
    case "shopping-bag":
      return <ShoppingBag className="h-5 w-5" aria-hidden="true" />;
    case "wrench":
      return <Wrench className="h-5 w-5" aria-hidden="true" />;
    case "dumbbell":
      return <Dumbbell className="h-5 w-5" aria-hidden="true" />;
    case "building":
      return <Building2 className="h-5 w-5" aria-hidden="true" />;
    case "package":
      return <Package className="h-5 w-5" aria-hidden="true" />;
    default:
      return <Store className="h-5 w-5" aria-hidden="true" />;
  }
}

interface CategoriesSectionProps {
  categories: PublicShopCategory[];
  errorMessage?: string | null;
}

export function CategoriesSection({
  categories,
  errorMessage,
}: CategoriesSectionProps) {
  return (
    <section className="bg-background py-12 sm:py-16">
      <PageContainer className="space-y-8">
        <PourReveal>
          <SectionHeading
            editorial
            eyebrow="Quick Discovery"
            title="Explore Your"
            italicAccent="Campus"
            description="Browse active campus shop categories with live published listing counts."
            action={
              <Button asChild variant="outline" size="sm">
                <Link href={PUBLIC_ROUTES.CATEGORIES}>
                  All Categories
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            }
          />
        </PourReveal>

        {errorMessage ? (
          <ErrorState
            title="Unable to load shop categories"
            description={errorMessage}
          />
        ) : categories.length === 0 ? (
          <EmptyState
            icon={<Store className="h-5 w-5" aria-hidden="true" />}
            title="No shop categories published yet"
            description="Active categories will appear here once campus administrators add them to the directory."
            action={
              <Button asChild variant="outline" size="sm">
                <Link href={PUBLIC_ROUTES.SHOPS}>Visit Shop Directory</Link>
              </Button>
            }
          />
        ) : (
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {categories.map((category, idx) => (
              <PourReveal key={category.id} delayMs={Math.min(idx * 45, 270)}>
                <Link
                  href={`${PUBLIC_ROUTES.SHOPS}?category=${encodeURIComponent(category.slug)}`}
                  className="block h-full rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <CategoryCard
                    title={category.name}
                    description={category.description ?? undefined}
                    countLabel={`${category.publishedShopCount} ${category.publishedShopCount === 1 ? "shop" : "shops"}`}
                    icon={renderCategoryIcon(category.iconKey)}
                    className="h-full"
                  />
                </Link>
              </PourReveal>
            ))}
          </div>
        )}
      </PageContainer>
    </section>
  );
}
