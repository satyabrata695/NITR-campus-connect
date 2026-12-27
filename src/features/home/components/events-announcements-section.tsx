import Link from "next/link";
import { ArrowRight, Calendar, Megaphone } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { SectionHeading } from "@/components/layout/section-heading";
import { EmptyState, ErrorState } from "@/components/layout/state-blocks";
import { PourReveal } from "@/components/motion/pour-scroll";
import { AnnouncementCard } from "@/components/shared/campus-cards";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PUBLIC_ROUTES } from "@/config/routes";
import { formatCampusTimestamp } from "@/features/shops/lib/effective-status";
import type { PublicShopAnnouncement } from "@/features/shops/types/public-shop";

interface EventsAnnouncementsSectionProps {
  announcements: PublicShopAnnouncement[];
  errorMessage?: string | null;
}

export function EventsAnnouncementsSection({
  announcements,
  errorMessage,
}: EventsAnnouncementsSectionProps) {
  return (
    <section className="border-t border-border/80 bg-background py-12 sm:py-16">
      <PageContainer className="space-y-8">
        <PourReveal>
          <SectionHeading
            editorial
            eyebrow="Campus Bulletin"
            title="Shop Announcements & Campus Events"
            description="Published updates from verified shops appear below. Campus-wide events will be connected in a dedicated later step."
          />
        </PourReveal>

        <div className="grid gap-8 lg:grid-cols-2 lg:gap-10">
          {/* Real Published Shop Announcements */}
          <PourReveal delayMs={40}>
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-heading text-lg font-bold text-foreground">
                  Published Shop Announcements
                </h3>
                <Button asChild variant="ghost" size="sm">
                  <Link href={PUBLIC_ROUTES.ANNOUNCEMENTS}>
                    All Notices
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
              </div>

              {errorMessage ? (
                <ErrorState
                  title="Unable to load announcements"
                  description={errorMessage}
                />
              ) : announcements.length === 0 ? (
                <EmptyState
                  icon={<Megaphone className="h-5 w-5" aria-hidden="true" />}
                  title="No active announcements right now"
                  description="Published notices and special offers from verified campus shops will appear here."
                />
              ) : (
                <div className="space-y-3.5">
                  {announcements.map((announcement) => {
                    const card = (
                      <AnnouncementCard
                        title={announcement.title}
                        summary={announcement.content}
                        source={announcement.shopName ?? "Campus Shop"}
                        scope={
                          announcement.announcementType === "offer"
                            ? "shop"
                            : "official"
                        }
                        publishedAt={formatCampusTimestamp(
                          announcement.startsAt
                        )}
                      />
                    );
                    return announcement.shopSlug ? (
                      <Link
                        key={announcement.id}
                        href={PUBLIC_ROUTES.SHOP_DETAIL(announcement.shopSlug)}
                        className="block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        {card}
                      </Link>
                    ) : (
                      <div key={announcement.id}>{card}</div>
                    );
                  })}
                </div>
              )}
            </div>
          </PourReveal>

          {/* Upcoming Campus Events — Honest Future Module */}
          <PourReveal delayMs={100}>
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="font-heading text-lg font-bold text-foreground">
                    Campus Events
                  </h3>
                  <Badge variant="outline" className="text-[11px]">
                    Planned
                  </Badge>
                </div>
                <Button asChild variant="ghost" size="sm">
                  <Link href={PUBLIC_ROUTES.EVENTS}>
                    Events Page
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
              </div>

              <EmptyState
                icon={<Calendar className="h-5 w-5" aria-hidden="true" />}
                title="Campus events calendar coming later"
                description="Student clubs and official campus events are not connected to the database yet. Verified event schedules will be added in a future phase."
              />
            </div>
          </PourReveal>
        </div>
      </PageContainer>
    </section>
  );
}
