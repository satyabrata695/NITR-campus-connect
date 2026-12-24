import "server-only";
import {
  getSupabasePublicConfigStatus,
  requireSupabasePublicEnv,
} from "@/lib/env";
import { serverEnv } from "@/lib/env.server";
import { createSupabaseServerClient } from "./server";

export type SupabaseConnectionStatus =
  | "connected"
  | "unconfigured"
  | "invalid_config"
  | "auth_failed"
  | "unreachable";

export interface SupabaseHealthReport {
  status: SupabaseConnectionStatus;
  configured: boolean;
  urlValid: boolean;
  clientInitialized: boolean;
  reachable: boolean;
  apiKeyAccepted: boolean;
  serviceRoleConfigured: boolean;
  message: string;
  timestamp: string;
}

/**
 * Performs a safe, read-only Supabase connectivity check without requiring any
 * application tables to exist and without exposing any credentials or host URLs.
 */
export async function verifySupabaseConnection(): Promise<SupabaseHealthReport> {
  const timestamp = new Date().toISOString();
  const config = getSupabasePublicConfigStatus();
  const serviceRoleConfigured = Boolean(serverEnv.SUPABASE_SERVICE_ROLE_KEY);

  if (!config.hasUrl || !config.hasAnonKey || config.isPlaceholder) {
    return {
      status: "unconfigured",
      configured: false,
      urlValid: config.urlValid,
      clientInitialized: false,
      reachable: false,
      apiKeyAccepted: false,
      serviceRoleConfigured,
      message:
        "Supabase public environment variables are not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local.",
      timestamp,
    };
  }

  if (!config.urlValid) {
    return {
      status: "invalid_config",
      configured: true,
      urlValid: false,
      clientInitialized: false,
      reachable: false,
      apiKeyAccepted: false,
      serviceRoleConfigured,
      message:
        "NEXT_PUBLIC_SUPABASE_URL is not a valid HTTPS Supabase project URL.",
      timestamp,
    };
  }

  let clientInitialized = false;
  try {
    await createSupabaseServerClient();
    clientInitialized = true;
  } catch {
    return {
      status: "invalid_config",
      configured: true,
      urlValid: true,
      clientInitialized: false,
      reachable: false,
      apiKeyAccepted: false,
      serviceRoleConfigured,
      message: "Supabase server client failed to initialize.",
      timestamp,
    };
  }

  const { url, anonKey } = requireSupabasePublicEnv();
  const baseUrl = url.replace(/\/+$/, "");

  try {
    // Query Auth settings — works with 0 tables and validates both legacy anon keys
    // and newer sb_publishable_... keys (unlike /rest/v1/, which requires a secret key
    // for OpenAPI schema inspection on newer Supabase projects).
    const authResponse = await fetch(`${baseUrl}/auth/v1/settings`, {
      method: "GET",
      headers: {
        apikey: anonKey,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });

    if (authResponse.status === 401 || authResponse.status === 403) {
      return {
        status: "auth_failed",
        configured: true,
        urlValid: true,
        clientInitialized,
        reachable: true,
        apiKeyAccepted: false,
        serviceRoleConfigured,
        message:
          "Supabase project is reachable, but NEXT_PUBLIC_SUPABASE_ANON_KEY was rejected (401/403).",
        timestamp,
      };
    }

    if (!authResponse.ok) {
      return {
        status: "unreachable",
        configured: true,
        urlValid: true,
        clientInitialized,
        reachable: false,
        apiKeyAccepted: false,
        serviceRoleConfigured,
        message: `Supabase Auth settings endpoint returned HTTP ${authResponse.status}.`,
        timestamp,
      };
    }

    return {
      status: "connected",
      configured: true,
      urlValid: true,
      clientInitialized,
      reachable: true,
      apiKeyAccepted: true,
      serviceRoleConfigured,
      message:
        "Successfully connected to Supabase project. Ready for Step 7 schema and migrations.",
      timestamp,
    };
  } catch {
    return {
      status: "unreachable",
      configured: true,
      urlValid: true,
      clientInitialized,
      reachable: false,
      apiKeyAccepted: false,
      serviceRoleConfigured,
      message:
        "Unable to reach the configured Supabase project. Check network access and NEXT_PUBLIC_SUPABASE_URL.",
      timestamp,
    };
  }
}
