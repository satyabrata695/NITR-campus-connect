import { z } from "zod";
import type { Enums } from "@/types/database.generated";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const CATALOG_ITEM_TYPES = ["food", "product", "service"] as const;
export const AVAILABILITY_STATUSES = [
  "available",
  "out_of_stock",
  "temporarily_unavailable",
  "unknown",
  "low_stock",
] as const;
export const DIETARY_TYPES = ["veg", "non-veg", "egg", "vegan"] as const;
export const ITEM_VISIBILITY_STATES = ["active", "draft"] as const;

export type CatalogItemType = (typeof CATALOG_ITEM_TYPES)[number];
export type CatalogAvailability = (typeof AVAILABILITY_STATUSES)[number];
export type CatalogDietaryType = (typeof DIETARY_TYPES)[number];
export type CatalogItemLifecycleState = "active" | "draft" | "archived";

export interface CatalogWorkspaceCopy {
  title: string;
  subtitle: string;
  itemSingular: string;
  itemPlural: string;
  defaultItemType: CatalogItemType;
  showDietaryControls: boolean;
  unitPlaceholder: string;
  categoryPlaceholder: string;
  itemPlaceholder: string;
}

/**
 * Adapts catalogue management terminology to the shop's type and catalogue mode.
 */
export function getCatalogWorkspaceCopy(
  shopType: Enums<"shop_type">,
  catalogMode: Enums<"catalog_mode">
): CatalogWorkspaceCopy {
  if (catalogMode === "menu" || shopType === "restaurant" || shopType === "cafe-canteen") {
    const isCafe = shopType === "cafe-canteen";
    return {
      title: isCafe ? "Food & Beverage Management" : "Menu Management",
      subtitle: isCafe
        ? "Organize drinks, snacks, bakery items, INR prices, and dietary classifications."
        : "Organize menu sections, dishes, INR prices, units, and dietary indicators.",
      itemSingular: "menu item",
      itemPlural: "menu items",
      defaultItemType: "food",
      showDietaryControls: true,
      unitPlaceholder: "e.g., per plate, cup, bowl, half / full",
      categoryPlaceholder: "e.g., Breakfast, Snacks, Beverages",
      itemPlaceholder: "e.g., Masala Chai, Paneer Roll, Veg Thali",
    };
  }

  if (catalogMode === "services" || shopType === "print-stationery" || shopType === "repair-service") {
    return {
      title: "Service Catalogue Management",
      subtitle:
        "Manage campus services, per-page or per-job INR rates, and item details.",
      itemSingular: "service",
      itemPlural: "services",
      defaultItemType: "service",
      showDietaryControls: false,
      unitPlaceholder: "e.g., per page, per service, per kg, per copy",
      categoryPlaceholder: "e.g., Printing, Binding, Repairs",
      itemPlaceholder: "e.g., Black & White Print, Spiral Binding, Cycle Tune-up",
    };
  }

  return {
    title: "Product Management",
    subtitle:
      "Organize retail products, units, INR prices, photographs, and stock availability.",
    itemSingular: "product",
    itemPlural: "products",
    defaultItemType: "product",
    showDietaryControls: false,
    unitPlaceholder: "e.g., per piece, pack, notebook, kg",
    categoryPlaceholder: "e.g., Notebooks, Essentials, Accessories",
    itemPlaceholder: "e.g., Classmate Spiral Notebook, Ballpoint Pen Pack",
  };
}

export const DIETARY_OPTIONS: ReadonlyArray<{
  value: "" | CatalogDietaryType;
  label: string;
}> = [
  { value: "", label: "Not specified" },
  { value: "veg", label: "Vegetarian" },
  { value: "non-veg", label: "Non-vegetarian" },
  { value: "egg", label: "Contains Egg" },
  { value: "vegan", label: "Vegan (explicitly confirmed)" },
];

export const AVAILABILITY_OPTIONS: ReadonlyArray<{
  value: CatalogAvailability;
  label: string;
}> = [
  { value: "available", label: "Available" },
  { value: "out_of_stock", label: "Sold out" },
  { value: "temporarily_unavailable", label: "Temporarily unavailable" },
  { value: "unknown", label: "Availability unknown" },
  { value: "low_stock", label: "Limited / Low stock" },
];

export function deriveItemState(
  isActive: boolean,
  isArchived: boolean
): CatalogItemLifecycleState {
  if (isArchived) return "archived";
  return isActive ? "active" : "draft";
}

/**
 * Parses an optional INR monetary string into an exact 2-decimal number (or null for enquiry-only).
 * Rejects NaN, negative values, scientific notation, and more than 2 decimal places.
 */
