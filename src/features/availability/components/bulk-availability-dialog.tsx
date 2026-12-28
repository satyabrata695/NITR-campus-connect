"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CalendarClock,
  Info,
  Loader2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
import type { AvailabilityWorkspaceItem } from "../lib/availability-server";
import {
  AVAILABILITY_MESSAGE_MAX_LENGTH,
  AVAILABILITY_MESSAGE_PRESETS,
  formatAvailabilityStateLabel,
  resolveExpectedRestockIso,
  type PrimaryAvailabilityState,
} from "../lib/availability-validation";
import { bulkUpdateItemsAvailabilityAction } from "../availability-actions";

interface BulkAvailabilityDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shopId: string;
  actorMode: "shopkeeper" | "admin";
  selectedItems: AvailabilityWorkspaceItem[];
  targetStatus: PrimaryAvailabilityState;
  todayIso: string;
  onApplied: () => void;
}

export function BulkAvailabilityDialog({
  open,
  onOpenChange,
  shopId,
  actorMode,
  selectedItems,
  targetStatus,
  todayIso,
  onApplied,
}: BulkAvailabilityDialogProps) {
  const router = useRouter();
  const [message, setMessage] = React.useState("");
  const [restockDate, setRestockDate] = React.useState("");
  const [restockTime, setRestockTime] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();
  const inFlightRef = React.useRef(false);

  React.useEffect(() => {
    if (!open) return;
    setMessage("");
    setRestockDate("");
    setRestockTime("");
    setError(null);
  }, [open, targetStatus]);

  const showRestock =
    targetStatus === "out_of_stock" ||
    targetStatus === "temporarily_unavailable";

  function handleConfirm(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (inFlightRef.current || selectedItems.length === 0) return;
    setError(null);

    let restockIso: string | null = null;
    if (showRestock) {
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
        const res = await bulkUpdateItemsAvailabilityAction({
          shopId,
          items: selectedItems.map((it) => ({
            itemId: it.id,
            expectedUpdatedAt: it.updatedAt,
          })),
          status: targetStatus,
          availabilityMessage:
            targetStatus === "unknown" ? null : message.trim() || null,
          expectedRestockAtIso: restockIso,
          changeSource: actorMode === "admin" ? "admin" : "bulk",
        });
        if (!res.ok) {
          setError(res.error ?? "Bulk availability update failed.");
          return;
        }
        toast.success(
          res.message ?? `Updated ${selectedItems.length} items atomically.`
        );
        onApplied();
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
            Confirm bulk availability update
          </DialogTitle>
          <DialogDescription className="text-xs">
            Update{" "}
            <strong className="font-semibold text-foreground">
              {selectedItems.length}{" "}
              {selectedItems.length === 1 ? "item" : "items"}
            </strong>{" "}
            to{" "}
            <strong className="font-semibold text-foreground">
              {formatAvailabilityStateLabel(targetStatus)}
            </strong>{" "}
            in a single atomic database transaction. If any item changed
            concurrently or is invalid, no items are updated.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleConfirm} className="space-y-4">
          {/* Affected items preview */}
          <div className="space-y-1.5 rounded-lg border border-border bg-secondary/25 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Affected items ({selectedItems.length})
            </p>
            <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
              {selectedItems.slice(0, 20).map((it) => (
                <Badge key={it.id} variant="outline" className="text-[11px]">
                  {it.name}
                  {it.lifecycleState === "draft" ? " (Draft)" : ""}
                </Badge>
              ))}
              {selectedItems.length > 20 && (
                <Badge variant="secondary" className="text-[11px]">
                  +{selectedItems.length - 20} more
                </Badge>
              )}
            </div>
          </div>

          {showRestock && (
            <div className="space-y-2 rounded-lg border border-border bg-secondary/25 p-3">
              <Label className="flex items-center gap-1.5 text-xs font-semibold">
                <CalendarClock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>Expected restock date &amp; time in IST (optional)</span>
              </Label>
              <div className="grid grid-cols-2 gap-2.5">
                <Input
                  type="date"
                  min={todayIso}
                  aria-label="Bulk expected restock date"
                  value={restockDate}
                  disabled={isPending}
                  onChange={(e) => setRestockDate(e.target.value)}
                />
                <Input
                  type="time"
                  aria-label="Bulk expected restock time"
                  value={restockTime}
                  disabled={isPending}
                  onChange={(e) => setRestockTime(e.target.value)}
                />
              </div>
              <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Restock times are informational only and never auto-confirm
                  items as available.
                </span>
              </p>
            </div>
          )}

          {targetStatus !== "unknown" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label
                  htmlFor="bulk-availability-message"
                  className="text-xs font-semibold"
                >
                  Optional public message for all selected items
                </Label>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {message.length}/{AVAILABILITY_MESSAGE_MAX_LENGTH}
                </span>
              </div>
              <div className="relative">
                <Input
                  id="bulk-availability-message"
                  type="text"
                  maxLength={AVAILABILITY_MESSAGE_MAX_LENGTH}
                  value={message}
                  disabled={isPending}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="e.g., Sold out for today"
                  className="pr-8"
                />
                {message && (
                  <button
                    type="button"
                    onClick={() => setMessage("")}
                    aria-label="Clear bulk availability message"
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
                  <span>Updating {selectedItems.length} items...</span>
                </>
              ) : (
                `Confirm update (${selectedItems.length} ${selectedItems.length === 1 ? "item" : "items"})`
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
