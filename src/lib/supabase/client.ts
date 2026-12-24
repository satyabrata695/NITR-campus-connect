import { createBrowserClient } from "@supabase/ssr";
import { requireSupabasePublicEnv } from "@/lib/env";
import type { Database } from "@/types/database";

type SupabaseBrowserClient = ReturnType<typeof createBrowserClient<Database>>;

let browserClient: SupabaseBrowserClient | undefined;

/**
 * Returns a singleton Supabase client for Client Components and Realtime subscriptions.
 * Uses only the public anon/publishable key; all data access is governed by PostgreSQL RLS.
 */
export function createSupabaseBrowserClient(): SupabaseBrowserClient {
  if (!browserClient) {
    const { url, anonKey } = requireSupabasePublicEnv();
    browserClient = createBrowserClient<Database>(url, anonKey);
  }
  return browserClient;
}
