import { z } from "zod";
import type { Enums } from "@/types/database.generated";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MAX_INR_PRICE = 999999.99;
export const MAX_BULK_ITEMS = 200;

export const BULK_PRICE_OPERATIONS = [
  "set_fixed",
  "increase_fixed",
  "decrease_fixed",
  "increase_percent",
  "decrease_percent",
] as const;

export type BulkPriceOperation = (typeof BULK_PRICE_OPERATIONS)[number];

export const BULK_OPERATION_META: Record<
  BulkPriceOperation,
  {
    label: string;
    shortLabel: string;
    amountLabel: string;
    amountSuffix: string;
    helperText: string;
  }
> = {
  set_fixed: {
    label: "Set fixed price",
    shortLabel: "Set fixed (₹)",
    amountLabel: "New price (₹)",
    amountSuffix: "₹",
    helperText:
      "Replaces selected items with an exact INR price (including ₹0 for free items) and clears existing discounts.",
  },
  increase_fixed: {
    label: "Increase by fixed ₹ amount",
    shortLabel: "+ ₹ amount",
    amountLabel: "Increase by (₹)",
    amountSuffix: "₹",
    helperText: "Adds an exact rupee amount to each selected item's current selling price.",
  },
  decrease_fixed: {
    label: "Decrease by fixed ₹ amount",
    shortLabel: "− ₹ amount",
    amountLabel: "Decrease by (₹)",
    amountSuffix: "₹",
    helperText:
      "Subtracts an exact rupee amount. Rolls back if any item would drop below ₹0.",
  },
  increase_percent: {
    label: "Increase by percentage",
    shortLabel: "+ %",
    amountLabel: "Increase by (%)",
    amountSuffix: "%",
    helperText: "Raises each priced item by the entered percentage (up to 500%), rounded to 2 decimal places.",
  },
  decrease_percent: {
    label: "Decrease by percentage",
    shortLabel: "− %",
    amountLabel: "Decrease by (%)",
    amountSuffix: "%",
    helperText: "Reduces each priced item by the entered percentage (less than 100%), rounded to 2 decimal places.",
  },
};

export const UNIT_SUGGESTIONS: Record<Enums<"catalog_mode">, readonly string[]> = {
  menu: [
    "plate",
    "half plate",
    "full plate",
    "cup",
    "glass",
    "bowl",
    "piece",
    "combo",
  ],
  products: [
    "piece",
    "pack",
    "kg",
    "500 g",
    "litre",
    "box",
    "notebook",
    "set",
  ],
  services: [
    "service",
    "page",
    "copy",
    "sheet",
    "hour",
    "visit",
    "item",
  ],
};

export interface PricingWorkspaceCopy {
  heading: string;
  subtitle: string;
  itemNoun: string;
  itemNounPlural: string;
  searchPlaceholder: string;
}

export function getPricingWorkspaceCopy(
  shopType: Enums<"shop_type">,
  catalogMode: Enums<"catalog_mode">
): PricingWorkspaceCopy {
  if (shopType === "restaurant" || catalogMode === "menu") {
    return {
      heading: "Menu Pricing & Discounts",
      subtitle:
        "Update dish prices, manage item-level discounts, run atomic bulk price adjustments, and inspect price history.",
      itemNoun: "dish",
      itemNounPlural: "dishes",
      searchPlaceholder: "Search dishes, categories, or units...",
    };
  }
  if (shopType === "cafe-canteen") {
    return {
      heading: "Food & Beverage Pricing",
      subtitle:
        "Maintain accurate snack and drink prices, manage discounts, apply bulk updates, and review price history.",
      itemNoun: "item",
      itemNounPlural: "items",
      searchPlaceholder: "Search snacks, drinks, or categories...",
    };
  }
  if (
    catalogMode === "services" ||
    shopType === "print-stationery" ||
    shopType === "repair-service"
  ) {
    return {
      heading: "Service Rate Card & Pricing",
      subtitle:
        "Keep per-page, per-service, and material rates accurate with discount controls, bulk updates, and full rate history.",
      itemNoun: "service",
      itemNounPlural: "services",
      searchPlaceholder: "Search services, rates, or units...",
    };
  }
  return {
    heading: "Product Pricing & Discounts",
    subtitle:
      "Manage unit prices, item discounts, atomic bulk price changes, and chronological price history.",
    itemNoun: "product",
    itemNounPlural: "products",
    searchPlaceholder: "Search products, categories, or units...",
  };
}

