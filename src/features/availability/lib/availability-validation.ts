import { z } from "zod";
import { campusDateTimeToUtcIso } from "@/features/shops/lib/effective-status";
import type { Enums } from "@/types/database.generated";

export const AVAILABILITY_MESSAGE_MAX_LENGTH = 160;
export const MAX_RESTOCK_DAYS = 30;
export const MAX_BULK_AVAILABILITY_ITEMS = 200;

export const PRIMARY_AVAILABILITY_STATES = [
  "available",
  "out_of_stock",
  "temporarily_unavailable",
  "unknown",
] as const;

export const ALL_AVAILABILITY_STATES = [
  "available",
  "out_of_stock",
  "temporarily_unavailable",
  "unknown",
  "low_stock",
] as const;

export type PrimaryAvailabilityState =
  (typeof PRIMARY_AVAILABILITY_STATES)[number];
export type ItemAvailabilityState = (typeof ALL_AVAILABILITY_STATES)[number];

export const AVAILABILITY_CHANGE_SOURCES = [
  "quick",
  "workspace",
  "bulk",
  "catalog",
  "admin",
] as const;
export type AvailabilityChangeSource =
  (typeof AVAILABILITY_CHANGE_SOURCES)[number];

export const AVAILABILITY_MESSAGE_PRESETS = [
  "Sold out for today",
  "Available again after 5 PM",
  "Fresh batch expected tomorrow morning",
  "Service temporarily unavailable",
] as const;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AvailabilityWorkspaceCopy {
  title: string;
  subtitle: string;
  itemSingular: string;
  itemPlural: string;
  soldOutActionLabel: string;
  restockHeading: string;
  searchPlaceholder: string;
}

export function getAvailabilityWorkspaceCopy(
  shopType: Enums<"shop_type">,
  catalogMode: Enums<"catalog_mode">
): AvailabilityWorkspaceCopy {
  if (
    catalogMode === "menu" ||
    shopType === "restaurant" ||
    shopType === "cafe-canteen"
  ) {
    return {
      title: "Menu Availability & Sold-Out Manager",
      subtitle:
        "Mark dishes, snacks, and drinks available, sold out, or temporarily paused with optional restock times.",
      itemSingular: "menu item",
      itemPlural: "menu items",
      soldOutActionLabel: "Sold out",
      restockHeading: "Expected kitchen restock / next batch (IST)",
      searchPlaceholder: "Search dishes, snacks, or drinks...",
    };
  }

  if (
    catalogMode === "services" ||
    shopType === "print-stationery" ||
    shopType === "repair-service"
  ) {
    return {
      title: "Service Availability Manager",
      subtitle:
        "Confirm which campus services are currently available, paused, or temporarily unavailable.",
      itemSingular: "service",
      itemPlural: "services",
      soldOutActionLabel: "Unavailable",
      restockHeading: "Expected service resumption time (IST)",
      searchPlaceholder: "Search services...",
    };
  }

  return {
    title: "Product Stock & Availability Manager",
    subtitle:
      "Update product availability, mark sold-out items, and share expected restocking times with students.",
    itemSingular: "product",
    itemPlural: "products",
    soldOutActionLabel: "Sold out",
    restockHeading: "Expected restock date & time (IST)",
    searchPlaceholder: "Search products or supplies...",
  };
}

export function sanitizeAvailabilityMessage(
  raw: string | null | undefined
): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Converts optional Asia/Kolkata local date + time inputs into a validated future UTC ISO timestamp.
 */
export function resolveExpectedRestockIso({
  dateIso,
  timeStr,
  now = new Date(),
}: {
  dateIso?: string | null;
  timeStr?: string | null;
  now?: Date;
}): { ok: true; iso: string | null } | { ok: false; error: string } {
  const cleanDate = (dateIso ?? "").trim();
  const cleanTime = (timeStr ?? "").trim();

  if (!cleanDate && !cleanTime) {
    return { ok: true, iso: null };
  }
  if (!cleanDate || !cleanTime) {
    return {
      ok: false,
      error:
        "Provide both an expected restock date and time (IST), or leave both blank.",
    };
  }

  const utcIso = campusDateTimeToUtcIso(cleanDate, cleanTime);
  if (!utcIso) {
    return {
      ok: false,
      error: "Enter a valid expected restock date (YYYY-MM-DD) and time (HH:MM).",
    };
  }

  const targetMs = Date.parse(utcIso);
  const diffMs = targetMs - now.getTime();
  if (diffMs <= 60 * 1000) {
    return {
      ok: false,
      error: "Expected restock date and time must be in the future.",
    };
  }
  if (diffMs > MAX_RESTOCK_DAYS * 24 * 60 * 60 * 1000) {
    return {
      ok: false,
      error: `Expected restock date must be within ${MAX_RESTOCK_DAYS} days.`,
    };
  }

  return { ok: true, iso: utcIso };
}

