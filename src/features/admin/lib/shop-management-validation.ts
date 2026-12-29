import { z } from "zod";

export const SHOP_TYPE_VALUES = [
  "restaurant",
  "cafe-canteen",
  "retail-store",
  "print-stationery",
  "repair-service",
] as const;

export const CATALOG_MODE_VALUES = ["menu", "products", "services"] as const;
export const PRICE_RANGE_VALUES = ["budget", "moderate", "higher"] as const;
export const INITIAL_VERIFICATION_VALUES = [
  "unverified",
  "pending",
  "verified",
] as const;
export const INITIAL_PUBLICATION_VALUES = ["draft", "published"] as const;
export const SHOP_LIFECYCLE_ACTIONS = [
  "verify",
  "unverify",
  "publish",
  "unpublish",
  "archive",
  "restore",
] as const;

export const SHOP_ADMIN_EVENT_TYPES = [
  "shop_created",
  "shop_updated",
  "shop_verified",
  "shop_unverified",
  "shop_published",
  "shop_unpublished",
  "shop_archived",
  "shop_restored",
  "catalog_updated",
  "schedule_updated",
  "status_updated",
  "availability_updated",
  "announcement_updated",
  "announcement_moderated",
] as const;

export type ShopLifecycleAction = (typeof SHOP_LIFECYCLE_ACTIONS)[number];
export type ShopAdminEventType = (typeof SHOP_ADMIN_EVENT_TYPES)[number];

export const SHOP_TYPE_OPTIONS: ReadonlyArray<{
  value: (typeof SHOP_TYPE_VALUES)[number];
  label: string;
}> = [
  { value: "restaurant", label: "Restaurant / Dining" },
  { value: "cafe-canteen", label: "Café / Canteen" },
  { value: "retail-store", label: "Retail Store" },
  { value: "print-stationery", label: "Printing & Stationery" },
  { value: "repair-service", label: "Repair & Campus Service" },
];

export const CATALOG_MODE_OPTIONS: ReadonlyArray<{
  value: (typeof CATALOG_MODE_VALUES)[number];
  label: string;
}> = [
  { value: "menu", label: "Food & Drink Menu" },
  { value: "products", label: "Products Catalogue" },
  { value: "services", label: "Services & Rates" },
];

export const PRICE_RANGE_OPTIONS: ReadonlyArray<{
  value: "" | (typeof PRICE_RANGE_VALUES)[number];
  label: string;
}> = [
  { value: "", label: "Not specified" },
  { value: "budget", label: "Budget (₹)" },
  { value: "moderate", label: "Moderate (₹₹)" },
  { value: "higher", label: "Higher range (₹₹₹)" },
];

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugifyShopName(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72)
    .replace(/-+$/g, "");
  return cleaned && SLUG_REGEX.test(cleaned) ? cleaned : "campus-shop";
}

