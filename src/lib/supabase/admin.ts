import "server-only";
import { createClient } from "@supabase/supabase-js";
import { requireSupabasePublicEnv } from "@/lib/env";
import { requireSupabaseServiceRoleKey } from "@/lib/env.server";
import type { Database } from "@/types/database";

/**
 * Creates a privileged Supabase client using the service-role key.
 *
 * SECURITY:
 * - Guarded by `server-only` to prevent client bundle leakage.
 * - Bypasses PostgreSQL RLS; use ONLY for verified administrative workflows,
 *   background jobs, or audit logging after explicit server-side authorization checks.
 */
export function createSupabaseAdminClient() {
  const { url } = requireSupabasePublicEnv();
  const serviceRoleKey = requireSupabaseServiceRoleKey();

  return createClient<Database>(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
