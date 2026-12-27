"use client";

import * as React from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  History,
  Lock,
  Minus,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fetchItemPriceHistoryAction } from "../pricing-actions";
import {
  computePriceDelta,
  formatInrExact,
} from "../lib/pricing-validation";
import type {
  PriceHistoryEntry,
  PricingWorkspaceItem,
} from "../lib/pricing-server";

interface PriceHistoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shopId: string;
  item: PricingWorkspaceItem | null;
}

function formatIstTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

const SOURCE_LABELS: Record<PriceHistoryEntry["changeSource"], string> = {
  single: "Pricing editor",
  bulk: "Bulk update",
  catalog: "Catalogue",
  direct: "API / direct",
};

function PriceTrendChart({ entries }: { entries: PriceHistoryEntry[] }) {
  // Build chronological series (oldest -> newest) of confirmed selling prices
  const points = React.useMemo(() => {
    return [...entries]
      .reverse()
      .filter((e) => e.newPrice !== null)
      .map((e) => ({
        id: e.id,
        price: e.newPrice as number,
        label: formatIstTimestamp(e.createdAt),
      }));
  }, [entries]);

  const firstPoint = points[0];
  const lastPoint = points[points.length - 1];
  if (!firstPoint || !lastPoint || points.length < 2) return null;

  const width = 560;
  const height = 148;
  const padX = 36;
  const padY = 20;
  const prices = points.map((p) => p.price);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const span = Math.max(maxPrice - minPrice, 1);

  const coords = points.map((pt, idx) => {
    const x =
      padX + (idx / Math.max(points.length - 1, 1)) * (width - padX * 2);
    const y =
      height - padY - ((pt.price - minPrice) / span) * (height - padY * 2);
    return { ...pt, x, y };
  });

  const polylinePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");

  return (
    <div className="rounded-lg border border-border bg-secondary/25 p-3">
      <div className="mb-2 flex items-center justify-between text-xs">
        <span className="font-medium text-foreground">
          Selling price trend ({points.length} recorded points)
        </span>
        <span className="font-mono text-[11px] text-muted-foreground">
          Range: {formatInrExact(minPrice)} – {formatInrExact(maxPrice)}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Price trend from ${formatInrExact(firstPoint.price)} to ${formatInrExact(lastPoint.price)}`}
        className="h-36 w-full overflow-visible"
      >
        {/* Horizontal reference lines */}
        <line
          x1={padX}
          y1={padY}
          x2={width - padX}
          y2={padY}
          stroke="currentColor"
          strokeOpacity="0.14"
          strokeDasharray="3 3"
        />
        <line
          x1={padX}
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          stroke="currentColor"
          strokeOpacity="0.14"
          strokeDasharray="3 3"
        />

        {/* Line path */}
        <polyline
          fill="none"
          stroke="var(--primary)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polylinePoints}
        />

        {/* Data markers */}
        {coords.map((pt) => (
          <g key={pt.id}>
            <circle
              cx={pt.x}
              cy={pt.y}
              r="4"
              fill="var(--card)"
              stroke="var(--primary)"
              strokeWidth="2"
            >
              <title>
                {formatInrExact(pt.price)} · {pt.label}
              </title>
            </circle>
          </g>
        ))}

        {/* Min / Max labels */}
        <text
          x={padX - 6}
          y={padY + 4}
          textAnchor="end"
          className="fill-muted-foreground font-mono text-[10px]"
        >
          {formatInrExact(maxPrice)}
        </text>
        <text
          x={padX - 6}
          y={height - padY + 4}
          textAnchor="end"
          className="fill-muted-foreground font-mono text-[10px]"
        >
          {formatInrExact(minPrice)}
        </text>
      </svg>
    </div>
  );
}

export function PriceHistoryDialog({
  open,
  onOpenChange,
  shopId,
  item,
}: PriceHistoryDialogProps) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [entries, setEntries] = React.useState<PriceHistoryEntry[]>([]);

  React.useEffect(() => {
    if (!open || !item) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setEntries([]);

    fetchItemPriceHistoryAction(shopId, item.id)
      .then((res) => {
        if (cancelled) return;
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setEntries(res.entries);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load price history.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, shopId, item]);

  if (!item) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-heading text-lg">
            <History className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Price History — {item.name}</span>
          </DialogTitle>
          <DialogDescription className="flex items-center gap-1.5 text-xs">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Append-only audit trail private to assigned shopkeepers and active
              administrators. Never exposed publicly.
            </span>
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="space-y-2 py-6">
            <div className="h-10 animate-pulse rounded-lg bg-muted" />
            <div className="h-16 animate-pulse rounded-lg bg-muted" />
            <div className="h-16 animate-pulse rounded-lg bg-muted" />
          </div>
        ) : error ? (
          <div
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-xs text-destructive"
          >
            {error}
          </div>
        ) : entries.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-secondary/25 px-4 py-8 text-center text-sm text-muted-foreground">
            No price changes have been recorded for this item yet. Any future
            price, discount, or unit edit will appear here automatically.
          </div>
        ) : (
          <div className="space-y-4">
            <PriceTrendChart entries={entries} />

            <div className="space-y-2.5">
              {entries.map((entry) => {
                const delta = computePriceDelta(
                  entry.previousPrice,
                  entry.newPrice
                );
                return (
                  <div
                    key={entry.id}
                    className="rounded-lg border border-border bg-card p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="text-[10px]">
                          {SOURCE_LABELS[entry.changeSource]}
                        </Badge>
                        {delta.direction === "up" && delta.rupeeDiff !== null && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-accent/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-accent">
                            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                            +{formatInrExact(delta.rupeeDiff)}
                            {delta.percentDiff !== null
                              ? ` (+${delta.percentDiff}%)`
                              : ""}
                          </span>
                        )}
                        {delta.direction === "down" && delta.rupeeDiff !== null && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-status-open-bg px-2 py-0.5 font-mono text-[11px] font-semibold text-status-open">
                            <ArrowDownRight className="h-3 w-3" aria-hidden="true" />
                            −{formatInrExact(Math.abs(delta.rupeeDiff))}
                            {delta.percentDiff !== null
                              ? ` (${delta.percentDiff}%)`
                              : ""}
                          </span>
                        )}
                        {delta.direction === "set" && (
                          <Badge variant="secondary" className="text-[10px]">
                            Price set
                          </Badge>
                        )}
                        {delta.direction === "cleared" && (
                          <Badge variant="secondary" className="text-[10px]">
                            Set to enquiry
                          </Badge>
                        )}
                        {delta.direction === "same" && (
                          <span className="inline-flex items-center gap-0.5 text-[11px] text-muted-foreground">
                            <Minus className="h-3 w-3" aria-hidden="true" />
                            Discount / unit updated
                          </span>
                        )}
                      </div>

                      <span className="font-mono text-[11px] text-muted-foreground">
                        {formatIstTimestamp(entry.createdAt)} IST
                      </span>
                    </div>

                    <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                      <div className="rounded-md bg-secondary/35 px-2.5 py-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Previous
                        </p>
                        <p className="mt-0.5 font-mono text-xs text-foreground">
                          {entry.previousPrice === null
                            ? "Price on enquiry"
                            : formatInrExact(entry.previousPrice)}
                          {entry.previousDiscountedPrice !== null &&
                          entry.previousRegularPrice !== null
                            ? ` (was ${formatInrExact(entry.previousRegularPrice)})`
                            : ""}
                          {entry.previousUnit ? ` / ${entry.previousUnit}` : ""}
                        </p>
                      </div>
                      <div className="rounded-md bg-secondary/35 px-2.5 py-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Updated
                        </p>
                        <p className="mt-0.5 font-mono text-xs font-semibold text-foreground">
                          {entry.newPrice === null
                            ? "Price on enquiry"
                            : formatInrExact(entry.newPrice)}
                          {entry.newDiscountedPrice !== null &&
                          entry.newRegularPrice !== null
                            ? ` (reg ${formatInrExact(entry.newRegularPrice)})`
                            : ""}
                          {entry.newUnit ? ` / ${entry.newUnit}` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span>Editor: {entry.actorName}</span>
                      {entry.reason && (
                        <span className="italic text-foreground/80">
                          Reason: &ldquo;{entry.reason}&rdquo;
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
