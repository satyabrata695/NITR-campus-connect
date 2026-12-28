import {
  Activity,
  CheckCircle2,
  Clock,
  HelpCircle,
  PauseCircle,
  Radio,
  Sparkles,
  Star,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type OpeningStatus =
  | "open"
  | "closed"
  | "busy"
  | "temporarily_closed"
  | "temporarily_unavailable"
  | "unknown";

const OPENING_STATUS_CONFIG: Record<
  OpeningStatus,
  {
    label: string;
    classes: string;
    Icon: typeof CheckCircle2;
  }
> = {
  open: {
    label: "Open now",
    classes:
      "border-status-open-border bg-status-open-bg text-status-open",
    Icon: CheckCircle2,
  },
  closed: {
    label: "Closed",
    classes:
      "border-status-closed-border bg-status-closed-bg text-status-closed",
    Icon: Clock,
  },
  busy: {
    label: "Busy now",
    classes:
      "border-status-featured-border bg-status-featured-bg text-status-featured",
    Icon: Activity,
  },
  temporarily_closed: {
    label: "Temporarily unavailable",
    classes:
      "border-status-unavailable-border bg-status-unavailable-bg text-status-unavailable",
    Icon: PauseCircle,
  },
  temporarily_unavailable: {
    label: "Temporarily unavailable",
    classes:
      "border-status-unavailable-border bg-status-unavailable-bg text-status-unavailable",
    Icon: PauseCircle,
  },
  unknown: {
    label: "Hours unknown",
    classes:
      "border-border bg-muted text-muted-foreground",
    Icon: HelpCircle,
  },
};

export function OpeningStatusBadge({
  status,
  label,
  className,
}: {
  status: OpeningStatus;
  label?: string;
  className?: string;
}) {
  const config = OPENING_STATUS_CONFIG[status];
  const Icon = config.Icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        config.classes,
        className
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label ?? config.label}</span>
    </span>
  );
}

export function LiveStatusIndicator({
  label = "Live",
  updatedAt,
  className,
}: {
  label?: string;
  updatedAt?: string;
  className?: string;
}) {
  return (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-status-live-border bg-status-live-bg px-2.5 py-0.5 text-xs font-semibold text-status-live whitespace-nowrap",
        className
      )}
    >
      <span className="relative flex h-2 w-2" aria-hidden="true">
        <span className="animate-live-dot absolute inline-flex h-full w-full rounded-full bg-status-live" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-status-live" />
      </span>
      <Radio className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{label}</span>
      {updatedAt ? (
        <span className="font-normal text-status-live/80">· {updatedAt}</span>
      ) : null}
    </span>
  );
}

export type ItemAvailability =
  | "available"
  | "low_stock"
  | "out_of_stock"
  | "temporarily_unavailable"
  | "unknown"
  | "new"
  | "featured";

const ITEM_AVAILABILITY_CONFIG: Record<
  ItemAvailability,
  {
    label: string;
    classes: string;
    Icon: typeof CheckCircle2;
  }
> = {
  available: {
    label: "Available",
    classes: "border-status-open-border bg-status-open-bg text-status-open",
    Icon: CheckCircle2,
  },
  low_stock: {
    label: "Limited stock",
    classes:
      "border-status-unavailable-border bg-status-unavailable-bg text-status-unavailable",
    Icon: PauseCircle,
  },
  temporarily_unavailable: {
    label: "Temporarily unavailable",
    classes:
      "border-status-unavailable-border bg-status-unavailable-bg text-status-unavailable",
    Icon: PauseCircle,
  },
  out_of_stock: {
    label: "Sold out",
    classes:
      "border-status-closed-border bg-status-closed-bg text-status-closed",
    Icon: XCircle,
  },
  unknown: {
    label: "Availability unknown",
    classes: "border-border bg-muted text-muted-foreground",
    Icon: HelpCircle,
  },
  new: {
    label: "Newly added",
    classes: "border-status-new-border bg-status-new-bg text-status-new",
    Icon: Sparkles,
  },
  featured: {
    label: "Featured",
    classes:
      "border-status-featured-border bg-status-featured-bg text-status-featured",
    Icon: Star,
  },
};

export function ItemAvailabilityBadge({
  state,
  label,
  className,
}: {
  state: ItemAvailability;
  label?: string;
  className?: string;
}) {
  const config = ITEM_AVAILABILITY_CONFIG[state];
  const Icon = config.Icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
        config.classes,
        className
      )}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{label ?? config.label}</span>
    </span>
  );
}
