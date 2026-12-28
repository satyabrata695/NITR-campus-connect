"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  HelpCircle,
  Info,
  Loader2,
  PauseCircle,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { AvailabilityWorkspaceItem } from "../lib/availability-server";
import {
  AVAILABILITY_MESSAGE_MAX_LENGTH,
  AVAILABILITY_MESSAGE_PRESETS,
  resolveExpectedRestockIso,
  type PrimaryAvailabilityState,
} from "../lib/availability-validation";
import { updateItemAvailabilityAction } from "../availability-actions";

interface ItemAvailabilityDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shopId: string;
  actorMode: "shopkeeper" | "admin";
  item: AvailabilityWorkspaceItem | null;
  todayIso: string;
  restockHeading: string;
}

function toIstDateTimeParts(iso: string | null): { date: string; time: string } {
  if (!iso) return { date: "", time: "" };
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return { date: "", time: "" };
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(parsed);
  const get = (t: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === t)?.value ?? "";
  const rawHour = get("hour");
  const hh = rawHour === "24" ? "00" : rawHour;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${hh}:${get("minute")}`,
  };
}

export function ItemAvailabilityDialog({
  open,
  onOpenChange,
  shopId,
  actorMode,
  item,
  todayIso,
  restockHeading,
}: ItemAvailabilityDialogProps) {
  const router = useRouter();
  const [status, setStatus] = React.useState<PrimaryAvailabilityState>("available");
  const [message, setMessage] = React.useState("");
  const [restockDate, setRestockDate] = React.useState("");
  const [restockTime, setRestockTime] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();
  const inFlightRef = React.useRef(false);

  React.useEffect(() => {
    if (!open || !item) return;
    const mapped: PrimaryAvailabilityState =
      item.availabilityStatus === "low_stock"
        ? "temporarily_unavailable"
        : item.availabilityStatus;
    setStatus(mapped);
    setMessage(item.availabilityMessage ?? "");
    const parts = toIstDateTimeParts(item.expectedRestockAt);
    setRestockDate(parts.date);
    setRestockTime(parts.time);
    setError(null);
  }, [open, item]);

  const showRestockAndMessage =
    status === "out_of_stock" || status === "temporarily_unavailable";

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!item || inFlightRef.current) return;
    setError(null);

    let restockIso: string | null = null;
    if (showRestockAndMessage) {
      const resolved = resolveExpectedRestockIso({
        dateIso: restockDate,
        timeStr: restockTime,
      });
      if (!resolved.ok) {
        setError(resolved.error);
        return;
      }
      restockIso = resolved.iso;
    }

    inFlightRef.current = true;
    startTransition(async () => {
      try {
        const res = await updateItemAvailabilityAction({
          shopId,
          itemId: item.id,
          status,
          availabilityMessage:
            status === "unknown" ? null : message.trim() || null,
          expectedRestockAtIso: restockIso,
          changeSource: actorMode === "admin" ? "admin" : "workspace",
          expectedUpdatedAt: item.updatedAt,
          checkConcurrency: true,
        });
        if (!res.ok) {
          setError(res.error ?? "Unable to update item availability.");
          return;
        }
        toast.success(res.message ?? "Item availability updated.");
        onOpenChange(false);
        router.refresh();
      } finally {
        inFlightRef.current = false;
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !isPending && onOpenChange(o)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-lg">
            Availability details — {item?.name}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Update availability status, optional expected restocking time (IST),
            and a short public message. Price and item description are preserved.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Status selector */}
          <fieldset className="space-y-2" disabled={isPending}>
            <legend className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Availability state
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  {
                    value: "available" as const,
                    label: "Available",
                    icon: CheckCircle2,
                    active:
                      "border-status-open bg-status-open-bg text-status-open ring-2 ring-status-open/20",
                  },
                  {
                    value: "out_of_stock" as const,
                    label: "Sold out",
                    icon: XCircle,
                    active:
                      "border-status-closed bg-status-closed-bg text-status-closed ring-2 ring-status-closed/20",
                  },
                  {
                    value: "temporarily_unavailable" as const,
                    label: "Temp. unavailable",
                    icon: PauseCircle,
                    active:
                      "border-status-unavailable bg-status-unavailable-bg text-status-unavailable ring-2 ring-status-unavailable/20",
                  },
                  {
                    value: "unknown" as const,
                    label: "Unknown",
                    icon: HelpCircle,
                    active:
                      "border-primary bg-secondary text-foreground ring-2 ring-primary/20",
                  },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = status === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setStatus(opt.value);
                      setError(null);
                    }}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition-colors",
                      active
                        ? opt.active
                        : "border-border bg-background text-foreground hover:bg-secondary/40"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Optional Expected Restock Date & Time */}
          {showRestockAndMessage && (
            <div className="space-y-2.5 rounded-lg border border-border bg-secondary/25 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <Label className="flex items-center gap-1.5 text-xs font-semibold">
                  <CalendarClock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  <span>{restockHeading} (optional)</span>
                </Label>
                {(restockDate || restockTime) && (
                  <button
                    type="button"
                    onClick={() => {
                      setRestockDate("");
                      setRestockTime("");
                    }}
                    className="cursor-pointer text-[11px] font-medium text-muted-foreground hover:text-foreground"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <Label htmlFor="item-restock-date" className="text-[11px]">
                    Date (IST)
                  </Label>
                  <Input
                    id="item-restock-date"
                    type="date"
                    min={todayIso}
                    value={restockDate}
                    disabled={isPending}
                    onChange={(e) => setRestockDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="item-restock-time" className="text-[11px]">
                    Time (IST)
                  </Label>
                  <Input
                    id="item-restock-time"
                    type="time"
                    value={restockTime}
                    disabled={isPending}
                    onChange={(e) => setRestockTime(e.target.value)}
                  />
                </div>
              </div>

              <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Shown to students as an estimate only. The item will{" "}
                  <strong className="font-medium text-foreground">not</strong>{" "}
                  switch back to Available automatically until you confirm it.
                </span>
              </p>
            </div>
          )}

          {/* Optional Public Availability Message */}
          {status !== "unknown" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label
                  htmlFor="item-availability-message"
                  className="text-xs font-semibold"
                >
                  Public availability note (optional)
                </Label>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {message.length}/{AVAILABILITY_MESSAGE_MAX_LENGTH}
                </span>
              </div>
              <div className="relative">
                <Input
                  id="item-availability-message"
                  type="text"
                  maxLength={AVAILABILITY_MESSAGE_MAX_LENGTH}
                  value={message}
                  disabled={isPending}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="e.g., Available again after 5 PM"
                  className="pr-8"
                />
                {message && (
                  <button
                    type="button"
                    onClick={() => setMessage("")}
                    aria-label="Clear availability note"
                    className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-1 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {AVAILABILITY_MESSAGE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={isPending}
                    onClick={() => setMessage(preset)}
                    className="cursor-pointer rounded-full border border-border bg-secondary/45 px-2.5 py-1 text-[11px] text-foreground transition-colors hover:border-primary/40 hover:bg-secondary"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <DialogFooter className="gap-2">
            <DialogClose asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isPending}
              >
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" size="sm" disabled={isPending}>
              {isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Saving...</span>
                </>
              ) : (
                "Save availability"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
