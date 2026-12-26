import "server-only";
import { cache } from "react";
import type { User } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { getAuthorizedImageUrl } from "@/features/media/lib/authorized-url";
import { serverEnv } from "@/lib/env.server";
import type { Tables } from "@/types/database.generated";
import { getUserInitials } from "./validation";

export type StudentProfileRow = Pick<
  Tables<"profiles">,
  | "id"
  | "full_name"
  | "role"
  | "account_status"
  | "avatar_storage_path"
  | "created_at"
  | "updated_at"
>;

export type CurrentUserProfileResult =
  | { status: "unauthenticated" }
  | {
      status: "ok";
      user: User;
      profile: StudentProfileRow;
      avatarUrl: string | null;
    }
  | { status: "missing_profile"; user: User }
  | { status: "error"; user: User; errorMessage: string };

/**
 * Fetches the authenticated user's own `profiles` row using the caller's
 * request-scoped Supabase client under RLS (never the service-role client).
 */
export const getCurrentUserProfile = cache(
  async (): Promise<CurrentUserProfileResult> => {
    const user = await getCurrentUser();
    if (!user) return { status: "unauthenticated" };

    try {
      const client = await createSupabaseServerClient();
      const { data, error } = await client
        .from("profiles")
        .select(
          "id, full_name, role, account_status, avatar_storage_path, created_at, updated_at"
        )
        .eq("id", user.id)
        .maybeSingle();

      if (error) {
        return {
          status: "error",
          user,
          errorMessage:
            "We could not load your profile right now. Please refresh or try again shortly.",
        };
      }

      const profile = data as StudentProfileRow | null;
      if (!profile) {
        return { status: "missing_profile", user };
      }

      let avatarUrl: string | null = null;
      if (profile.avatar_storage_path) {
        const signed = await getAuthorizedImageUrl(profile.avatar_storage_path);
        avatarUrl = signed?.url ?? null;
      }

      return { status: "ok", user, profile, avatarUrl };
    } catch {
      return {
        status: "error",
        user,
        errorMessage:
          "We could not connect to load your profile. Please try again shortly.",
      };
    }
  }
);

export interface HeaderAccountSummary {
  signedIn: boolean;
  account?: {
    displayName: string;
    initials: string;
    avatarUrl: string | null;
  };
  managementArea?: "admin" | "shopkeeper";
}

/**
 * Builds the lightweight navigation summary for the shared SiteHeader.
 * Management links depend strictly on trusted server-side authorization.
 */
export const getHeaderAccountSummary = cache(
  async (): Promise<HeaderAccountSummary> => {
    const profileResult = await getCurrentUserProfile();
    if (profileResult.status === "unauthenticated") {
      return { signedIn: false };
    }

    const context =
      serverEnv.AUTHORIZATION_CONTEXT_READY === "true"
        ? await getCurrentAuthorizationContext()
        : null;

    const managementArea =
      context?.account_status === "active" && context.role === "admin"
        ? "admin"
        : context?.account_status === "active" &&
            context.role === "shopkeeper" &&
            context.assignments.some((a) => a.publication_status !== "archived")
          ? "shopkeeper"
          : undefined;

    const fullName =
      profileResult.status === "ok"
        ? (profileResult.profile.full_name ?? "")
        : "";
    const displayName = fullName.trim() || "My account";
    const initials = getUserInitials(fullName, profileResult.user.email);
    const avatarUrl =
      profileResult.status === "ok" ? profileResult.avatarUrl : null;

    return {
      signedIn: true,
      account: {
        displayName,
        initials,
        avatarUrl,
      },
      managementArea,
    };
  }
);
