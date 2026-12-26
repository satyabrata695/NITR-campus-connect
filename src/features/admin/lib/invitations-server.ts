import "server-only";
import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { hasPermission } from "@/features/authorization/permissions";
import { serverEnv } from "@/lib/env.server";
import type { InvitationStatus } from "./invitation-validation";

export interface ShopkeeperInvitationRecord {
  id: string;
  recipientEmail: string;
  recipientName: string;
  status: InvitationStatus;
  onboardingNote: string | null;
  failureCode: string | null;
  sentAt: string | null;
  expiresAt: string | null;
  activatedAt: string | null;
  createdAt: string;
}

export type ShopkeeperInvitationsResult =
  | { status: "unauthorized" }
  | { status: "ok"; invitations: ShopkeeperInvitationRecord[] }
  | { status: "error"; errorMessage: string };

interface RawInvitationRow {
  id: string;
  recipient_email: string;
  recipient_name: string;
  status: InvitationStatus;
  onboarding_note: string | null;
  failure_code: string | null;
  sent_at: string | null;
  expires_at: string | null;
  activated_at: string | null;
  created_at: string;
}

/**
 * Loads recent administrator-initiated shopkeeper invitations using the
 * caller's RLS-enforced Supabase client (never service_role).
 */
export const getShopkeeperInvitations = cache(
  async (): Promise<ShopkeeperInvitationsResult> => {
    const user = await getCurrentUser();
    if (!user || serverEnv.AUTHORIZATION_CONTEXT_READY !== "true") {
      return { status: "unauthorized" };
    }
    const context = await getCurrentAuthorizationContext();
    if (!hasPermission(context, "shopkeepers:invite")) {
      return { status: "unauthorized" };
    }

    try {
      const client = await createSupabaseServerClient();
      const { data, error } = await client
        .from("shopkeeper_invitations" as never)
        .select(
          "id, recipient_email, recipient_name, status, onboarding_note, failure_code, sent_at, expires_at, activated_at, created_at"
        )
        .order("created_at", { ascending: false })
        .limit(50);

      if (error) {
        return {
          status: "error",
          errorMessage:
            "Invitation tracking records are unavailable right now. Ensure the Step 15 migration has been applied.",
        };
      }

      const rows = (data ?? []) as unknown as RawInvitationRow[];
      const invitations: ShopkeeperInvitationRecord[] = rows.map((row) => ({
        id: row.id,
        recipientEmail: row.recipient_email,
        recipientName: row.recipient_name,
        status: row.status,
        onboardingNote: row.onboarding_note,
        failureCode: row.failure_code,
        sentAt: row.sent_at,
        expiresAt: row.expires_at,
        activatedAt: row.activated_at,
        createdAt: row.created_at,
      }));

      return { status: "ok", invitations };
    } catch {
      return {
        status: "error",
        errorMessage:
          "We could not load invitation records right now. Please try again shortly.",
      };
    }
  }
);