/**
 * Matches PostgreSQL numeric round(x, 2) (half away from zero) using integer paise scaling.
 */
export function roundInr(value: number): number {
  if (!Number.isFinite(value)) return NaN;
  const sign = value < 0 ? -1 : 1;
  const paise = Math.floor(Math.abs(value) * 100 + 0.5 + 1e-10);
  return (sign * paise) / 100;
}

export function toPaise(amount: number): number {
  return Math.round(amount * 100);
}

export function fromPaise(paise: number): number {
  return paise / 100;
}

export function formatInrExact(amount: number, currency = "INR"): string {
  const hasDecimals = Math.abs(amount % 1) > 0.0001;
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currency.toUpperCase(),
      minimumFractionDigits: hasDecimals ? 2 : 0,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `₹${amount.toFixed(hasDecimals ? 2 : 0)}`;
  }
}

export function parseOptionalInr(
  raw: string,
  fieldLabel = "Price"
): { ok: true; value: number | null } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
    return {
      ok: false,
      error: `${fieldLabel} must be a non-negative INR amount with at most 2 decimal places.`,
    };
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0 || num > MAX_INR_PRICE) {
    return {
      ok: false,
      error: `${fieldLabel} must be between ₹0 and ₹9,99,999.99.`,
    };
  }
  return { ok: true, value: roundInr(num) };
}

export interface DiscountMetrics {
  originalPrice: number;
  discountedPrice: number;
  savingsAmount: number;
  discountPercent: number;
}

export function computeDiscountMetrics(
  regularPrice: number | null,
  discountedPrice: number | null
): DiscountMetrics | null {
  if (
    regularPrice === null ||
    discountedPrice === null ||
    !Number.isFinite(regularPrice) ||
    !Number.isFinite(discountedPrice)
  ) {
    return null;
  }
  if (discountedPrice <= 0 || discountedPrice >= regularPrice) {
    return null;
  }
  const savingsPaise = toPaise(regularPrice) - toPaise(discountedPrice);
  const savingsAmount = fromPaise(savingsPaise);
  const rawPct = (savingsPaise / toPaise(regularPrice)) * 100;
  const discountPercent = Math.max(1, Math.round(rawPct));
  return {
    originalPrice: roundInr(regularPrice),
    discountedPrice: roundInr(discountedPrice),
    savingsAmount,
    discountPercent,
  };
}

export interface PriceChangeDelta {
  direction: "up" | "down" | "same" | "set" | "cleared";
  rupeeDiff: number | null;
  percentDiff: number | null;
}

export function computePriceDelta(
  previousPrice: number | null,
  newPrice: number | null
): PriceChangeDelta {
  if (previousPrice === null && newPrice === null) {
    return { direction: "same", rupeeDiff: 0, percentDiff: null };
  }
  if (previousPrice === null && newPrice !== null) {
    return { direction: "set", rupeeDiff: null, percentDiff: null };
  }
  if (previousPrice !== null && newPrice === null) {
    return { direction: "cleared", rupeeDiff: null, percentDiff: null };
  }
  const prevP = toPaise(previousPrice!);
  const nextP = toPaise(newPrice!);
  const diffP = nextP - prevP;
  if (diffP === 0) {
    return { direction: "same", rupeeDiff: 0, percentDiff: 0 };
  }
  const rupeeDiff = fromPaise(diffP);
  const percentDiff =
    prevP > 0 ? roundInr((diffP / prevP) * 100) : null;
  return {
    direction: diffP > 0 ? "up" : "down",
    rupeeDiff,
    percentDiff,
  };
}

export interface BulkPreviewInputItem {
  id: string;
  name: string;
  price: number | null;
  originalPrice: number | null;
  unit: string | null;
  isArchived: boolean;
  updatedAt: string;
}

export interface BulkPreviewRow {
  itemId: string;
  name: string;
  currentPrice: number | null;
  currentOriginalPrice: number | null;
  proposedPrice: number | null;
  proposedOriginalPrice: number | null;
  rupeeDiff: number | null;
  percentDiff: number | null;
  clearsDiscount: boolean;
  valid: boolean;
  error: string | null;
}

