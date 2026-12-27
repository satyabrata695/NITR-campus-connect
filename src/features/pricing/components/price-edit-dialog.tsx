"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Percent, RefreshCw, Tag, X } from "lucide-react";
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
import { Switch } from "@/components/ui/switch";
import type { Enums } from "@/types/database.generated";
import { updateItemPriceAction } from "../pricing-actions";
import {
  computeDiscountMetrics,
  formatInrExact,
  fromPaise,
  parseOptionalInr,
  toPaise,
  UNIT_SUGGESTIONS,
} from "../lib/pricing-validation";
import type { PricingWorkspaceItem } from "../lib/pricing-server";

interface PriceEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shopId: string;
  catalogMode: Enums<"catalog_mode">;
  item: PricingWorkspaceItem | null;
  onSaved: (message: string) => void;
}

function toInputString(n: number | null): string {
  if (n === null || n === undefined) return "";
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

export function PriceEditDialog({
  open,
  onOpenChange,
  shopId,
  catalogMode,
  item,
  onSaved,
}: PriceEditDialogProps) {
  const router = useRouter();
  const [priceOnEnquiry, setPriceOnEnquiry] = React.useState(false);
  const [regularPrice, setRegularPrice] = React.useState("");
  const [discountedPrice, setDiscountedPrice] = React.useState("");
  const [unit, setUnit] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [conflict, setConflict] = React.useState(false);

  const initialSnapshotRef = React.useRef("");

  React.useEffect(() => {
    if (!open || !item) return;
    const isEnquiry = item.price === null;
    const initReg =
      item.originalPrice !== null
        ? toInputString(item.originalPrice)
        : toInputString(item.price);
    const initDisc =
      item.originalPrice !== null ? toInputString(item.price) : "";
    const initUnit = item.unit ?? "";

    setPriceOnEnquiry(isEnquiry);
    setRegularPrice(initReg);
    setDiscountedPrice(initDisc);
    setUnit(initUnit);
    setReason("");
    setError(null);
    setConflict(false);

    initialSnapshotRef.current = JSON.stringify({
      priceOnEnquiry: isEnquiry,
      regularPrice: initReg,
      discountedPrice: initDisc,
      unit: initUnit,
      reason: "",
    });
  }, [open, item]);

  const isDirty = React.useMemo(() => {
    if (!item) return false;
    return (
      JSON.stringify({
        priceOnEnquiry,
        regularPrice,
        discountedPrice,
        unit,
        reason,
      }) !== initialSnapshotRef.current
    );
  }, [item, priceOnEnquiry, regularPrice, discountedPrice, unit, reason]);

  const parsedReg = React.useMemo(
    () => (priceOnEnquiry ? { ok: true as const, value: null } : parseOptionalInr(regularPrice, "Regular price")),
    [priceOnEnquiry, regularPrice]
  );

  const parsedDisc = React.useMemo(
    () => (priceOnEnquiry ? { ok: true as const, value: null } : parseOptionalInr(discountedPrice, "Discounted price")),
    [priceOnEnquiry, discountedPrice]
  );

  const discountMetrics = React.useMemo(() => {
    if (priceOnEnquiry || !parsedReg.ok || !parsedDisc.ok) return null;
    return computeDiscountMetrics(parsedReg.value, parsedDisc.value);
  }, [priceOnEnquiry, parsedReg, parsedDisc]);

  const inlineDiscountError = React.useMemo(() => {
    if (priceOnEnquiry) return null;
    if (!parsedReg.ok) return parsedReg.error;
    if (!parsedDisc.ok) return parsedDisc.error;
    if (parsedDisc.value !== null) {
      if (parsedReg.value === null) {
        return "Enter a regular price before adding a discount.";
      }
      if (parsedDisc.value <= 0) {
        return "Discounted price must be greater than ₹0. Use Regular Price = 0 for free items.";
      }
      if (parsedDisc.value >= parsedReg.value) {
        return "Discounted price must be strictly lower than the regular price.";
      }
    }
    return null;
  }, [priceOnEnquiry, parsedReg, parsedDisc]);

  function handleAttemptClose(nextOpen: boolean) {
    if (!nextOpen && isDirty && !submitting) {
      const confirmed = window.confirm(
        "You have unsaved price changes. Discard them and close?"
      );
      if (!confirmed) return;
    }
    onOpenChange(nextOpen);
  }

  function nudgeRegularPrice(deltaInr: number) {
    setPriceOnEnquiry(false);
    const current = parsedReg.ok && parsedReg.value !== null ? parsedReg.value : 0;
    const next = Math.max(0, fromPaise(toPaise(current) + toPaise(deltaInr)));
    setRegularPrice(toInputString(next));
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!item || submitting) return;
    if (inlineDiscountError) {
      setError(inlineDiscountError);
      return;
    }

    setSubmitting(true);
    setError(null);
    setConflict(false);

    const fd = new FormData();
    fd.set("shopId", shopId);
    fd.set("itemId", item.id);
    fd.set("priceOnEnquiry", priceOnEnquiry ? "true" : "false");
    fd.set("regularPrice", priceOnEnquiry ? "" : regularPrice.trim());
    fd.set("discountedPrice", priceOnEnquiry ? "" : discountedPrice.trim());
    fd.set("unit", unit.trim());
    fd.set("reason", reason.trim());
    fd.set("expectedUpdatedAt", item.updatedAt);

    try {
      const res = await updateItemPriceAction(fd);
      if (!res.ok) {
        setError(res.error ?? "Could not update item price.");
        setConflict(Boolean(res.conflict));
        return;
      }
      router.refresh();
      onSaved(res.message ?? "Price updated.");
      onOpenChange(false);
    } catch {
      setError("Network error while saving price. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!item) return null;

  const suggestions = UNIT_SUGGESTIONS[catalogMode] ?? UNIT_SUGGESTIONS.products;

  return (
    <Dialog open={open} onOpenChange={handleAttemptClose}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-heading text-lg">
            <Tag className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Edit Price — {item.name}</span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Category: {item.categoryName}. All price changes are recorded
            automatically in private price history.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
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
                    <span>Refresh latest prices</span>
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Price on enquiry toggle */}
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary/35 px-3.5 py-2.5">
            <div>
              <Label
                htmlFor="edit-price-enquiry"
                className="cursor-pointer text-sm font-medium"
              >
                Mark as &ldquo;Price on enquiry&rdquo;
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Use when price varies or isn&apos;t confirmed. For free items,
                leave off and enter ₹0.
              </p>
            </div>
            <Switch
              id="edit-price-enquiry"
              checked={priceOnEnquiry}
              onCheckedChange={(checked) => {
                setPriceOnEnquiry(checked);
                setError(null);
              }}
            />
          </div>

          {!priceOnEnquiry && (
            <div className="space-y-4">
              {/* Regular price */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="edit-regular-price" className="text-sm">
                    Regular price (₹ INR)
                  </Label>
                  {parsedReg.ok && parsedReg.value === 0 && (
                    <Badge variant="secondary" className="text-[11px]">
                      Free item (₹0)
                    </Badge>
                  )}
                </div>
                <Input
                  id="edit-regular-price"
                  name="regularPrice"
                  type="text"
                  inputMode="decimal"
                  value={regularPrice}
                  onChange={(e) => {
                    setRegularPrice(e.target.value);
                    setError(null);
                  }}
                  placeholder="e.g. 60 or 45.50"
                  className="font-mono"
                />
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[11px] text-muted-foreground">
                    Quick adjust:
                  </span>
                  {[-10, -5, 5, 10, 20].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() => nudgeRegularPrice(delta)}
                      className="cursor-pointer rounded-md border border-border bg-card px-2 py-0.5 font-mono text-[11px] font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-secondary/60"
                    >
                      {delta > 0 ? `+₹${delta}` : `−₹${Math.abs(delta)}`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional discounted price */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="edit-discounted-price" className="text-sm">
                    Discounted selling price (optional, ₹ INR)
                  </Label>
                  {discountedPrice.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setDiscountedPrice("");
                        setError(null);
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                      <span>Remove discount</span>
                    </button>
                  )}
                </div>
                <Input
                  id="edit-discounted-price"
                  name="discountedPrice"
                  type="text"
                  inputMode="decimal"
                  value={discountedPrice}
                  onChange={(e) => {
                    setDiscountedPrice(e.target.value);
                    setError(null);
                  }}
                  placeholder="Leave blank for no discount"
                  className="font-mono"
                />
                {inlineDiscountError ? (
                  <p className="text-xs text-destructive">
                    {inlineDiscountError}
                  </p>
                ) : discountMetrics ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-status-open-border bg-status-open-bg/60 px-3 py-2 text-xs text-status-open">
                    <Percent className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="font-medium">
                      Students pay {formatInrExact(discountMetrics.discountedPrice)}{" "}
                      instead of{" "}
                      <span className="line-through">
                        {formatInrExact(discountMetrics.originalPrice)}
                      </span>{" "}
                      · Save {formatInrExact(discountMetrics.savingsAmount)} (
                      {discountMetrics.discountPercent}% off)
                    </span>
                  </div>
                ) : (
                  <p className="text-[11px] text-muted-foreground">
                    Must be strictly lower than the regular price and greater
                    than ₹0.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Unit */}
          <div className="space-y-1.5">
            <Label htmlFor="edit-price-unit" className="text-sm">
              Pricing unit (optional)
            </Label>
            <Input
              id="edit-price-unit"
              name="unit"
              type="text"
              maxLength={48}
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="e.g. plate, piece, kg, page, service"
            />
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {suggestions.map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setUnit(u)}
                  className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] transition-colors ${
                    unit.trim().toLowerCase() === u.toLowerCase()
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
                  }`}
                >
                  {u}
                </button>
              ))}
              {unit.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => setUnit("")}
                  className="cursor-pointer rounded-full border border-dashed border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Optional internal reason */}
          <div className="space-y-1.5">
            <Label htmlFor="edit-price-reason" className="text-sm">
              Internal reason for change (optional)
            </Label>
            <Input
              id="edit-price-reason"
              name="reason"
              type="text"
              maxLength={240}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Supplier rate revision, semester offer"
            />
            <p className="text-[11px] text-muted-foreground">
              Stored privately in price history; never shown on public shop pages.
            </p>
          </div>

          <DialogFooter className="gap-2 sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleAttemptClose(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submitting || Boolean(inlineDiscountError)}
            >
              {submitting ? "Saving price..." : "Save price"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
