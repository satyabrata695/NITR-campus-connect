import { z } from "zod";

export const INVITE_NAME_MAX = 120;
export const INVITE_NOTE_MAX = 500;
export const INVITE_EXPIRY_HOURS = 24;

export type InvitationStatus =
  | "requested"
  | "sent"
  | "failed"
  | "activated"
  | "existing_account"
  | "expired"
  | "revoked";

export const shopkeeperInviteSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, "Enter the shopkeeper's full name.")
    .max(INVITE_NAME_MAX, `Use no more than ${INVITE_NAME_MAX} characters.`),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "Enter a valid email address.")
    .email("Enter a valid email address."),
  onboardingNote: z
    .string()
    .trim()
    .max(INVITE_NOTE_MAX, `Keep notes under ${INVITE_NOTE_MAX} characters.`)
    .optional()
    .default(""),
  consentConfirmed: z
    .boolean()
    .refine(
      (v) => v === true,
      "Confirm that the shopkeeper has agreed to be invited."
    ),
});

export type ValidatedShopkeeperInvite = z.infer<typeof shopkeeperInviteSchema>;

export function isExistingUserAuthError(
  error: { code?: string; status?: number; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  if (
    error.code === "email_exists" ||
    error.code === "user_already_exists"
  ) {
    return true;
  }
  const msg = (error.message ?? "").toLowerCase();
  return (
    error.status === 422 &&
    (msg.includes("already been registered") ||
      msg.includes("already exists") ||
      msg.includes("already registered"))
  );
}

export function sanitizeInviteFailureCode(
  error: { code?: string; status?: number } | null | undefined
): string {
  if (!error) return "provider_error";
  if (
    error.status === 429 ||
    error.code === "over_email_send_rate_limit" ||
    error.code === "over_request_rate_limit"
  ) {
    return "rate_limited";
  }
  if (error.code === "validation_failed" || error.status === 400) {
    return "invalid_recipient";
  }
  if (error.status && error.status >= 500) {
    return "provider_unavailable";
  }
  return "delivery_failed";
}

export function friendlyInviteFailureMessage(failureCode: string): string {
  if (failureCode === "rate_limited") {
    return "Email sending rate limit reached. Please wait before sending another invitation.";
  }
  if (failureCode === "invalid_recipient") {
    return "The email address could not be accepted by the authentication provider.";
  }
  return "We could not send the invitation email right now. Please try again shortly.";
}

export function getInvitationStatusMeta(
  status: InvitationStatus,
  expiresAt?: string | null
): {
  label: string;
  stageNote: string;
  variant:
    | "secondary"
    | "info"
    | "warning"
    | "success"
    | "accent"
    | "destructive";
} {
  if (
    status === "sent" &&
    expiresAt &&
    !Number.isNaN(new Date(expiresAt).getTime()) &&
    new Date(expiresAt).getTime() < Date.now()
  ) {
    return {
      label: "Expired",
      stageNote: "Invitation link expired before activation.",
      variant: "warning",
    };
  }
  switch (status) {
    case "requested":
      return {
        label: "Requested",
        stageNote: "Invitation queued; delivery not yet confirmed.",
        variant: "secondary",
      };
    case "sent":
      return {
        label: "Invitation sent",
        stageNote: "Awaiting recipient activation and password setup.",
        variant: "info",
      };
    case "activated":
      return {
        label: "Account activated",
        stageNote: "Awaiting Step 16 business verification and shop assignment.",
        variant: "success",
      };
    case "existing_account":
      return {
        label: "Existing account",
        stageNote: "Account already exists; enroll via /shopkeeper-request or Step 16.",
        variant: "accent",
      };
    case "failed":
      return {
        label: "Delivery failed",
        stageNote: "Email delivery failed; safe to retry.",
        variant: "destructive",
      };
    case "expired":
      return {
        label: "Expired",
        stageNote: "Invitation link expired before activation.",
        variant: "warning",
      };
    case "revoked":
      return {
        label: "Revoked",
        stageNote: "Invitation cancelled by an administrator.",
        variant: "secondary",
      };
  }
}
