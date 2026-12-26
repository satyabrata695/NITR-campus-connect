"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/features/auth/lib/server";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { serverEnv } from "@/lib/env.server";
import type { Tables } from "@/types/database.generated";
import {
  updateProfileNameCore,
  type UpdateProfileNameResult,
} from "./lib/update-profile-name";

export type { UpdateProfileNameResult };

/**
 * Updates only `profiles.full_name` for the currently authenticated active user
 * using the request-scoped Supabase client under Step 10 RLS & column grants.
 */
export async function updateProfileName(
  formData: FormData
): Promise<UpdateProfileNameResult> {
  return updateProfileNameCore(formData, {
    getUser: getCurrentUser,
    isAuthorizationReady: () =>
      serverEnv.AUTHORIZATION_CONTEXT_READY === "true",
    getAuthorizationContext: getCurrentAuthorizationContext,
    persistFullName: async (userId, fullName) => {
      const client = await createSupabaseServerClient();
      const { data, error } = await client
        .from("profiles")
        .update({ full_name: fullName } as never)
        .eq("id", userId)
        .select("full_name")
        .maybeSingle();

      if (error) {
        return {
          updated: false,
          error: "We could not save your name right now. Please try again.",
        };
      }
      const row = data as Pick<Tables<"profiles">, "full_name"> | null;
      return { updated: Boolean(row) };
    },
    revalidate: () => {
      revalidatePath("/", "layout");
      revalidatePath("/account");
    },
  });
}
