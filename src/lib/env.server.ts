import "server-only";
import { z } from "zod";

const serverEnvSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  DATABASE_URL: z.string().min(1).optional(),
  AUTH_PROFILE_PROVISIONING_READY: z.enum(["true", "false"]).default("false"),
  AUTHORIZATION_CONTEXT_READY: z.enum(["true", "false"]).default("false"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/**
 * Server-only environment variables.
 * Protected by `server-only` so accidental import from a Client Component fails at build time.
 */
export const serverEnv: ServerEnv = serverEnvSchema.parse({
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || undefined,
  DATABASE_URL: process.env.DATABASE_URL || undefined,
  AUTH_PROFILE_PROVISIONING_READY: process.env.AUTH_PROFILE_PROVISIONING_READY,
  AUTHORIZATION_CONTEXT_READY: process.env.AUTHORIZATION_CONTEXT_READY,
});

export function requireSupabaseServiceRoleKey(): string {
  if (!serverEnv.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      "Missing SUPABASE_SERVICE_ROLE_KEY. This secret must only be configured in server environments."
    );
  }
  return serverEnv.SUPABASE_SERVICE_ROLE_KEY;
}
