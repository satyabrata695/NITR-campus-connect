"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { authErrorMessage, passwordPairSchema } from "./lib/validation";

export interface CompleteInviteResult {
  error?: string;
  destination?: string;
}

/**
 * Establishes the invited shopkeeper's password.
 *
 * Security guarantees:
 * - The HttpOnly `nitr_invite_session` marker is NEVER sufficient on its own.
 * - Requires ALL FOUR checks before updating the password:
 *   1. Valid authenticated user from `supabase.auth.getUser()`.
 *   2. User is a genuine Supabase invitation recipient (`Boolean(user.invited_at)`).
 *   3. `nitr_invite_session` cookie matches `user.id` exactly.
 *   4. PostgreSQL confirms a live, non-expired `sent` row in
 *      `public.shopkeeper_invitations` for `auth.uid()` + JWT email via
 *      `has_active_shopkeeper_invitation()`.
 * - Always redirects to `/account?welcome=invited`, never to `/shopkeeper`.
 */
export async function completeInvitePassword(
  formData: FormData
): Promise<CompleteInviteResult> {
  const checked = passwordPairSchema.safeParse({
    password:
      typeof formData.get("password") === "string"
        ? String(formData.get("password"))
        : "",
    confirmPassword:
      typeof formData.get("confirmPassword") === "string"
        ? String(formData.get("confirmPassword"))
        : "",
  });

  if (!checked.success) {
    return {
      error:
        checked.error.issues[0]?.message ??
        "Choose a valid password and confirm it.",
    };
  }

  const cookieStore = await cookies();
  const markerUserId = cookieStore.get("nitr_invite_session")?.value ?? "";
  if (!markerUserId) {
    return {
      error:
        "This invitation session is missing or expired. Open your invitation link again or ask an administrator for a new invite.",
    };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data: userData, error: userError } = await supabase.auth.getUser();
    const user = userData?.user;
    if (
      userError ||
      !user ||
      !user.invited_at ||
      markerUserId !== user.id
    ) {
      cookieStore.delete("nitr_invite_session");
      return {
        error:
          "Your invitation session is invalid or expired. Ask an administrator to send a new invitation.",
      };
    }

    const { data: hasActiveInvite, error: inviteCheckError } =
      await supabase.rpc("has_active_shopkeeper_invitation" as never);
    if (inviteCheckError || hasActiveInvite !== true) {
      cookieStore.delete("nitr_invite_session");
      return {
        error:
          "No active pending invitation was found for this account. If you already activated your account, please sign in normally.",
      };
    }

    const { error: updateError } = await supabase.auth.updateUser({
      password: checked.data.password,
    });
    if (updateError) {
      return { error: authErrorMessage(updateError) };
    }

    cookieStore.delete("nitr_invite_session");

    // Transition the recipient's own 'sent' invitation record to 'activated'.
    await supabase.rpc("mark_own_shopkeeper_invitation_activated" as never);

    revalidatePath("/", "layout");
    return { destination: "/account?welcome=invited" };
  } catch {
    return { error: "Unable to connect. Please try again shortly." };
  }
}