export interface BulkPreviewSummary {
  rows: BulkPreviewRow[];
  affectedCount: number;
  validCount: number;
  invalidCount: number;
  clearsDiscountCount: number;
  canApply: boolean;
  operationError: string | null;
}

export function validateBulkAmount(
  operation: BulkPriceOperation,
  amountRaw: string
): { ok: true; value: number } | { ok: false; error: string } {
  const trimmed = amountRaw.trim();
  if (!trimmed || !/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
    return {
      ok: false,
      error: "Enter a non-negative number with up to 2 decimal places.",
    };
  }
  const value = roundInr(Number(trimmed));
  if (!Number.isFinite(value)) {
    return { ok: false, error: "Enter a valid numeric amount." };
  }
  if (operation === "set_fixed") {
    if (value < 0 || value > MAX_INR_PRICE) {
      return {
        ok: false,
        error: "Fixed price must be between ₹0 and ₹9,99,999.99.",
      };
    }
    return { ok: true, value };
  }
  if (operation === "increase_fixed" || operation === "decrease_fixed") {
    if (value <= 0 || value > MAX_INR_PRICE) {
      return { ok: false, error: "Adjustment amount must be greater than ₹0." };
    }
    return { ok: true, value };
  }
  if (operation === "increase_percent") {
    if (value <= 0 || value > 500) {
      return {
        ok: false,
        error: "Percentage increase must be between 0.01% and 500%.",
      };
    }
    return { ok: true, value };
  }
  if (value <= 0 || value >= 100) {
    return {
      ok: false,
      error: "Percentage decrease must be greater than 0% and less than 100%.",
    };
  }
  return { ok: true, value };
}

export function computeBulkPreview(
  items: readonly BulkPreviewInputItem[],
  operation: BulkPriceOperation,
  amountRaw: string
): BulkPreviewSummary {
  const amountCheck = validateBulkAmount(operation, amountRaw);
  if (!amountCheck.ok) {
    return {
      rows: [],
      affectedCount: items.length,
      validCount: 0,
      invalidCount: items.length,
      clearsDiscountCount: 0,
      canApply: false,
      operationError: amountCheck.error,
    };
  }
  if (items.length === 0) {
    return {
      rows: [],
      affectedCount: 0,
      validCount: 0,
      invalidCount: 0,
      clearsDiscountCount: 0,
      canApply: false,
      operationError: "Select at least one catalogue item.",
    };
  }
  if (items.length > MAX_BULK_ITEMS) {
    return {
      rows: [],
      affectedCount: items.length,
      validCount: 0,
      invalidCount: items.length,
      clearsDiscountCount: 0,
      canApply: false,
      operationError: `Select at most ${MAX_BULK_ITEMS} items per batch.`,
    };
  }

  const amount = amountCheck.value;
  let validCount = 0;
  let invalidCount = 0;
  let clearsDiscountCount = 0;

  const rows: BulkPreviewRow[] = items.map((item) => {
    if (item.isArchived) {
      invalidCount += 1;
      return {
        itemId: item.id,
        name: item.name,
        currentPrice: item.price,
        currentOriginalPrice: item.originalPrice,
        proposedPrice: null,
        proposedOriginalPrice: item.originalPrice,
        rupeeDiff: null,
        percentDiff: null,
        clearsDiscount: false,
        valid: false,
        error: "Archived item cannot be bulk-updated.",
      };
    }

    let proposedPrice: number;
    let proposedOriginalPrice: number | null;

    if (operation === "set_fixed") {
      proposedPrice = amount;
      proposedOriginalPrice = null;
    } else {
      if (item.price === null) {
        invalidCount += 1;
        return {
          itemId: item.id,
          name: item.name,
          currentPrice: null,
          currentOriginalPrice: null,
          proposedPrice: null,
          proposedOriginalPrice: null,
          rupeeDiff: null,
          percentDiff: null,
          clearsDiscount: false,
          valid: false,
          error: 'Enquiry-only item requires "Set fixed price" first.',
        };
      }

      if (operation === "increase_fixed") {
        proposedPrice = fromPaise(toPaise(item.price) + toPaise(amount));
      } else if (operation === "decrease_fixed") {
        proposedPrice = fromPaise(toPaise(item.price) - toPaise(amount));
      } else if (operation === "increase_percent") {
        proposedPrice = roundInr(item.price * (1 + amount / 100));
      } else {
        proposedPrice = roundInr(item.price * (1 - amount / 100));
      }

      if (proposedPrice < 0 || proposedPrice > MAX_INR_PRICE) {
        invalidCount += 1;
        return {
          itemId: item.id,
          name: item.name,
          currentPrice: item.price,
          currentOriginalPrice: item.originalPrice,
          proposedPrice,
          proposedOriginalPrice: item.originalPrice,
          rupeeDiff: fromPaise(toPaise(proposedPrice) - toPaise(item.price)),
          percentDiff: null,
          clearsDiscount: false,
          valid: false,
          error:
            proposedPrice < 0
              ? "Resulting price would be negative."
              : "Resulting price exceeds ₹9,99,999.99.",
        };
      }

      if (
        item.originalPrice !== null &&
        proposedPrice > 0 &&
        item.originalPrice > proposedPrice
      ) {
        proposedOriginalPrice = item.originalPrice;
      } else {
        proposedOriginalPrice = null;
      }
    }

    const clearsDiscount =
      item.originalPrice !== null && proposedOriginalPrice === null;
    if (clearsDiscount) clearsDiscountCount += 1;

    const delta = computePriceDelta(item.price, proposedPrice);
    validCount += 1;
    return {
      itemId: item.id,
      name: item.name,
      currentPrice: item.price,
      currentOriginalPrice: item.originalPrice,
      proposedPrice,
      proposedOriginalPrice,
      rupeeDiff: delta.rupeeDiff,
      percentDiff: delta.percentDiff,
      clearsDiscount,
      valid: true,
      error: null,
    };
  });

  return {
    rows,
    affectedCount: items.length,
    validCount,
    invalidCount,
    clearsDiscountCount,
    canApply: invalidCount === 0 && validCount > 0,
    operationError: null,
  };
}

