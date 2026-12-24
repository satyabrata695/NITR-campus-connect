import { BellRing, Clock, Compass, Smartphone, Wrench } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { SectionHeading } from "@/components/layout/section-heading";

const VALUE_POINTS = [
  {
    title: "All Campus Facilities in One Place",
    description:
      "Browse eateries, bookshops, print studios, and campus facilities without digging through scattered chats.",
    Icon: Compass,
  },
  {
    title: "Check Before You Visit",
    description:
      "View menus, prices, opening hours, and live availability before walking across campus.",
    Icon: Clock,
  },
  {
    title: "Find Essential Services Fast",
    description:
      "Locate printing, laundry, repair desks, and daily utilities whenever you need them.",
    Icon: Wrench,
  },
  {
    title: "Stay Informed on Campus Updates",
    description:
      "Track shop announcements, temporary closures, and upcoming campus events cleanly separated from community posts.",
    Icon: BellRing,
  },
  {
    title: "Designed for Mobile On the Move",
    description:
      "Lightweight, responsive pages built for quick lookups from your phone between lectures.",
    Icon: Smartphone,
  },
] as const;

export function ValuePropositionSection() {
  return (
    <section className="border-t border-border bg-secondary/40 py-12 sm:py-16">
      <PageContainer className="space-y-8">
        <SectionHeading
          eyebrow="Built for Everyday Campus Life"
          title="Why Use NITR Campus Connect?"
          description="Practical, structured campus information designed for students, newcomers, and visitors."
        />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {VALUE_POINTS.map(({ title, description, Icon }) => (
            <div
              key={title}
              className="rounded-xl border border-border bg-card p-5 shadow-xs"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-secondary text-primary">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 font-heading text-base font-semibold text-foreground">
                {title}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                {description}
              </p>
            </div>
          ))}
        </div>
      </PageContainer>
    </section>
  );
}
