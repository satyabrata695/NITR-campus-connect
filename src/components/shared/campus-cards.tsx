import type * as React from "react";
import {
  ArrowUpRight,
  Calendar,
  Clock,
  MapPin,
  Megaphone,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { AuthorizedImage } from "@/features/media/components/authorized-image";
import { cn } from "@/lib/utils";
import { PriceDisplay, RatingDisplay } from "./display-blocks";
import {
  ItemAvailabilityBadge,
  OpeningStatusBadge,
  type OpeningStatus,
} from "./status-indicators";

export interface ShopCardProps {
  name: string;
  category: string;
  location: string;
  hours: string;
  status: OpeningStatus;
  statusLabel?: string;
  statusSourceNote?: string;
  statusMessage?: string | null;
  rating?: number;
  reviewCount?: number;
  startingPrice?: number | null;
  startingPriceCurrency?: string;
  priceRangeLabel?: string;
  offerings?: string[];
  imageUrl?: string | null;
  imageAlt?: string;
  mediaFallbackLabel?: string;
  mediaFallbackSublabel?: string;
  showImage?: boolean;
  tag?: "featured" | "new";
  description?: string;
  className?: string;
}

export function ShopCard({
  name,
  category,
  location,
  hours,
  status,
  statusLabel,
  statusSourceNote,
  statusMessage,
  rating,
  reviewCount,
  startingPrice,
  startingPriceCurrency = "INR",
  priceRangeLabel,
  offerings,
  imageUrl,
  imageAlt,
  mediaFallbackLabel,
  mediaFallbackSublabel,
  showImage = false,
  tag,
  description,
  className,
}: ShopCardProps) {
  const renderMedia = showImage || Boolean(imageUrl);

  return (
    <Card
      className={cn(
        "group flex h-full flex-col overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:border-accent/60 hover:shadow-md",
        className
      )}
    >
      {renderMedia ? (
        <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-border bg-secondary/70">
          <AuthorizedImage
            src={imageUrl}
            alt={imageAlt ?? name}
            fallbackLabel={mediaFallbackLabel ?? category}
            fallbackSublabel={mediaFallbackSublabel}
            className="transition-transform duration-300 group-hover:scale-[1.03]"
          />

          <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
            {tag ? <ItemAvailabilityBadge state={tag} /> : null}
          </div>
          <div className="absolute top-3 right-3">
            <OpeningStatusBadge status={status} label={statusLabel} />
          </div>
        </div>
      ) : null}

      <CardHeader className={cn("space-y-2.5 pb-3", renderMedia && "pt-4")}>
        {!renderMedia ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Badge variant="secondary">{category}</Badge>
              {tag ? <ItemAvailabilityBadge state={tag} /> : null}
            </div>
            <OpeningStatusBadge status={status} label={statusLabel} />
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="secondary">{category}</Badge>
            {priceRangeLabel ? (
              <span className="font-mono text-xs font-medium text-muted-foreground">
                {priceRangeLabel}
              </span>
            ) : null}
          </div>
        )}

        <div className="flex items-start justify-between gap-2">
          <h3 className="font-heading text-base font-bold leading-snug text-foreground transition-colors group-hover:text-primary">
            {name}
          </h3>
          {rating !== undefined ? (
            <RatingDisplay rating={rating} reviewCount={reviewCount} />
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="flex-1 space-y-3 pb-4">
        {description ? (
          <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}

        {offerings && offerings.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {offerings.slice(0, 3).map((item) => (
              <span
                key={item}
                className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
              >
                {item}
              </span>
            ))}
          </div>
        ) : null}

        <div className="space-y-1.5 text-xs text-muted-foreground">
          <p className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-primary/80" aria-hidden="true" />
            <span className="truncate">{location}</span>
          </p>
          <p className="flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 shrink-0 text-primary/80" aria-hidden="true" />
            <span className="tabular-nums truncate">{hours}</span>
          </p>
          {statusSourceNote ? (
            <p className="text-[11px] font-medium text-muted-foreground">
              {statusSourceNote}
            </p>
          ) : null}
          {statusMessage ? (
            <p className="line-clamp-1 rounded bg-secondary/45 px-2 py-1 text-[11px] text-foreground">
              {statusMessage}
            </p>
          ) : null}
        </div>
      </CardContent>

      <CardFooter className="justify-between border-t border-border/70 pt-3 text-xs">
        {startingPrice !== undefined && startingPrice !== null ? (
          <span className="inline-flex items-baseline gap-1 text-muted-foreground">
            <span>From</span>
            <PriceDisplay
              amount={startingPrice}
              currency={startingPriceCurrency}
              size="sm"
            />
          </span>
        ) : (
          <span className="text-muted-foreground">
            {priceRangeLabel ?? "View details"}
          </span>
        )}
        <span className="inline-flex items-center gap-1 font-medium text-primary">
          View shop
          <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </span>
      </CardFooter>
    </Card>
  );
}

export function CategoryCard({
  title,
  countLabel,
  icon,
  description,
  className,
}: {
  title: string;
  countLabel: string;
  icon: React.ReactNode;
  description?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "group flex items-start gap-3.5 rounded-xl border border-border bg-card p-4 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/65 hover:shadow-sm",
        className
      )}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary transition-all duration-200 group-hover:scale-105 group-hover:bg-primary group-hover:text-primary-foreground">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-heading text-sm font-semibold text-foreground truncate">
            {title}
          </h3>
          <span className="text-xs font-medium text-muted-foreground tabular-nums shrink-0">
            {countLabel}
          </span>
        </div>
        {description ? (
          <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function AnnouncementCard({
  title,
  summary,
  source,
  scope = "official",
  publishedAt,
  className,
}: {
  title: string;
  summary: string;
  source: string;
  scope?: "official" | "shop";
  publishedAt: string;
  className?: string;
}) {
  return (
    <article
      className={cn(
        "rounded-lg border border-border border-l-4 bg-card p-4 shadow-xs",
        scope === "official" ? "border-l-primary" : "border-l-accent",
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge variant={scope === "official" ? "default" : "accent"}>
            <Megaphone className="h-3 w-3" aria-hidden="true" />
            {scope === "official" ? "Campus Official" : "Shop Update"}
          </Badge>
          <span className="text-xs font-medium text-muted-foreground">
            {source}
          </span>
        </div>
        <time className="text-xs text-muted-foreground tabular-nums">
          {publishedAt}
        </time>
      </div>
      <h3 className="mt-2.5 font-heading text-base font-semibold text-foreground">
        {title}
      </h3>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
        {summary}
      </p>
    </article>
  );
}

export function EventCard({
  title,
  month,
  day,
  time,
  venue,
  organizer,
  category,
  className,
}: {
  title: string;
  month: string;
  day: string;
  time: string;
  venue: string;
  organizer: string;
  category: string;
  className?: string;
}) {
  return (
    <article
      className={cn(
        "flex gap-4 rounded-lg border border-border bg-card p-4 shadow-xs transition-all duration-150 hover:border-primary/35 hover:shadow-sm",
        className
      )}
    >
      <div
        aria-label={`${month} ${day}`}
        className="flex h-16 w-14 shrink-0 flex-col items-center justify-center rounded-lg border border-border bg-secondary text-center"
      >
        <span className="text-[11px] font-semibold uppercase tracking-wider text-accent">
          {month}
        </span>
        <span className="font-heading text-xl font-bold leading-none text-foreground tabular-nums">
          {day}
        </span>
      </div>

      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="info">{category}</Badge>
          <span className="text-xs text-muted-foreground truncate">
            {organizer}
          </span>
        </div>
        <h3 className="font-heading text-base font-semibold leading-snug text-foreground">
          {title}
        </h3>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Calendar className="h-3.5 w-3.5 text-primary/80" aria-hidden="true" />
            {time}
          </span>
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5 text-primary/80" aria-hidden="true" />
            {venue}
          </span>
        </div>
      </div>
    </article>
  );
}

export function ServiceCard({
  name,
  category,
  location,
  hours,
  status,
  description,
  icon,
  className,
}: {
  name: string;
  category: string;
  location: string;
  hours: string;
  status: OpeningStatus;
  description: string;
  icon: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("flex h-full flex-col", className)}>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary">
              {icon}
            </span>
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                {category}
              </p>
              <h3 className="font-heading text-base font-semibold text-foreground">
                {name}
              </h3>
            </div>
          </div>
          <OpeningStatusBadge status={status} />
        </div>
      </CardHeader>
      <CardContent className="flex-1 space-y-3">
        <p className="text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5 text-primary/80" aria-hidden="true" />
            {location}
          </span>
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Clock className="h-3.5 w-3.5 text-primary/80" aria-hidden="true" />
            {hours}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