export function parseInrPrice(
  raw: string | undefined | null
): { ok: true; value: number | null } | { ok: false; error: string } {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return { ok: true, value: null };
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
    return {
      ok: false,
      error: "Enter a valid INR amount (e.g. 25 or 49.50) with up to 2 decimal places.",
    };
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0 || num > 999999.99) {
    return {
      ok: false,
      error: "Price must be between ₹0 and ₹9,99,999.99.",
    };
  }
  return { ok: true, value: Math.round(num * 100) / 100 };
}

const optionalTrimmed = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or fewer.`)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null));

const sortOrderField = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v && v.length > 0 ? Number.parseInt(v, 10) : 0))
  .refine(
    (n) => Number.isInteger(n) && n >= 0 && n <= 9999,
    "Display order must be a whole number between 0 and 9999."
  );

export const catalogCategoryCreateSchema = z.object({
  shopId: z.string().trim().regex(UUID_REGEX, "Invalid shop identifier."),
  name: z
    .string()
    .trim()
    .min(1, "Category name is required.")
    .max(80, "Category name must be 80 characters or fewer."),
  description: optionalTrimmed(240, "Category description"),
  sortOrder: sortOrderField,
});

export const catalogCategoryUpdateSchema = catalogCategoryCreateSchema.extend({
  categoryId: z.string().trim().regex(UUID_REGEX, "Invalid category identifier."),
});

export const catalogCategoryArchiveSchema = z.object({
  shopId: z.string().trim().regex(UUID_REGEX, "Invalid shop identifier."),
  categoryId: z.string().trim().regex(UUID_REGEX, "Invalid category identifier."),
  isActive: z.boolean(),
});

const itemBaseObject = z.object({
  shopId: z.string().trim().regex(UUID_REGEX, "Invalid shop identifier."),
  categoryId: z
    .string()
    .trim()
    .regex(UUID_REGEX, "Select a valid catalogue category."),
  name: z
    .string()
    .trim()
    .min(1, "Item name is required.")
    .max(120, "Item name must be 120 characters or fewer."),
  description: optionalTrimmed(500, "Description"),
  itemType: z.enum(CATALOG_ITEM_TYPES),
  priceRaw: z.string().optional().default(""),
  unit: optionalTrimmed(48, "Unit"),
  availabilityStatus: z.enum(AVAILABILITY_STATUSES).default("available"),
  dietaryType: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine(
      (v): v is CatalogDietaryType | null =>
        v === null || (DIETARY_TYPES as readonly string[]).includes(v),
      "Select a valid dietary classification."
    ),
  isFeatured: z.boolean().default(false),
  visibilityState: z.enum(ITEM_VISIBILITY_STATES).default("active"),
  sortOrder: sortOrderField,
});

export const catalogItemCreateSchema = itemBaseObject.superRefine((data, ctx) => {
  const priceCheck = parseInrPrice(data.priceRaw);
  if (!priceCheck.ok) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["priceRaw"],
      message: priceCheck.error,
    });
  }
  if (data.itemType !== "food" && data.dietaryType !== null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["dietaryType"],
      message: "Dietary classification applies only to food items.",
    });
  }
});

export const catalogItemUpdateSchema = itemBaseObject
  .extend({
    itemId: z.string().trim().regex(UUID_REGEX, "Invalid item identifier."),
  })
  .superRefine((data, ctx) => {
    const priceCheck = parseInrPrice(data.priceRaw);
    if (!priceCheck.ok) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["priceRaw"],
        message: priceCheck.error,
      });
    }
    if (data.itemType !== "food" && data.dietaryType !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dietaryType"],
        message: "Dietary classification applies only to food items.",
      });
    }
  });

export const catalogItemArchiveSchema = z.object({
  shopId: z.string().trim().regex(UUID_REGEX, "Invalid shop identifier."),
  itemId: z.string().trim().regex(UUID_REGEX, "Invalid item identifier."),
  archive: z.boolean(),
});

export function mapCatalogError(error: {
  code?: string;
  message?: string;
}): string {
  const code = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();
  if (code === "23505") {
    return "A catalogue category with that name already exists in this shop.";
  }
  if (code === "23503") {
    return "Selected category does not belong to this shop.";
  }
  if (code === "23514") {
    if (msg.includes("active catalogue items")) {
      return "Move or archive all active items in this category before archiving the category.";
    }
    if (msg.includes("dietary_type")) {
      return "Dietary classification is only valid for food items.";
    }
    return error.message ?? "This catalogue change violates a data integrity rule.";
  }
  if (code === "42501") {
    return "You are not authorized to modify this shop's catalogue.";
  }
  return "We could not save this catalogue change. Please review your entries and try again.";
}
