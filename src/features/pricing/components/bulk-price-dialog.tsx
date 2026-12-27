"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Layers,
  RefreshCw,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { bulkUpdatePricesAction } from "../pricing-actions";
import {
  BULK_OPERATION_META,
  BULK_PRICE_OPERATIONS,
  computeBulkPreview,
  formatInrExact,
  type BulkPriceOperation,
} from "../lib/pricing-validation";
import type { PricingWorkspaceItem } from "../lib/pricing-server";

interface BulkPriceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shopId: string;
  selectedItems: PricingWorkspaceItem[];
  onApplied: (message: string) => void;
}

export function BulkPriceDialog({
  open,
  onOpenChange,
  shopId,
  selectedItems,
  onApplied,
}: BulkPriceDialogProps) {
  const router = useRouter();
  const [step, setStep] = React.useState<"configure" | "preview">("configure");
  const [operation, setOperation] =
    React.useState<BulkPriceOperation>("increase_fixed");
  const [amountRaw, setAmountRaw] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [confirmed, setConfirmed] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [conflict, setConflict] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setStep("configure");
    setOperation("increase_fixed");
    setAmountRaw("");
    setReason("");
    setConfirmed(false);
    setError(null);
    setConflict(false);
  }, [open]);

  const preview = React.useMemo(
    () => computeBulkPreview(selectedItems, operation, amountRaw),
    [selectedItems, operation, amountRaw]
  );

  const opMeta = BULK_OPERATION_META[operation];

  async function handleConfirmApply() {
    if (!preview.canApply || !confirmed || submitting) return;
    setSubmitting(true);
    setError(null);
    setConflict(false);

    try {
      const res = await bulkUpdatePricesAction({
        shopId,
        operation,
        amountRaw: amountRaw.trim(),
        reason: reason.trim() || undefined,
        items: selectedItems.map((it) => ({
          itemId: it.id,
          expectedUpdatedAt: it.updatedAt,
        })),
      });

      if (!res.ok) {
        setError(res.error ?? "Bulk update rolled back due to an error.");
        setConflict(Boolean(res.conflict));
        return;
      }

      router.refresh();
      onApplied(
        res.message ??
          `Updated prices for ${selectedItems.length} items atomically.`
      );
      onOpenChange(false);
    } catch {
      setError("Network error while applying bulk update. No prices were changed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-heading text-lg">
            <Layers className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>
              Bulk Price Update ({selectedItems.length}{" "}
              {selectedItems.length === 1 ? "item" : "items"} selected)
            </span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            {step === "configure"
              ? "Choose how to adjust the selected items, then preview every resulting price before confirming."
              : "Review every proposed price below. Bulk updates run atomically — if any item fails validation or concurrency checks, the entire batch rolls back."}
          </DialogDescription>
        </DialogHeader>

        {error && (
          <div
            role="alert"
            className="flex flex-col gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
            {conflict && (
              <div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() => {
                    router.refresh();
                    onOpenChange(false);
                  }}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Refresh workspace prices</span>
                </Button>
              </div>
            )}
          </div>
        )}

        {step === "configure" ? (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label className="text-sm">Adjustment type</Label>
              <div className="grid gap-2 sm:grid-cols-2">
                {BULK_PRICE_OPERATIONS.map((op) => {
                  const meta = BULK_OPERATION_META[op];
                  const active = operation === op;
                  return (
                    <button
                      key={op}
                      type="button"
                      onClick={() => {
                        setOperation(op);
                        setError(null);
                      }}
                      className={`cursor-pointer rounded-lg border p-3 text-left transition-colors ${
                        active
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border bg-card text-foreground hover:border-primary/40"
                      }`}
                    >
                      <p className="text-sm font-semibold">{meta.label}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {meta.helperText}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="bulk-amount-input" className="text-sm">
                  {opMeta.amountLabel}
                </Label>
                <div className="relative">
                  <Input
                    id="bulk-amount-input"
                    type="text"
                    inputMode="decimal"
                    value={amountRaw}
                    onChange={(e) => {
                      setAmountRaw(e.target.value);
                      setError(null);
                    }}
                    placeholder={opMeta.amountSuffix === "%" ? "e.g. 10" : "e.g. 5"}
                    className="pr-10 font-mono"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 font-mono text-xs text-muted-foreground">
                    {opMeta.amountSuffix}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bulk-reason-input" className="text-sm">
                  Internal reason (optional)
                </Label>
                <Input
                  id="bulk-reason-input"
                  type="text"
                  maxLength={240}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Milk & grain cost revision"
                />
              </div>
            </div>

            {amountRaw.trim().length > 0 && preview.operationError && (
              <p className="text-xs text-destructive">{preview.operationError}</p>
            )}

            <DialogFooter className="gap-2 sm:justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={
                  selectedItems.length === 0 ||
                  amountRaw.trim().length === 0 ||
                  Boolean(preview.operationError)
                }
                onClick={() => {
                  setConfirmed(false);
                  setStep("preview");
                }}
              >
                <span>Preview {selectedItems.length} changes</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Preview summary strip */}
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-secondary/35 px-3.5 py-2.5 text-xs">
              <Badge variant="outline">
                Affected items: {preview.affectedCount}
              </Badge>
              <Badge variant="success">Valid: {preview.validCount}</Badge>
              {preview.invalidCount > 0 && (
                <Badge variant="destructive">
                  Invalid: {preview.invalidCount}
                </Badge>
              )}
              {preview.clearsDiscountCount > 0 && (
                <Badge variant="warning">
                  Clears discount on {preview.clearsDiscountCount}{" "}
                  {preview.clearsDiscountCount === 1 ? "item" : "items"}
                </Badge>
              )}
            </div>

            {preview.invalidCount > 0 && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {preview.invalidCount}{" "}
                  {preview.invalidCount === 1 ? "item has" : "items have"}{" "}
                  validation errors below. Adjust the amount or deselect invalid
                  items before applying.
                </span>
              </div>
            )}

            {/* Preview table */}
            <div className="max-h-72 overflow-auto rounded-lg border border-border">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-border bg-secondary/75 text-[11px] uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Item</th>
                    <th className="px-3 py-2 text-right font-semibold">Current</th>
                    <th className="px-3 py-2 text-right font-semibold">Proposed</th>
                    <th className="px-3 py-2 text-right font-semibold">Diff (₹)</th>
                    <th className="px-3 py-2 text-right font-semibold">Diff (%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border bg-card">
                  {preview.rows.map((row) => (
                    <tr
                      key={row.itemId}
                      className={row.valid ? "" : "bg-destructive/5"}
                    >
                      <td className="px-3 py-2">
                        <p className="font-medium text-foreground">{row.name}</p>
                        {row.error && (
                          <p className="text-[11px] text-destructive">
                            {row.error}
                          </p>
                        )}
                        {row.valid && row.clearsDiscount && (
                          <p className="text-[11px] text-warning">
                            Active discount will be cleared
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-muted-foreground">
                        {row.currentPrice === null
                          ? "Enquiry"
                          : formatInrExact(row.currentPrice)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold text-foreground">
                        {row.proposedPrice === null
                          ? "—"
                          : formatInrExact(row.proposedPrice)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono">
                        {row.rupeeDiff === null ? (
                          <span className="text-muted-foreground">—</span>
                        ) : (
                          <span
                            className={
                              row.rupeeDiff > 0
                                ? "text-accent"
                                : row.rupeeDiff < 0
                                  ? "text-status-open"
                                  : "text-muted-foreground"
                            }
                          >
                            {row.rupeeDiff > 0 ? "+" : row.rupeeDiff < 0 ? "−" : ""}
                            {formatInrExact(Math.abs(row.rupeeDiff))}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-muted-foreground">
                        {row.percentDiff === null
                          ? "—"
                          : `${row.percentDiff > 0 ? "+" : ""}${row.percentDiff}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {preview.canApply && (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-secondary/25 p-3 text-xs">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-primary"
                />
                <span className="text-foreground">
                  I have reviewed all{" "}
                  <strong>{preview.affectedCount}</strong> proposed prices and
                  confirm applying this atomic bulk update now.
                </span>
              </label>
            )}

            <DialogFooter className="gap-2 sm:justify-between">
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={() => setStep("configure")}
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Back to edit</span>
              </Button>
              <Button
                type="button"
                disabled={!preview.canApply || !confirmed || submitting}
                onClick={handleConfirmApply}
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>
                  {submitting
                    ? "Applying update..."
                    : `Confirm & update ${preview.affectedCount} ${
                        preview.affectedCount === 1 ? "item" : "items"
                      }`}
                </span>
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
