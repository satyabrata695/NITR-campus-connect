import Link from "next/link";
import {
  ArrowRight,
  Bookmark,
  CalendarClock,
  Clock,
  Megaphone,
  MessageSquare,
  Pin,
  ShoppingBag,
  Tag,
} from "lucide-react";
import { EmptyState } from "@/components/layout/state-blocks";
import { ItemAvailabilityBadge } from "@/components/shared/status-indicators";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PUBLIC_ROUTES } from "@/config/routes";
import { getAnnouncementCategoryMeta } from "@/features/announcements/lib/announcements-validation";
import { AuthorizedImage } from "@/features/media/components/authorized-image";
import { formatCampusTimestamp } from "../lib/effective-status";
import type { PublicShopDetail } from "../types/public-shop";

function formatInr(amount: number): string {
  return `₹${Number.isInteger(amount) ? amount : amount.toFixed(2)}`;
}

export function PublicShopAdditionalSections({
  shop,
}: {
  shop: PublicShopDetail;
}) {
  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-xl font-bold text-foreground">
            Shop Announcements &amp; Offers
          </h2>
          <Button asChild variant="ghost" size="sm">
            <Link href={PUBLIC_ROUTES.ANNOUNCEMENTS}>
              <span>All campus announcements</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>

        {shop.announcements.length > 0 ? (
          <div className="space-y-4">
            {shop.announcements.map((announcement) => {
              const catMeta = getAnnouncementCategoryMeta(
                announcement.category,
                announcement.announcementType
              );
              const badgeText = announcement.headlineBadge ?? catMeta.shortTag;

              return (
                <article
                  key={announcement.id}
                  className={`overflow-hidden rounded-xl border bg-card shadow-xs ${
                    announcement.isPinned
                      ? "border-accent/55 border-l-4 border-l-accent"
                      : "border-border border-l-4 border-l-primary"
                  }`}
                >
                  <div className="flex flex-col gap-4 p-4 sm:flex-row sm:p-5">
                    {announcement.imageUrl && (
                      <div className="aspect-[16/10] w-full shrink-0 overflow-hidden rounded-lg border border-border bg-muted sm:w-44">
                        <AuthorizedImage
                          src={announcement.imageUrl}
                          alt={announcement.imageAltText ?? announcement.title}
                          fallbackLabel={shop.name}
                        />
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-2.5">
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
                              <Megaphone className="h-3 w-3" aria-hidden="true" />
                            )}
                            <span>{badgeText}</span>
                          </Badge>
                          {announcement.isPinned && (
                            <Badge variant="info" className="text-[11px]">
                              <Pin className="h-3 w-3" aria-hidden="true" />
                              <span>Pinned</span>
                            </Badge>
                          )}
                          <span className="text-xs font-medium text-muted-foreground">
                            {`Published by ${shop.name}`}
                          </span>
                        </div>
                        <time className="inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          <span>{`${formatCampusTimestamp(announcement.startsAt)} IST`}</span>
                        </time>
                      </div>

                      <h3 className="font-heading text-base font-bold text-foreground">
                        {announcement.title}
                      </h3>
                      <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                        {announcement.content}
                      </p>

                      {announcement.linkedItems &&
                        announcement.linkedItems.length > 0 && (
                          <div className="space-y-1.5 rounded-lg border border-border/75 bg-secondary/25 p-3">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                              {announcement.announcementType === "offer"
                                ? "Items included in this offer"
                                : "Related items"}
                            </p>
                            <div className="grid gap-1.5 sm:grid-cols-2">
                              {announcement.linkedItems.map((li) => {
                                const isSoldOut =
                                  li.availabilityStatus === "out_of_stock";
                                const isUnavailable =
                                  li.availabilityStatus ===
                                  "temporarily_unavailable";
                                return (
                                  <div
                                    key={li.itemId}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/60 bg-card px-2.5 py-1.5 text-xs"
                                  >
                                    <span
                                      className={`font-medium ${
                                        isSoldOut
                                          ? "text-muted-foreground line-through"
                                          : "text-foreground"
                                      }`}
                                    >
                                      {li.name}
                                    </span>
                                    <div className="flex items-center gap-2">
                                      {li.promoPrice !== null &&
                                      li.regularPrice !== null &&
                                      li.savingsAmount !== null &&
                                      li.savingsAmount > 0 ? (
                                        <span className="font-mono text-[11px]">
                                          <span className="mr-1 line-through text-muted-foreground">
                                            {formatInr(li.regularPrice)}
                                          </span>
                                          <span className="font-semibold text-status-open">
                                            {formatInr(li.promoPrice)}
                                          </span>
                                        </span>
                                      ) : li.regularPrice !== null ? (
                                        <span className="font-mono text-[11px] text-muted-foreground">
                                          {formatInr(li.regularPrice)}
                                        </span>
                                      ) : null}
                                      {(isSoldOut || isUnavailable) && (
                                        <ItemAvailabilityBadge
                                          state={li.availabilityStatus}
                                        />
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                      {announcement.expiresAt && (
                        <p className="inline-flex items-center gap-1 text-xs font-medium text-accent tabular-nums">
                          <CalendarClock
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          <span>
                            {`Valid until ${formatCampusTimestamp(announcement.expiresAt)} IST`}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <EmptyState
            icon={<Megaphone className="h-5 w-5" aria-hidden="true" />}
            title="No active announcements or offers"
            description="Published notices, daily specials, and promotional offers from this shop will appear here."
          />
        )}
      </section>

      <section className="space-y-4">
        <h2 className="font-heading text-xl font-bold text-foreground">
          Coming in Future Phases
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Card className="bg-card/65">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <MessageSquare className="h-4 w-4 text-primary" aria-hidden="true" />
                <Badge variant="outline" className="text-[11px]">
                  Planned
                </Badge>
              </div>
              <CardTitle className="pt-1 text-sm">
                Student Reviews &amp; Ratings
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs leading-relaxed text-muted-foreground">
              Verified student feedback will live here, kept strictly separate
              from official shopkeeper listings.
            </CardContent>
          </Card>

          <Card className="bg-card/65">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <Bookmark className="h-4 w-4 text-primary" aria-hidden="true" />
                <Badge variant="outline" className="text-[11px]">
                  Planned
                </Badge>
              </div>
              <CardTitle className="pt-1 text-sm">
                Save to Favourites
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs leading-relaxed text-muted-foreground">
              Signed-in students will be able to bookmark favourite campus shops
              for quick access.
            </CardContent>
          </Card>

          <Card className="bg-card/65">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <ShoppingBag className="h-4 w-4 text-primary" aria-hidden="true" />
                <Badge variant="outline" className="text-[11px]">
                  Future Phase
                </Badge>
              </div>
              <CardTitle className="pt-1 text-sm">
                Campus Food Pre-Ordering
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs leading-relaxed text-muted-foreground">
              Pre-ordering and pickup scheduling for campus food outlets are
              planned for a later phase.
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  );
}
