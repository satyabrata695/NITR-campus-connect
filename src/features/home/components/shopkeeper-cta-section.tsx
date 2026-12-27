import Link from "next/link";
import { ArrowRight, Store } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { CaramelLiquidBubbles, PourReveal } from "@/components/motion/pour-scroll";
import { NitrWatermark } from "@/components/shared/nitr-watermark";
import { Button } from "@/components/ui/button";
import { AUTH_ROUTES } from "@/config/routes";

export function ShopkeeperCtaSection() {
  return (
    <section className="bg-background py-12 sm:py-16">
      <PageContainer>
        <PourReveal>
          <div className="bg-caramel-cta relative overflow-hidden rounded-3xl border border-[#E6AE60]/35 px-6 py-10 text-[#FFFCF5] shadow-lg sm:px-10 sm:py-12">
            <CaramelLiquidBubbles />
            <NitrWatermark variant="cta" />

            <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-2xl space-y-3">
                <div className="inline-flex items-center gap-2 rounded-full border border-[#E6AE60]/40 bg-[#FFFCF5]/12 px-3.5 py-1 text-xs font-semibold text-[#F3E9D7]">
                  <Store className="h-3.5 w-3.5 text-[#E6AE60]" aria-hidden="true" />
                  For Campus Shopkeepers &amp; Service Providers
                </div>
                <h2 className="font-heading text-2xl font-extrabold tracking-[-0.03em] text-[#FFFCF5] sm:text-3xl lg:text-4xl">
                  Own a Shop{" "}
                  <span className="font-editorial font-medium italic text-[#E6AE60]">
                    on Campus?
                  </span>
                </h2>
                <p className="text-sm leading-relaxed text-[#F3E9D7]/90 sm:text-base">
                  Bring your shop online. Keep your menu, prices, opening hours
                  and availability updated directly from your dedicated
                  shopkeeper portal.
                </p>
              </div>

              <div className="shrink-0">
                <Button
                  asChild
                  size="lg"
                  className="rounded-full bg-[#FFFCF5] px-7 text-[#2C190E] shadow-md hover:bg-[#F3E9D7] hover:text-[#2C190E]"
                >
                  <Link href={AUTH_ROUTES.SHOPKEEPER_REQUEST}>
                    Request Shopkeeper Access
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </PourReveal>
      </PageContainer>
    </section>
  );
}
