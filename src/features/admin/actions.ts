"use server";

import { revalidatePath } from "next/cache";
import { appOrigin, getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { serverEnv } from "@/lib/env.server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  inviteShopkeeperCore,
  type InviteShopkeeperResult,
} from "./lib/invite-shopkeeper-core";

export type { InviteShopkeeperResult };

/**
 * Privileged administrator Server Action to invite a consenting shopkeeper.
 *
 * - Tracking reads/writes run through the admin's RLS-enforced server client.
 * - `createSupabaseAdminClient()` is invoked ONLY for `auth.admin.inviteUserByEmail`
 *   after independent server-side verification of active admin privileges.
 */
export async function inviteShopkeeper(
  formData: FormData
): Promise<InviteShopkeeperResult> {
  return inviteShopkeeperCore(formData, {
    getUser: getCurrentUser,
    isAuthorizationReady: () =>
      serverEnv.AUTHORIZATION_CONTEXT_READY === "true",
    getAuthorizationContext: getCurrentAuthorizationContext,
    reserveInvitation: async ({
      recipientEmail,
      recipientName,
      invitedBy,
      onboardingNote,
    }) => {
      const client = await createSupabaseServerClient();
      const { data, error } = await client
        .from("shopkeeper_invitations" as never)
        .insert({
          recipient_email: recipientEmail,
          recipient_name: recipientName,
          invited_by: invitedBy,
          consent_confirmed: true,
          onboarding_note: onboardingNote,
        } as never)
        .select("id")
        .single();

      if (error) {
        return { error: true, errorCode: error.code };
      }
      const row = data as { id?: string } | null;
      return row?.id ? { id: row.id } : { error: true };
    },
    sendAuthInvite: async ({ email, fullName }) => {
      const adminClient = createSupabaseAdminClient();
      const redirectTo = `${appOrigin()}/auth/invite`;
      const { data, error } = await adminClient.auth.admin.inviteUserByEmail(
        email,
        {
          data: { full_name: fullName },
          redirectTo,
        }
      );
      if (error) {
        return {
          error: {
            code: error.code,
            status: error.status,
            message: error.message,
          },
        };
      }
      return { authUserId: data.user?.id };
    },
    markInvitationSent: async ({ id, authUserId, sentAt, expiresAt }) => {
      const client = await createSupabaseServerClient();
      const { data, error } = await client
        .from("shopkeeper_invitations" as never)
        .update({
          status: "sent",
          auth_user_id: authUserId,
          sent_at: sentAt,
          expires_at: expiresAt,
          failure_code: null,
        } as never)
        .eq("id", id)
        .select("id")
        .maybeSingle();

      return { updated: !error && Boolean(data) };
    },
    markInvitationExisting: async (id) => {
      const client = await createSupabaseServerClient();
      await client
        .from("shopkeeper_invitations" as never)
        .update({
          status: "existing_account",
          failure_code: "existing_account",
        } as never)
        .eq("id", id);
    },
    markInvitationFailed: async (id, failureCode) => {
      const client = await createSupabaseServerClient();
      await client
        .from("shopkeeper_invitations" as never)
        .update({
          status: "failed",
          failure_code: failureCode,
        } as never)
        .eq("id", id);
    },
    revalidate: () => {
      revalidatePath("/admin/shopkeepers/invite");
    },
  });
}
