import { hasPermission, type AuthorizationContext } from "@/features/authorization/permissions";
import {
  friendlyInviteFailureMessage,
  INVITE_EXPIRY_HOURS,
  isExistingUserAuthError,
  sanitizeInviteFailureCode,
  shopkeeperInviteSchema,
} from "./invitation-validation";

export type InviteShopkeeperOutcome =
  | "sent"
  | "sent_partial"
  | "existing_account";

export interface InviteShopkeeperResult {
  ok: boolean;
  outcome?: InviteShopkeeperOutcome;
  invitationId?: string;
  recipientEmail?: string;
  recipientName?: string;
  message?: string;
  error?: string;
  duplicate?: boolean;
}

export interface InviteShopkeeperDeps {
  getUser: () => Promise<{ id: string } | null>;
  isAuthorizationReady: () => boolean;
  getAuthorizationContext: () => Promise<AuthorizationContext | null>;
  reserveInvitation: (payload: {
    recipientEmail: string;
    recipientName: string;
    invitedBy: string;
    onboardingNote: string | null;
  }) => Promise<{ id?: string; errorCode?: string; error?: boolean }>;
  sendAuthInvite: (payload: {
    email: string;
    fullName: string;
  }) => Promise<{
    authUserId?: string;
    error?: { code?: string; status?: number; message?: string } | null;
  }>;
  markInvitationSent: (payload: {
    id: string;
    authUserId: string | null;
    sentAt: string;
    expiresAt: string;
  }) => Promise<{ updated: boolean }>;
  markInvitationExisting: (id: string) => Promise<void>;
  markInvitationFailed: (id: string, failureCode: string) => Promise<void>;
  revalidate: () => void;
}

/**
 * Pure, unit-testable core for administrator-initiated shopkeeper invitations.
 *
 * Security guarantees:
 * - Independently verifies active administrator session & `shopkeepers:invite`.
 * - Ignores any client-supplied role, account_status, shop_id, or invited_by.
 * - Reserves a DB row first to block simultaneous/duplicate active invites.
 * - Never returns passwords, invitation links, or raw auth tokens.
 * - Never modifies existing accounts when an email is already registered.
 */
export async function inviteShopkeeperCore(
  formData: FormData,
  deps: InviteShopkeeperDeps
): Promise<InviteShopkeeperResult> {
  const consentRaw = formData.get("consentConfirmed");
  const consentConfirmed =
    consentRaw === "true" || consentRaw === "on" || consentRaw === "1";

  const checked = shopkeeperInviteSchema.safeParse({
    fullName:
      typeof formData.get("fullName") === "string"
        ? String(formData.get("fullName"))
        : "",
    email:
      typeof formData.get("email") === "string"
        ? String(formData.get("email"))
        : "",
    onboardingNote:
      typeof formData.get("onboardingNote") === "string"
        ? String(formData.get("onboardingNote"))
        : "",
    consentConfirmed,
  });

  if (!checked.success) {
    return {
      ok: false,
      error:
        checked.error.issues[0]?.message ??
        "Check the invitation details and try again.",
    };
  }

  const user = await deps.getUser();
  if (!user) {
    return { ok: false, error: "Administrator sign-in is required." };
  }

  if (!deps.isAuthorizationReady()) {
    return {
      ok: false,
      error: "Administrator authorization is not enabled in this environment.",
    };
  }

  const context = await deps.getAuthorizationContext();
  if (
    !context ||
    context.user_id !== user.id ||
    context.role !== "admin" ||
    context.account_status !== "active" ||
    !hasPermission(context, "shopkeepers:invite")
  ) {
    return {
      ok: false,
      error: "You are not authorized to send shopkeeper invitations.",
    };
  }

  const { email, fullName, onboardingNote } = checked.data;

  // Step A: Reserve tracking record first (enforces active-email uniqueness).
  let invitationId: string;
  try {
    const reserved = await deps.reserveInvitation({
      recipientEmail: email,
      recipientName: fullName,
      invitedBy: user.id,
      onboardingNote: onboardingNote || null,
    });
    if (reserved.errorCode === "23505") {
      return {
        ok: false,
        duplicate: true,
        error:
          "An active invitation already exists for this email address. Wait for activation or expiry before inviting again.",
      };
    }
    if (reserved.error || !reserved.id) {
      return {
        ok: false,
        error:
          "We could not create the invitation tracking record right now. No email was sent.",
      };
    }
    invitationId = reserved.id;
  } catch {
    return {
      ok: false,
      error:
        "We could not create the invitation tracking record right now. No email was sent.",
    };
  }

  // Step B: Trigger Supabase Auth invitation email (passes ONLY full_name).
  let authResult: {
    authUserId?: string;
    error?: { code?: string; status?: number; message?: string } | null;
  };
  try {
    authResult = await deps.sendAuthInvite({ email, fullName });
  } catch {
    await deps.markInvitationFailed(invitationId, "network_error").catch(() => {});
    deps.revalidate();
    return {
      ok: false,
      error: "Unable to contact the authentication provider. Please try again.",
    };
  }

  // Step C: Reconcile outcome accurately.
  if (authResult.error) {
    if (isExistingUserAuthError(authResult.error)) {
      await deps.markInvitationExisting(invitationId).catch(() => {});
      deps.revalidate();
      return {
        ok: true,
        outcome: "existing_account",
        invitationId,
        recipientEmail: email,
        recipientName: fullName,
        message:
          "An account with this email already exists on Campus Connect. No duplicate account was created and existing credentials, role, and profile were left unchanged. Ask the shopkeeper to sign in and submit a request at /shopkeeper-request, or assign their shop in Step 16.",
      };
    }

    const code = sanitizeInviteFailureCode(authResult.error);
    await deps.markInvitationFailed(invitationId, code).catch(() => {});
    deps.revalidate();
    return {
      ok: false,
      error: friendlyInviteFailureMessage(code),
    };
  }

  const now = new Date();
  const expires = new Date(
    now.getTime() + INVITE_EXPIRY_HOURS * 60 * 60 * 1000
  );

  try {
    const updated = await deps.markInvitationSent({
      id: invitationId,
      authUserId: authResult.authUserId ?? null,
      sentAt: now.toISOString(),
      expiresAt: expires.toISOString(),
    });
    deps.revalidate();

    if (!updated.updated) {
      return {
        ok: true,
        outcome: "sent_partial",
        invitationId,
        recipientEmail: email,
        recipientName: fullName,
        message:
          "The invitation email was dispatched by Supabase Auth, but updating the local tracking status failed. Refresh the list to reconcile before retrying.",
      };
    }

    return {
      ok: true,
      outcome: "sent",
      invitationId,
      recipientEmail: email,
      recipientName: fullName,
      message:
        "Invitation email sent. Once the shopkeeper confirms their email and sets a password, their account will remain a standard Campus Member until approved and assigned in Step 16.",
    };
  } catch {
    deps.revalidate();
    return {
      ok: true,
      outcome: "sent_partial",
      invitationId,
      recipientEmail: email,
      recipientName: fullName,
      message:
        "The invitation email was dispatched by Supabase Auth, but updating the local tracking status failed. Refresh the list to reconcile before retrying.",
    };
  }
}