const optionalTrimmed = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or fewer.`)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null));

const optionalUuid = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null))
  .refine((v) => v === null || UUID_REGEX.test(v), "Select a valid campus zone.");

const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(160, "Contact email must be 160 characters or fewer.")
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null))
  .refine(
    (v) => v === null || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v),
    "Enter a valid email address or leave it blank."
  );

const optionalPhone = z
  .string()
  .trim()
  .max(32, "Contact phone must be 32 characters or fewer.")
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null))
  .refine(
    (v) => v === null || /^[+\d][\d\s()-]{5,31}$/.test(v),
    "Enter a valid phone number (digits, spaces, +, -, parentheses) or leave blank."
  );

const optionalPriceRange = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null))
  .refine(
    (v): v is (typeof PRICE_RANGE_VALUES)[number] | null =>
      v === null || (PRICE_RANGE_VALUES as readonly string[]).includes(v),
    "Select a valid price range."
  );

const categoryIdsField = z
  .array(z.string().trim().regex(UUID_REGEX, "Invalid category identifier."))
  .max(8, "Select up to 8 categories.")
  .default([]);

export const adminCreateShopSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Shop name must be at least 2 characters.")
      .max(120, "Shop name must be 120 characters or fewer."),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .max(80, "URL slug must be 80 characters or fewer.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null))
      .refine(
        (v) => v === null || SLUG_REGEX.test(v),
        "URL slug may use lowercase letters, numbers, and hyphens only."
      ),
    shopType: z.enum(SHOP_TYPE_VALUES),
    catalogMode: z.enum(CATALOG_MODE_VALUES).default("menu"),
    shortDescription: optionalTrimmed(220, "Short description"),
    description: optionalTrimmed(2500, "Detailed description"),
    campusZoneId: optionalUuid,
    locationDescription: optionalTrimmed(240, "Campus location"),
    nearbyLandmark: optionalTrimmed(160, "Nearby landmark"),
    contactPhone: optionalPhone,
    contactEmail: optionalEmail,
    contactNote: optionalTrimmed(240, "Contact note"),
    priceRange: optionalPriceRange,
    isFeatured: z.boolean().default(false),
    categoryIds: categoryIdsField,
    initialVerification: z.enum(INITIAL_VERIFICATION_VALUES).default("unverified"),
    initialPublication: z.enum(INITIAL_PUBLICATION_VALUES).default("draft"),
    auditNote: optionalTrimmed(500, "Audit note"),
  })
  .superRefine((data, ctx) => {
    if (
      data.initialPublication === "published" &&
      data.initialVerification !== "verified"
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["initialPublication"],
        message: "A shop must be verified before it can be published publicly.",
      });
    }
  });

export const adminUpdateShopSchema = z.object({
  shopId: z.string().trim().regex(UUID_REGEX, "Invalid shop identifier."),
  name: z
    .string()
    .trim()
    .min(2, "Shop name must be at least 2 characters.")
    .max(120, "Shop name must be 120 characters or fewer."),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, "URL slug must be at least 2 characters.")
    .max(80, "URL slug must be 80 characters or fewer.")
    .refine(
      (v) => SLUG_REGEX.test(v),
      "URL slug may use lowercase letters, numbers, and hyphens only."
    ),
  shopType: z.enum(SHOP_TYPE_VALUES),
  catalogMode: z.enum(CATALOG_MODE_VALUES),
  shortDescription: optionalTrimmed(220, "Short description"),
  description: optionalTrimmed(2500, "Detailed description"),
  campusZoneId: optionalUuid,
  locationDescription: optionalTrimmed(240, "Campus location"),
  nearbyLandmark: optionalTrimmed(160, "Nearby landmark"),
  contactPhone: optionalPhone,
  contactEmail: optionalEmail,
  contactNote: optionalTrimmed(240, "Contact note"),
  priceRange: optionalPriceRange,
  isFeatured: z.boolean().default(false),
  categoryIds: categoryIdsField,
  auditNote: optionalTrimmed(500, "Audit note"),
});

export const adminShopLifecycleSchema = z.object({
  shopId: z.string().trim().regex(UUID_REGEX, "Invalid shop identifier."),
  action: z.enum(SHOP_LIFECYCLE_ACTIONS),
  note: optionalTrimmed(500, "Reason or audit note"),
});

/**
 * Strictly bounded schema for shopkeeper self-service edits of assigned shops.
 * Excludes slug, shopType, catalogMode, publicationStatus, verificationStatus, and isFeatured.
 */
export const shopkeeperUpdateShopInfoSchema = z.object({
  shopId: z.string().trim().regex(UUID_REGEX, "Invalid shop identifier."),
  name: z
    .string()
    .trim()
    .min(2, "Shop name must be at least 2 characters.")
    .max(120, "Shop name must be 120 characters or fewer."),
  shortDescription: optionalTrimmed(220, "Short description"),
  description: optionalTrimmed(2500, "Detailed description"),
  campusZoneId: optionalUuid,
  locationDescription: optionalTrimmed(240, "Campus location"),
  nearbyLandmark: optionalTrimmed(160, "Nearby landmark"),
  contactPhone: optionalPhone,
  contactEmail: optionalEmail,
  contactNote: optionalTrimmed(240, "Contact note"),
  priceRange: optionalPriceRange,
  categoryIds: categoryIdsField,
});

export function getShopAdminEventMeta(eventType: string): {
  label: string;
  variant: "success" | "destructive" | "info" | "warning" | "secondary";
} {
  switch (eventType) {
    case "shop_created":
      return { label: "Shop created", variant: "info" };
    case "shop_updated":
      return { label: "Shop updated", variant: "secondary" };
    case "shop_verified":
      return { label: "Shop verified", variant: "success" };
    case "shop_unverified":
      return { label: "Verification removed", variant: "warning" };
    case "shop_published":
      return { label: "Shop published", variant: "success" };
    case "shop_unpublished":
      return { label: "Shop unpublished", variant: "warning" };
    case "shop_archived":
      return { label: "Shop archived", variant: "destructive" };
    case "shop_restored":
      return { label: "Restored to draft", variant: "info" };
    case "catalog_updated":
      return { label: "Catalogue updated", variant: "info" };
    case "schedule_updated":
      return { label: "Opening hours updated", variant: "info" };
    case "status_updated":
      return { label: "Live status updated", variant: "info" };
    case "availability_updated":
      return { label: "Item availability updated", variant: "info" };
    case "announcement_updated":
      return { label: "Announcement / offer updated", variant: "info" };
    case "announcement_moderated":
      return { label: "Announcement moderated", variant: "warning" };
    default:
      return { label: eventType, variant: "secondary" };
  }
}

export function mapShopMutationError(error: {
  code?: string;
  message?: string;
}): string {
  const code = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();
  if (code === "42501") {
    if (msg.includes("verify the shop before publishing")) {
      return "Verify the shop before publishing it publicly.";
    }
    if (msg.includes("restore an archived shop")) {
      return "Restore this archived shop to draft first.";
    }
    if (msg.includes("already")) {
      return error.message ?? "This shop is already in that state.";
    }
    return "You are not authorized to perform this shop action.";
  }
  if (code === "23505") {
    return "Another shop already uses that URL slug. Choose a different slug.";
  }
  if (code === "P0002") {
    return "This shop could not be found.";
  }
  if (code === "22023" && error.message) {
    return error.message;
  }
  return "We could not complete this shop update. Please review your input and try again.";
}
