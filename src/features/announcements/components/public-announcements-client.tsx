"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarClock,
  Clock,
  Megaphone,
  Pin,
  Search,
  Sparkles,
  Store,
  Tag,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/layout/state-blocks";
import {
  ItemAvailabilityBadge,
  OpeningStatusBadge,
} from "@/components/shared/status-indicators";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PUBLIC_ROUTES } from "@/config/routes";
import { AuthorizedImage } from "@/features/media/components/authorized-image";
import { formatCampusTimestamp } from "@/features/shops/lib/effective-status";
import { ANNOUNCEMENT_CATEGORY_META } from "../lib/announcements-validation";
import type {
  PublicAnnouncementsPageData,
  PublicFeedAnnouncement,
} from "../lib/announcements-server";

interface PublicAnnouncementsClientProps {
  data: PublicAnnouncementsPageData;
}

function formatInr(amount: number): string {
  return `₹${Number.isInteger(amount) ? amount : amount.toFixed(2)}`;
}

function PublicAnnouncementItemCard({ item }: { item: PublicFeedAnnouncement }) {
  const catMeta = ANNOUNCEMENT_CATEGORY_META[item.category];
  const shopClosed =
    item.shopEffectiveStatus.status !== "open" &&
    item.shopEffectiveStatus.status !== "busy";

  return (
    <Card className="flex flex-col overflow-hidden transition-colors hover:border-accent/55">
      {item.imageUrl && (
        <div className="aspect-[16/9] w-full overflow-hidden border-b border-border bg-muted">
          <AuthorizedImage
            src={item.imageUrl}
            alt={item.imageAltText ?? item.title}
            fallbackLabel={item.shopName}
          />
        </div>
      )}

      <CardContent className="flex flex-1 flex-col justify-between gap-4 p-4 sm:p-5">
        <div className="space-y-3">
          {/* Badges */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge
                variant={
                  item.isUpcoming
                    ? "info"
                    : item.announcementType === "offer"
                      ? "accent"
                      : "secondary"
                }
              >
                {item.announcementType === "offer" ? (
                  <Tag className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Megaphone className="h-3 w-3" aria-hidden="true" />
                )}
                <span>{item.headlineBadge}</span>
              </Badge>
              {item.isUpcoming && (
                <Badge variant="outline" className="text-[11px]">
                  Upcoming
                </Badge>
              )}
              {item.isPinned && (
                <Badge variant="outline" className="text-[11px]">
                  <Pin className="h-3 w-3" aria-hidden="true" />
                  <span>Pinned</span>
                </Badge>
              )}
              <span className="text-[11px] font-medium text-muted-foreground">
                {catMeta.label}
              </span>
            </div>

            <OpeningStatusBadge
              status={item.shopEffectiveStatus.status}
              label={item.shopEffectiveStatus.label}
            />
          </div>

          {/* Publishing shop attribution */}
          <div className="flex items-center gap-1.5 text-xs font-medium text-primary">
            <Store className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <Link
              href={PUBLIC_ROUTES.SHOP_DETAIL(item.shopSlug)}
              className="hover:underline"
            >
              {item.shopName}
            </Link>
          </div>

          {/* Title & Description */}
          <div>
            <h3 className="font-heading text-base font-bold leading-snug text-foreground sm:text-lg">
              {item.title}
            </h3>
            <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
              {item.content}
            </p>
          </div>

          {/* Linked items with honest availability & promo pricing */}
          {item.linkedItems.length > 0 && (
            <div className="space-y-1.5 rounded-lg border border-border/75 bg-secondary/25 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {item.announcementType === "offer"
                  ? "Included catalogue items"
                  : "Mentioned items"}
              </p>
              <ul className="space-y-1.5">
                {item.linkedItems.slice(0, 4).map((li) => {
                  const isSoldOut = li.availabilityStatus === "out_of_stock";
                  const isUnavailable =
                    li.availabilityStatus === "temporarily_unavailable";

                  return (
                    <li
                      key={li.itemId}
                      className="flex flex-wrap items-center justify-between gap-2 text-xs"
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
                      <div className="flex flex-wrap items-center gap-2">
                        {!item.isUpcoming &&
                        li.promoPrice !== null &&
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
                            {li.savingsPercent !== null && (
                              <span className="ml-1 text-[10px] text-accent">
                                {`Save ${formatInr(li.savingsAmount)}`}
                              </span>
                            )}
                          </span>
                        ) : li.regularPrice !== null ? (
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {formatInr(li.regularPrice)}
                          </span>
                        ) : null}

                        {(isSoldOut || isUnavailable) && (
                          <ItemAvailabilityBadge state={li.availabilityStatus} />
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
              {item.linkedItems.length > 4 && (
                <p className="text-[11px] text-muted-foreground">
                  {`+${item.linkedItems.length - 4} more items on shop page`}
                </p>
              )}
            </div>
          )}

          {shopClosed && !item.isUpcoming && (
            <p className="text-[11px] text-muted-foreground">
              {`Note: ${item.shopName} is currently ${item.shopEffectiveStatus.label.toLowerCase()}. Check opening hours before visiting.`}
            </p>
          )}
        </div>

        {/* Footer: Validity & Shop link */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
            {item.isUpcoming ? (
              <span className="inline-flex items-center gap-1 font-medium text-foreground">
                <CalendarClock
                  className="h-3.5 w-3.5 text-primary"
                  aria-hidden="true"
                />
                <span>{`Starts ${formatCampusTimestamp(item.startsAt)} IST`}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>{`Posted ${formatCampusTimestamp(item.startsAt)} IST`}</span>
              </span>
            )}
            {item.expiresAt && (
              <span className="inline-flex items-center gap-1">
                <CalendarClock
                  className="h-3.5 w-3.5 text-accent"
                  aria-hidden="true"
                />
                <span>{`Valid until ${formatCampusTimestamp(item.expiresAt)} IST`}</span>
              </span>
            )}
          </div>

          <Link
            href={PUBLIC_ROUTES.SHOP_DETAIL(item.shopSlug)}
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
          >
            <span>Visit shop</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

export function PublicAnnouncementsClient({
  data,
}: PublicAnnouncementsClientProps) {
  const [search, setSearch] = React.useState("");
  const [selectedShopId, setSelectedShopId] = React.useState("all");
  const [selectedShopCategory, setSelectedShopCategory] = React.useState("all");
  const [selectedKind, setSelectedKind] = React.useState<
    "all" | "offers" | "daily_special" | "notices" | "upcoming"
  >("all");

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.announcements.filter((a) => {
      if (selectedShopId !== "all" && a.shopId !== selectedShopId) return false;
      if (
        selectedShopCategory !== "all" &&
        !a.shopCategorySlugs.includes(selectedShopCategory)
      ) {
        return false;
      }
      if (selectedKind === "offers" && (a.announcementType !== "offer" || a.isUpcoming)) {
        return false;
      }
      if (
        selectedKind === "daily_special" &&
        (a.category !== "daily_special" || a.isUpcoming)
      ) {
        return false;
      }
      if (
        selectedKind === "notices" &&
        (a.announcementType !== "notice" || a.isUpcoming)
      ) {
        return false;
      }
      if (selectedKind === "upcoming" && !a.isUpcoming) {
        return false;
      }
      if (q) {
        const hay = `${a.title} ${a.content} ${a.shopName} ${a.headlineBadge} ${a.linkedItems
          .map((i) => i.name)
          .join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    data.announcements,
    search,
    selectedShopId,
    selectedShopCategory,
    selectedKind,
  ]);

  const activeOffers = filtered.filter(
    (a) =>
      !a.isUpcoming &&
      a.announcementType === "offer" &&
      a.category !== "daily_special"
  );
  const dailySpecials = filtered.filter(
    (a) => !a.isUpcoming && a.category === "daily_special"
  );
  const shopNotices = filtered.filter(
    (a) => !a.isUpcoming && a.announcementType === "notice"
  );
  const upcomingPromotions = filtered.filter((a) => a.isUpcoming);
  const recentlyPublished = React.useMemo(
    () =>
      filtered
        .filter((a) => !a.isUpcoming)
        .slice()
        .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt))
        .slice(0, 4),
    [filtered]
  );

  const hasFilters =
    search.trim().length > 0 ||
    selectedShopId !== "all" ||
    selectedShopCategory !== "all" ||
    selectedKind !== "all";

  function clearFilters() {
    setSearch("");
    setSelectedShopId("all");
    setSelectedShopCategory("all");
    setSelectedKind("all");
  }

  return (
    <div className="space-y-8">
      {/* Filter & Search Bar */}
      <div className="space-y-3 rounded-2xl border border-border bg-card p-4 shadow-xs">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search offers, daily specials, restock notices, or shop names..."
              aria-label="Search campus announcements and offers"
              className="h-10 pr-9 pl-9"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by shop"
              value={selectedShopId}
              onChange={(e) => setSelectedShopId(e.target.value)}
              className="h-10 rounded-lg border border-input bg-background px-3 text-xs text-foreground"
            >
              <option value="all">All verified shops</option>
              {data.shops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by shop category"
              value={selectedShopCategory}
              onChange={(e) => setSelectedShopCategory(e.target.value)}
              className="h-10 rounded-lg border border-input bg-background px-3 text-xs text-foreground"
            >
              <option value="all">All shop categories</option>
              {data.categories.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>

            {hasFilters && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={clearFilters}
              >
                Clear filters
              </Button>
            )}
          </div>
        </div>

        {/* Content-type pills */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: "all", label: `All (${data.announcements.length})` },
              { key: "offers", label: "Active Offers" },
              { key: "daily_special", label: "Daily Specials" },
              { key: "notices", label: "Shop Notices" },
              { key: "upcoming", label: "Upcoming" },
            ] as const
          ).map((pill) => (
            <button
              key={pill.key}
              type="button"
              onClick={() => setSelectedKind(pill.key)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                selectedKind === pill.key
                  ? "border-primary bg-primary text-primary-foreground shadow-xs"
                  : "border-border bg-background text-foreground hover:border-primary/40 hover:bg-muted"
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {/* Results */}
      {data.announcements.length === 0 ? (
        <EmptyState
          icon={<Megaphone className="h-5 w-5" aria-hidden="true" />}
          title="No active shop announcements or offers right now"
          description="Verified campus shops have not published any active offers or notices yet. Check back soon or browse the shop directory."
          action={
            <Button asChild size="sm">
              <Link href={PUBLIC_ROUTES.SHOPS}>Explore campus shops</Link>
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Search className="h-5 w-5" aria-hidden="true" />}
          title="No matching announcements or offers"
          description="Try clearing your search or switching to another category."
          action={
            <Button type="button" size="sm" variant="outline" onClick={clearFilters}>
              Reset filters
            </Button>
          }
        />
      ) : (
        <div className="space-y-10">
          {/* Active Offers */}
          {activeOffers.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center gap-2">
                <Tag className="h-5 w-5 text-accent" aria-hidden="true" />
                <h2 className="font-heading text-xl font-bold text-foreground">
                  Active Offers ({activeOffers.length})
                </h2>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {activeOffers.map((item) => (
                  <PublicAnnouncementItemCard key={item.id} item={item} />
                ))}
              </div>
            </section>
          )}

          {/* Daily Specials */}
          {dailySpecials.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-accent" aria-hidden="true" />
                <h2 className="font-heading text-xl font-bold text-foreground">
                  Daily Specials ({dailySpecials.length})
                </h2>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {dailySpecials.map((item) => (
                  <PublicAnnouncementItemCard key={item.id} item={item} />
                ))}
              </div>
            </section>
          )}

          {/* Shop Notices */}
          {shopNotices.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center gap-2">
                <Megaphone className="h-5 w-5 text-primary" aria-hidden="true" />
                <h2 className="font-heading text-xl font-bold text-foreground">
                  Shop Notices ({shopNotices.length})
                </h2>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {shopNotices.map((item) => (
                  <PublicAnnouncementItemCard key={item.id} item={item} />
                ))}
              </div>
            </section>
          )}

          {/* Upcoming Publicly Announced Promotions */}
          {upcomingPromotions.length > 0 && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <CalendarClock
                  className="h-5 w-5 text-primary"
                  aria-hidden="true"
                />
                <h2 className="font-heading text-xl font-bold text-foreground">
                  Upcoming Publicly Announced Promotions (
                  {upcomingPromotions.length})
                </h2>
                <Badge variant="info" className="text-[11px]">
                  Not active yet
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Promotional prices for upcoming offers do not take effect until
                the listed start time.
              </p>
              <div className="grid gap-4 md:grid-cols-2">
                {upcomingPromotions.map((item) => (
                  <PublicAnnouncementItemCard key={item.id} item={item} />
                ))}
              </div>
            </section>
          )}

          {/* Recently Published quick timeline */}
          {selectedKind === "all" && recentlyPublished.length > 0 && (
            <section className="space-y-3 border-t border-border pt-6">
              <h2 className="font-heading text-lg font-bold text-foreground">
                Recently Published
              </h2>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {recentlyPublished.map((item) => (
                  <Link
                    key={`recent-${item.id}`}
                    href={PUBLIC_ROUTES.SHOP_DETAIL(item.shopSlug)}
                    className="rounded-xl border border-border bg-card p-3 transition-colors hover:border-primary/45 hover:bg-secondary/20"
                  >
                    <p className="text-[11px] font-medium text-primary">
                      {item.shopName}
                    </p>
                    <p className="mt-1 line-clamp-1 font-heading text-sm font-semibold text-foreground">
                      {item.title}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-muted-foreground tabular-nums">
                      {`${formatCampusTimestamp(item.startsAt)} IST`}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
