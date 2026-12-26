import { z } from "zod";
import type { Enums } from "@/types/database.generated";

export const PROPOSED_SHOP_NAME_MAX = 120;
export const REQUEST_MESSAGE_MIN = 10;
export const REQUEST_MESSAGE_MAX = 1000;

export const SHOPKEEPER_RELATIONSHIPS = [
  "Owner",
  "Co-owner",
  "Manager",
  "Authorized staff",
  "Other",
] as const;

export type ShopkeeperRelationship = (typeof SHOPKEEPER_RELATIONSHIPS)[number];
export type RequestType = "existing" | "new";

const uuidSchema = z
  .string()
  .trim()
  .uuid("Select a valid listed shop from the directory.");

const proposedNameSchema = z
  .string()
  .trim()
  .min(2, "Enter the shop name (at least 2 characters).")
  .max(
    PROPOSED_SHOP_NAME_MAX,
    `Use no more than ${PROPOSED_SHOP_NAME_MAX} characters for the shop name.`
  );

const relationshipSchema = z
  .string()
  .trim()
  .refine(
    (value) =>
      value === "" ||
      (SHOPKEEPER_RELATIONSHIPS as readonly string[]).includes(value),
    "Select a valid relationship to the shop."
  );

const messageSchema = z
  .string()
  .trim()
  .min(
    REQUEST_MESSAGE_MIN,
    `Provide at least ${REQUEST_MESSAGE_MIN} characters explaining your request.`
  )
  .max(
    REQUEST_MESSAGE_MAX,
    `Keep your message under ${REQUEST_MESSAGE_MAX} characters.`
  );

export const shopkeeperRequestInputSchema = z
  .object({
    requestType: z.enum(["existing", "new"], {
      message: "Choose whether you are requesting an existing or new shop.",
    }),
    shopId: z.string().trim().optional().default(""),
    proposedShopName: z.string().trim().optional().default(""),
    relationship: relationshipSchema.optional().default(""),
    message: messageSchema,
  })
  .superRefine((value, ctx) => {
    if (value.requestType === "existing") {
      const checked = uuidSchema.safeParse(value.shopId);
      if (!checked.success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["shopId"],
          message:
            checked.error.issues[0]?.message ??
            "Select an existing campus shop.",
        });
      }
    } else {
      const checked = proposedNameSchema.safeParse(value.proposedShopName);
      if (!checked.success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["proposedShopName"],
          message:
            checked.error.issues[0]?.message ??
            "Enter the proposed shop name.",
        });
      }
    }
  });

export type ValidatedShopkeeperRequestInput = z.infer<
  typeof shopkeeperRequestInputSchema
>;

/**
 * Formats the final message persisted in `shopkeeper_access_requests.message`
 * without adding speculative database columns.
 */
export function composeRequestMessage(
  relationship: string,
  message: string
): string {
  const cleanRel = relationship.trim();
  const cleanMsg = message.trim();
  if (!cleanRel) return cleanMsg;
  return `Relationship: ${cleanRel}\n\n${cleanMsg}`;
}

export function getRequestStatusMeta(status: Enums<"request_status">): {
  label: string;
  variant: "warning" | "success" | "destructive" | "secondary";
} {
  if (status === "approved") {
    return { label: "Approved", variant: "success" };
  }
  if (status === "rejected") {
    return { label: "Rejected", variant: "destructive" };
  }
  if (status === "withdrawn") {
    return { label: "Withdrawn", variant: "secondary" };
  }
  return { label: "Pending review", variant: "warning" };
}
