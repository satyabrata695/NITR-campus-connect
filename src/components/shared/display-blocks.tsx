import { MapPin, Star } from "lucide-react";
import { cn } from "@/lib/utils";

function formatMoney(amount: number, currency = "INR"): string {
  const hasDecimals = Math.abs(amount % 1) > 0.0001;
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currency.toUpperCase(),
      minimumFractionDigits: hasDecimals ? 2 : 0,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency.toUpperCase()} ${amount.toFixed(hasDecimals ? 2 : 0)}`;
  }
}

export function PriceDisplay({
  amount,
  originalAmount,
  currency = "INR",
  unit,
  enquiryLabel = "Price on enquiry",
  showSavings = false,
  size = "md",
  className,
}: {
  amount: number | null;
  originalAmount?: number | null;
  currency?: string;
  unit?: string | null;
  enquiryLabel?: string;
  showSavings?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const sizeClasses =
    size === "sm"
      ? "text-xs"
      : size === "lg"
        ? "text-lg"
        : "text-sm";

  if (amount === null || !Number.isFinite(amount)) {
    return (
      <span
        className={cn(
          "inline-flex items-baseline font-sans font-medium text-muted-foreground",
          sizeClasses,
          className
        )}
      >
        {enquiryLabel}
      </span>
    );
  }

  const formatted = formatMoney(amount, currency);
  const hasValidDiscount =
    originalAmount !== null &&
    originalAmount !== undefined &&
    Number.isFinite(originalAmount) &&
    amount > 0 &&
    originalAmount > amount;

  const formattedOriginal = hasValidDiscount
    ? formatMoney(originalAmount, currency)
    : null;

  const savingsPaise = hasValidDiscount
    ? Math.round(originalAmount * 100) - Math.round(amount * 100)
    : 0;
  const savingsLabel =
    showSavings && hasValidDiscount && savingsPaise > 0
      ? `Save ${formatMoney(savingsPaise / 100, currency)} · ${Math.max(
          1,
          Math.round((savingsPaise / Math.round(originalAmount * 100)) * 100)
        )}% off`
      : null;

  const isFree = amount === 0 && !hasValidDiscount;

  return (
    <span
      className={cn(
        "inline-flex flex-wrap items-baseline gap-1.5 font-mono font-semibold tabular-nums text-foreground",
        sizeClasses,
        className
      )}
    >
      <span>{formatted}</span>
      {isFree ? (
        <span className="rounded-full bg-secondary px-2 py-0.5 font-sans text-[11px] font-medium text-secondary-foreground">
          Free
        </span>
      ) : null}
      {formattedOriginal ? (
        <span className="text-xs font-normal text-muted-foreground line-through">
          {formattedOriginal}
        </span>
      ) : null}
      {unit ? (
        <span className="font-sans text-xs font-normal text-muted-foreground">
          / {unit}
        </span>
      ) : null}
      {savingsLabel ? (
        <span className="rounded-full border border-status-open-border bg-status-open-bg px-2 py-0.5 font-sans text-[11px] font-medium text-status-open">
          {savingsLabel}
        </span>
      ) : null}
    </span>
  );
}

export function RatingDisplay({
  rating,
  reviewCount,
  className,
}: {
  rating: number;
  reviewCount?: number;
  className?: string;
}) {
  return (
    <span
      aria-label={
        reviewCount !== undefined
          ? `Rated ${rating.toFixed(1)} out of 5 from ${reviewCount} reviews`
          : `Rated ${rating.toFixed(1)} out of 5`
      }
      className={cn(
        "inline-flex items-center gap-1 text-xs font-medium text-foreground tabular-nums",
        className
      )}
    >
      <Star
        className="h-3.5 w-3.5 fill-accent text-accent shrink-0"
        aria-hidden="true"
      />
      <span>{rating.toFixed(1)}</span>
      {reviewCount !== undefined ? (
        <span className="text-muted-foreground">({reviewCount})</span>
      ) : null}
    </span>
  );
}

export function LocationBlock({
  landmark,
  area,
  note,
  className,
}: {
  landmark: string;
  area?: string;
  note?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start gap-2.5 text-sm", className)}>
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-secondary text-primary">
        <MapPin className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="font-medium leading-snug text-foreground">{landmark}</p>
        {area ? (
          <p className="text-xs text-muted-foreground">{area}</p>
        ) : null}
        {note ? (
          <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>
        ) : null}
      </div>
    </div>
  );
}