export const singlePriceUpdateSchema = z.object({
  shopId: z.string().regex(UUID_REGEX, "Invalid shop ID."),
  itemId: z.string().regex(UUID_REGEX, "Invalid item ID."),
  priceOnEnquiry: z.boolean().default(false),
  regularPriceRaw: z.string().trim().max(24).default(""),
  discountedPriceRaw: z.string().trim().max(24).default(""),
  unit: z
    .string()
    .trim()
    .max(48, "Unit must be 48 characters or fewer.")
    .transform((v) => (v.length === 0 ? null : v)),
  reason: z
    .string()
    .trim()
    .max(240, "Reason must be 240 characters or fewer.")
    .transform((v) => (v.length === 0 ? null : v)),
  expectedUpdatedAt: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const bulkPriceUpdateSchema = z.object({
  shopId: z.string().regex(UUID_REGEX, "Invalid shop ID."),
  operation: z.enum(BULK_PRICE_OPERATIONS),
  amountRaw: z.string().trim().min(1, "Enter an adjustment value.").max(24),
  reason: z
    .string()
    .trim()
    .max(240, "Reason must be 240 characters or fewer.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  items: z
    .array(
      z.object({
        itemId: z.string().regex(UUID_REGEX, "Invalid item ID."),
        expectedUpdatedAt: z
          .string()
          .trim()
          .optional()
          .transform((v) => (v && v.length > 0 ? v : null)),
      })
    )
    .min(1, "Select at least one catalogue item.")
    .max(MAX_BULK_ITEMS, `Select at most ${MAX_BULK_ITEMS} items at a time.`),
});

export function mapPricingError(err: {
  code?: string;
  message?: string;
}): string {
  const code = err.code ?? "";
  const msg = err.message ?? "";

  if (code === "40001" || msg.toLowerCase().includes("price conflict")) {
    return (
      msg ||
      "Another session updated one of these prices first. Refresh and review the latest prices before retrying."
    );
  }
  if (code === "42501" || msg.toLowerCase().includes("forbidden")) {
    return "You do not have permission to update prices for this shop or selected items.";
  }
  if (code === "P0002") {
    return "This shop or catalogue item could not be found.";
  }
  if (code === "23514" || code === "22023") {
    if (msg && msg.length <= 220 && !msg.includes("violates check constraint")) {
      return msg;
    }
    return "One or more entered prices or discounts are invalid. Check values and try again.";
  }
  return "We could not save the price update right now. Please try again.";
}
