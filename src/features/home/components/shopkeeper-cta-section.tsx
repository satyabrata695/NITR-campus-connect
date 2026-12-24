import Link from "next/link";
import { ArrowRight, Store } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { AUTH_ROUTES } from "@/config/routes";

export function ShopkeeperCtaSection() {
  return (
    <section className="py-12 sm:py-16">
      <PageContainer>
        <div className="overflow-hidden rounded-2xl border border-primary/20 bg-primary px-6 py-10 text-primary-foreground shadow-md sm:px-10 sm:py-12">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full bg-primary-foreground/15 px-3 py-1 text-xs font-semibold">
                <Store className="h-3.5 w-3.5" aria-hidden="true" />
                For Campus Shopkeepers &amp; Service Providers
              </div>
              <h2 className="font-heading text-2xl font-bold tracking-tight text-primary-foreground sm:text-3xl">
                Own a Shop on Campus?
              </h2>
              <p className="text-sm leading-relaxed text-primary-foreground/85 sm:text-base">
                Bring your shop online. Keep your menu, prices, opening hours
                and availability updated directly from your dedicated shopkeeper
                portal.
              </p>
            </div>

            <div className="shrink-0">
              <Button asChild variant="accent" size="lg">
                <Link href={AUTH_ROUTES.SHOPKEEPER_REQUEST}>
                  Request Shopkeeper Access
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </PageContainer>
    </section>
  );
}
