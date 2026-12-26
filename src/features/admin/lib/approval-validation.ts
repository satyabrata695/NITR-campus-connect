import { z } from "zod";
import type { Enums } from "@/types/database.generated";

export const ADMIN_NOTE_MAX = 500;
export const REJECTION_REASON_MIN = 5;
export const REJECTION_REASON_MAX = 500;

export const SHOP_TYPE_OPTIONS: Array<{
  value: Enums<"shop_type">;
  label: string;
}> = [
  { value: "restaurant", label: "Restaurant" },
  { value: "cafe-canteen", label: "Café / Canteen" },
  { value: "retail-store", label: "Retail / Grocery / Stationery" },
  { value: "print-stationery", label: "Printing & Stationery" },
  { value: "repair-service", label: "Repair / Campus Service" },
];

export const CATALOG_MODE_OPTIONS: Array<{
  value: Enums<"catalog_mode">;
  label: string;
}> = [
  { value: "menu", label: "Menu & Prices (food / drinks)" },
  { value: "products", label: "Products & Supplies" },
  { value: "services", label: "Services & Rates" },
];

export const ASSIGNMENT_ROLE_OPTIONS: Array<{
  value: Enums<"assignment_role">;
  label: string;
}> = [
  { value: "manager", label: "Manager" },
  { value: "editor", label: "Editor" },
];

const uuidSchema = z.string().trim().uuid("Invalid identifier.");
const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9]+(-[a-z0-9]+)*$/,
    "Slug must contain lowercase letters, numbers, and single hyphens only."
  )
  .max(100, "Slug must be 100 characters or fewer.");

const optionalNoteSchema = z
  .string()
  .trim()
  .max(ADMIN_NOTE_MAX, `Keep notes under ${ADMIN_NOTE_MAX} characters.`)
  .optional()
  .default("");

export const approveRequestSchema = z
  .object({
    requestId: uuidSchema,
    isNewShopRequest: z.boolean(),
    resolutionMode: z.enum(["existing", "draft"]),
    assignShopId: z.string().trim().optional().default(""),
    draftName: z.string().trim().optional().default(""),
    draftSlug: z.string().trim().toLowerCase().optional().default(""),
    draftShopType: z
      .enum([
        "restaurant",
        "cafe-canteen",
        "retail-store",
        "print-stationery",
        "repair-service",
      ])
      .optional(),
    draftCatalogMode: z
      .enum(["menu", "products", "services"])
      .optional()
      .default("menu"),
    assignmentRole: z.enum(["manager", "editor"]).default("manager"),
    verificationConfirmed: z
      .boolean()
      .refine(
        (v) => v === true,
        "Confirm that you have manually verified the applicant's ownership or management authority."
      ),
    verificationNote: optionalNoteSchema,
  })
  .superRefine((val, ctx) => {
    if (!val.isNewShopRequest || val.resolutionMode === "existing") {
      if (!uuidSchema.safeParse(val.assignShopId).success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["assignShopId"],
          message: "Select a valid non-archived shop to assign.",
        });
      }
    } else {
      if (val.draftName.length < 2 || val.draftName.length > 120) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["draftName"],
          message: "Enter a draft shop name between 2 and 120 characters.",
        });
      }
      const slugCheck = slugSchema.safeParse(val.draftSlug);
      if (!slugCheck.success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["draftSlug"],
          message:
            slugCheck.error.issues[0]?.message ?? "Enter a valid shop slug.",
        });
      }
      if (!val.draftShopType) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["draftShopType"],
          message: "Select a shop type for the minimal draft listing.",
        });
      }
    }
  });

export const rejectRequestSchema = z.object({
  requestId: uuidSchema,
  rejectionReason: z
    .string()
    .trim()
    .min(
      REJECTION_REASON_MIN,
      `Provide a clear rejection reason (at least ${REJECTION_REASON_MIN} characters).`
    )
    .max(
      REJECTION_REASON_MAX,
      `Keep the rejection reason under ${REJECTION_REASON_MAX} characters.`
    ),
});

export const assignShopkeeperSchema = z.object({
  userId: uuidSchema,
  shopId: uuidSchema,
  assignmentRole: z.enum(["manager", "editor"]).default("manager"),
  sourceInvitationId: z
    .string()
    .trim()
    .optional()
    .default("")
    .refine(
      (v) => v === "" || uuidSchema.safeParse(v).success,
      "Invalid invitation identifier."
    ),
  verificationConfirmed: z
    .boolean()
    .refine(
      (v) => v === true,
      "Confirm that you have manually verified the user's relationship to this shop."
    ),
  verificationNote: optionalNoteSchema,
});

export const revokeAssignmentSchema = z.object({
  assignmentId: uuidSchema,
  revocationNote: optionalNoteSchema,
});

export function slugifyShopName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function mapAdminRpcError(
  error: { code?: string; message?: string } | null | undefined,
  fallback: string
): string {
  if (!error) return fallback;
  const msg = (error.message ?? "").toLowerCase();
  if (error.code === "23505") {
    if (msg.includes("slug")) {
      return "A shop with this URL slug already exists. Choose a unique slug.";
    }
    if (msg.includes("assignment")) {
      return "This user already has an active assignment for that shop.";
    }
    return "A conflicting record already exists.";
  }
  if (error.code === "P0002") {
    return "The requested record could not be found.";
  }
  if (msg.includes("no longer pending")) {
    return "This request has already been reviewed and is no longer pending.";
  }
  if (msg.includes("own request") || msg.includes("themselves")) {
    return "Administrators cannot approve or assign shops to their own account.";
  }
  if (msg.includes("not eligible")) {
    return "This user account is suspended, disabled, or otherwise ineligible for shopkeeper assignment.";
  }
  if (msg.includes("invitation must be activated")) {
    return "Only activated invitation accounts belonging to the selected user can be assigned here.";
  }
  if (msg.includes("archived")) {
    return "Archived shops cannot be assigned.";
  }
  if (msg.includes("not currently active")) {
    return "This assignment is already revoked or inactive.";
  }
  if (error.code === "42501") {
    return "You are not authorized to perform this administrative action.";
  }
  return fallback;
}