function validateOptionalRestockIso(
  rawIso: string | null | undefined,
  status: ItemAvailabilityState,
  now: Date
): { ok: true; iso: string | null } | { ok: false; error: string } {
  if (status === "available" || status === "unknown") {
    return { ok: true, iso: null };
  }
  const trimmed = (rawIso ?? "").trim();
  if (!trimmed) return { ok: true, iso: null };

  const targetMs = Date.parse(trimmed);
  if (Number.isNaN(targetMs)) {
    return { ok: false, error: "Expected restock timestamp is invalid." };
  }
  const diffMs = targetMs - now.getTime();
  if (diffMs <= 0) {
    return {
      ok: false,
      error: "Expected restock date and time must be in the future.",
    };
  }
  if (diffMs > MAX_RESTOCK_DAYS * 24 * 60 * 60 * 1000 + 60_000) {
    return {
      ok: false,
      error: `Expected restock date must be within ${MAX_RESTOCK_DAYS} days.`,
    };
  }
  return { ok: true, iso: new Date(targetMs).toISOString() };
}

const singleAvailabilitySchema = z.object({
  shopId: z.string().trim().regex(UUID_REGEX, "Invalid shop identifier."),
  itemId: z.string().trim().regex(UUID_REGEX, "Invalid item identifier."),
  status: z.enum(ALL_AVAILABILITY_STATES, {
    message: "Select a valid availability state.",
  }),
  availabilityMessage: z.string().nullable().optional(),
  expectedRestockAtIso: z.string().nullable().optional(),
  changeSource: z.enum(AVAILABILITY_CHANGE_SOURCES).optional().default("workspace"),
  expectedUpdatedAt: z.string().nullable().optional(),
  checkConcurrency: z.boolean().optional().default(false),
});

export type UpdateItemAvailabilityInput = z.input<
  typeof singleAvailabilitySchema
>;

export interface ValidatedSingleAvailability {
  shopId: string;
  itemId: string;
  status: ItemAvailabilityState;
  availabilityMessage: string | null;
  expectedRestockAtIso: string | null;
  changeSource: AvailabilityChangeSource;
  expectedUpdatedAt: string | null;
  checkConcurrency: boolean;
}

export function validateSingleAvailabilityInput(
  raw: unknown,
  now: Date = new Date()
):
  | { ok: true; data: ValidatedSingleAvailability }
  | { ok: false; error: string } {
  const parsed = singleAvailabilitySchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ??
        "Please review the availability details.",
    };
  }

  let cleanMessage = sanitizeAvailabilityMessage(
    parsed.data.availabilityMessage
  );
  if (cleanMessage && cleanMessage.length > AVAILABILITY_MESSAGE_MAX_LENGTH) {
    return {
      ok: false,
      error: `Availability message must be ${AVAILABILITY_MESSAGE_MAX_LENGTH} characters or fewer.`,
    };
  }
  if (parsed.data.status === "unknown") {
    cleanMessage = null;
  }

  const restock = validateOptionalRestockIso(
    parsed.data.expectedRestockAtIso,
    parsed.data.status,
    now
  );
  if (!restock.ok) return restock;

  return {
    ok: true,
    data: {
      shopId: parsed.data.shopId,
      itemId: parsed.data.itemId,
      status: parsed.data.status,
      availabilityMessage: cleanMessage,
      expectedRestockAtIso: restock.iso,
      changeSource: parsed.data.changeSource,
      expectedUpdatedAt: parsed.data.expectedUpdatedAt ?? null,
      checkConcurrency: parsed.data.checkConcurrency,
    },
  };
}

const bulkAvailabilityItemSchema = z.object({
  itemId: z.string().trim().regex(UUID_REGEX, "Invalid item identifier."),
  expectedUpdatedAt: z.string().nullable().optional(),
});

