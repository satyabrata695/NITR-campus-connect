import Link from "next/link";
import { ArrowRight, LifeBuoy, Printer, Shirt, Wrench } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { SectionHeading } from "@/components/layout/section-heading";
import { PourReveal } from "@/components/motion/pour-scroll";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PUBLIC_ROUTES } from "@/config/routes";

const PLANNED_SERVICE_AREAS = [
  {
    title: "Printing & Photocopy",
    description: "Printouts, scanning, lamination, and spiral binding desks.",
    Icon: Printer,
  },
  {
    title: "Laundry Services",
    description: "Wash, press, and hostel collection/delivery schedules.",
    Icon: Shirt,
  },
  {
    title: "Repair & Maintenance",
    description: "Bicycle care, charger fixes, and everyday gadget support.",
    Icon: Wrench,
  },
  {
    title: "Student Utilities",
    description: "Campus banking/ATM points, couriers, and general utilities.",
    Icon: LifeBuoy,
  },
] as const;

export function ServicesPreviewSection() {
  return (
    <section className="border-t border-border/80 bg-card/65 py-12 sm:py-16">
      <PageContainer className="space-y-8">
        <PourReveal>
          <div className="space-y-3">
            <Badge variant="outline">
              Upcoming Module · Campus Services Directory
            </Badge>
            <SectionHeading
              editorial
              eyebrow="Campus Utilities"
              title="Essential Student"
              italicAccent="Services"
              description="Dedicated service listings are scheduled for a later step. In the meantime, service-based shops published in the directory appear under Explore Shops."
              action={
                <Button asChild variant="outline" size="sm">
                  <Link href={`${PUBLIC_ROUTES.SHOPS}?type=repair-service`}>
                    Browse Listed Services
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
              }
            />
          </div>
        </PourReveal>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PLANNED_SERVICE_AREAS.map(({ title, description, Icon }, idx) => (
            <PourReveal key={title} delayMs={idx * 55}>
              <Card className="h-full bg-background/80 transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/60 hover:shadow-sm">
                <CardContent className="space-y-3 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-secondary text-primary">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <Badge variant="outline" className="text-[11px]">
                      Planned
                    </Badge>
                  </div>
                  <h3 className="font-heading text-base font-semibold text-foreground">
                    {title}
                  </h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {description}
                  </p>
                </CardContent>
              </Card>
            </PourReveal>
          ))}
        </div>
      </PageContainer>
    </section>
  );
}
