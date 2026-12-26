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
 * Establishes the invited shopkeeper's password using a server-verified
 * invitation session (`nitr_invite_session` HttpOnly marker + `getUser()`).
 * Always redirects to `/account?welcome=invited`, never to `/shopkeeper`.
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
  if (cookieStore.get("nitr_invite_session")?.value !== "1") {
    return {
      error:
        "This invitation session is missing or expired. Open your invitation link again or ask an administrator for a new invite.",
    };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
      cookieStore.delete("nitr_invite_session");
      return {
        error:
          "Your invitation session has expired. Ask an administrator to send a new invitation.",
      };
    }

    const { error: updateError } = await supabase.auth.updateUser({
      password: checked.data.password,
    });
    if (updateError) {
      return { error: authErrorMessage(updateError) };
    }

    cookieStore.delete("nitr_invite_session");

    // Best-effort activation status reconciliation (non-blocking if migration pending).
    try {
      await supabase.rpc("mark_own_shopkeeper_invitation_activated" as never);
    } catch {
      /* Non-blocking reconciliation. */
    }

    revalidatePath("/", "layout");
    return { destination: "/account?welcome=invited" };
  } catch {
    return { error: "Unable to connect. Please try again shortly." };
  }
}