const bulkAvailabilitySchema = z.object({
  shopId: z.string().trim().regex(UUID_REGEX, "Invalid shop identifier."),
  items: z
    .array(bulkAvailabilityItemSchema)
    .min(1, "Select at least one catalogue item.")
    .max(
      MAX_BULK_AVAILABILITY_ITEMS,
      `Select up to ${MAX_BULK_AVAILABILITY_ITEMS} items at a time.`
    ),
  status: z.enum(ALL_AVAILABILITY_STATES, {
    message: "Select a valid availability state.",
  }),
  availabilityMessage: z.string().nullable().optional(),
  expectedRestockAtIso: z.string().nullable().optional(),
  changeSource: z.enum(["bulk", "admin"]).optional().default("bulk"),
});

export type BulkUpdateAvailabilityInput = z.input<
  typeof bulkAvailabilitySchema
>;

export interface ValidatedBulkAvailability {
  shopId: string;
  items: Array<{ item_id: string; expected_updated_at: string | null }>;
  status: ItemAvailabilityState;
  availabilityMessage: string | null;
  expectedRestockAtIso: string | null;
  changeSource: "bulk" | "admin";
}

export function validateBulkAvailabilityInput(
  raw: unknown,
  now: Date = new Date()
):
  | { ok: true; data: ValidatedBulkAvailability }
  | { ok: false; error: string } {
  const parsed = bulkAvailabilitySchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ??
        "Please review your bulk availability selection.",
    };
  }

  let cleanMessage = sanitizeAvailabilityMessage(
    parsed.data.availabilityMessage
  );
  if (cleanMessage && cleanMessage.length > AVAILABILITY_MESSAGE_MAX_LENGTH) {
    return {
      ok: false,
      error: `Availability message must be ${AVAILABILITY_MESSAGE_MAX_LENGTH} characters or fewer.`,
    };
  }
  if (parsed.data.status === "unknown") {
    cleanMessage = null;
  }

  const restock = validateOptionalRestockIso(
    parsed.data.expectedRestockAtIso,
    parsed.data.status,
    now
  );
  if (!restock.ok) return restock;

  // Deduplicate selected items while preserving deterministic ordering.
  const seen = new Set<string>();
  const deduped: Array<{ item_id: string; expected_updated_at: string | null }> =
    [];
  for (const entry of parsed.data.items) {
    if (seen.has(entry.itemId)) continue;
    seen.add(entry.itemId);
    deduped.push({
      item_id: entry.itemId,
      expected_updated_at: entry.expectedUpdatedAt ?? null,
    });
  }

  return {
    ok: true,
    data: {
      shopId: parsed.data.shopId,
      items: deduped,
      status: parsed.data.status,
      availabilityMessage: cleanMessage,
      expectedRestockAtIso: restock.iso,
      changeSource: parsed.data.changeSource,
    },
  };
}

export function formatAvailabilityStateLabel(status: string | null): string {
  switch (status) {
    case "available":
      return "Available";
    case "out_of_stock":
      return "Sold out";
    case "temporarily_unavailable":
      return "Temporarily unavailable";
    case "unknown":
      return "Availability unknown";
    case "low_stock":
      return "Limited stock";
    default:
      return status ?? "Unknown";
  }
}

export function formatAvailabilitySourceLabel(source: string): string {
  switch (source) {
    case "quick":
      return "Quick toggle";
    case "workspace":
      return "Availability workspace";
    case "bulk":
      return "Bulk update";
    case "catalog":
      return "Catalogue editor";
    case "admin":
      return "Administrator";
    case "direct":
      return "Direct API";
    default:
      return source;
  }
}

export function mapAvailabilityMutationError(error: {
  code?: string;
  message?: string;
}): string {
  const code = error.code ?? "";
  const message = error.message ?? "";

  if (code === "40001") {
    return (
      message ||
      "Another session updated this item. Refresh the page and try again."
    );
  }
  if (code === "42501") {
    if (message.toLowerCase().includes("do not belong")) {
      return "One or more selected items do not belong to this shop. No items were updated.";
    }
    return "You are not authorized to update item availability for this shop.";
  }
  if (code === "P0002") {
    return "This shop could not be found.";
  }
  if (code === "23514" || code === "22023") {
    if (message.toLowerCase().includes("archived shop")) {
      return "This shop is archived. Restore it to draft before updating item availability.";
    }
    if (message.toLowerCase().includes("archived item")) {
      return "Archived items cannot be updated. Deselect or restore them first.";
    }
    if (message.toLowerCase().includes("restock")) {
      return message;
    }
    return message || "Please check your availability settings and try again.";
  }
  return "We could not save the availability update right now. Please try again.";
}
