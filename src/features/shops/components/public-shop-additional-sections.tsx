import { Bookmark, Megaphone, MessageSquare, ShoppingBag } from "lucide-react";
import { EmptyState } from "@/components/layout/state-blocks";
import { AnnouncementCard } from "@/components/shared/campus-cards";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCampusTimestamp } from "../lib/effective-status";
import type { PublicShopDetail } from "../types/public-shop";

export function PublicShopAdditionalSections({
  shop,
}: {
  shop: PublicShopDetail;
}) {
  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <h2 className="font-heading text-xl font-bold text-foreground">
          Shop Announcements
        </h2>
        {shop.announcements.length > 0 ? (
          <div className="space-y-3">
            {shop.announcements.map((announcement) => (
              <AnnouncementCard
                key={announcement.id}
                title={announcement.title}
                summary={announcement.content}
                source={shop.name}
                scope={
                  announcement.announcementType === "offer" ? "shop" : "official"
                }
                publishedAt={formatCampusTimestamp(announcement.startsAt)}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Megaphone className="h-5 w-5" aria-hidden="true" />}
            title="No active announcements"
            description="Published notices and special offers from this shop will appear here."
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
                Pre-Ordering &amp; Offers
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs leading-relaxed text-muted-foreground">
              Campus food pre-ordering and shopkeeper-managed offers are planned
              for a later release.
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  );
}
