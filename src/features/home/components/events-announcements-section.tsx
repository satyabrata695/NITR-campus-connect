import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  CalendarClock,
  Megaphone,
  Pin,
  Store,
  Tag,
} from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { SectionHeading } from "@/components/layout/section-heading";
import { EmptyState, ErrorState } from "@/components/layout/state-blocks";
import { PourReveal } from "@/components/motion/pour-scroll";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PUBLIC_ROUTES } from "@/config/routes";
import { getAnnouncementCategoryMeta } from "@/features/announcements/lib/announcements-validation";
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
            title="Shop Announcements, Offers & Campus Events"
            description="Active offers, daily specials, and shop updates published by verified campus shops appear below. Campus-wide events will be connected in a later step."
          />
        </PourReveal>

        <div className="grid gap-8 lg:grid-cols-2 lg:gap-10">
          {/* Real Published Shop Announcements & Offers */}
          <PourReveal delayMs={40}>
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-heading text-lg font-bold text-foreground">
                  Shop Announcements &amp; Offers
                </h3>
                <Button asChild variant="ghost" size="sm">
                  <Link href={PUBLIC_ROUTES.ANNOUNCEMENTS}>
                    All Offers &amp; Notices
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
                  title="No active announcements or offers right now"
                  description="Published notices, daily specials, and promotional offers from verified campus shops will appear here."
                />
              ) : (
                <div className="space-y-3.5">
                  {announcements.map((announcement) => {
                    const catMeta = getAnnouncementCategoryMeta(
                      announcement.category,
                      announcement.announcementType
                    );
                    const badgeText =
                      announcement.headlineBadge ?? catMeta.shortTag;

                    const card = (
                      <article
                        className={`rounded-lg border border-border border-l-4 bg-card p-4 shadow-xs transition-colors hover:border-accent/55 ${
                          announcement.announcementType === "offer"
                            ? "border-l-accent"
                            : "border-l-primary"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge
                              variant={
                                announcement.announcementType === "offer"
                                  ? "accent"
                                  : "secondary"
                              }
                            >
                              {announcement.announcementType === "offer" ? (
                                <Tag className="h-3 w-3" aria-hidden="true" />
                              ) : (
                                <Megaphone
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                              )}
                              <span>{badgeText}</span>
                            </Badge>
                            {announcement.isPinned && (
                              <Badge variant="outline" className="text-[10px]">
                                <Pin className="h-2.5 w-2.5" aria-hidden="true" />
                                <span>Pinned</span>
                              </Badge>
                            )}
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
                              <Store className="h-3 w-3" aria-hidden="true" />
                              <span>
                                {announcement.shopName ?? "Campus Shop"}
                              </span>
                            </span>
                          </div>
                          <time className="text-xs text-muted-foreground tabular-nums">
                            {`${formatCampusTimestamp(announcement.startsAt)} IST`}
                          </time>
                        </div>
                        <h4 className="mt-2 font-heading text-base font-semibold text-foreground">
                          {announcement.title}
                        </h4>
                        <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                          {announcement.content}
                        </p>
                        {announcement.expiresAt && (
                          <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-accent tabular-nums">
                            <CalendarClock
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            <span>
                              {`Valid until ${formatCampusTimestamp(announcement.expiresAt)} IST`}
                            </span>
                          </p>
                        )}
                      </article>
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
