import { z } from "zod";

const publicEnvSchema = z.object({
  NEXT_PUBLIC_APP_NAME: z.string().default("NITR Campus Connect"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_SUPABASE_URL: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional(),
  NEXT_PUBLIC_MAP_DEFAULT_LAT: z.coerce.number().default(22.253),
  NEXT_PUBLIC_MAP_DEFAULT_LNG: z.coerce.number().default(84.9016),
  NEXT_PUBLIC_MAP_DEFAULT_ZOOM: z.coerce.number().int().default(16),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

/**
 * Validated client-safe environment variables.
 * Only NEXT_PUBLIC_* keys are ever exposed here.
 */
export const publicEnv: PublicEnv = publicEnvSchema.parse({
  NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME?.trim() || undefined,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL?.trim() || undefined,
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || undefined,
  NEXT_PUBLIC_SUPABASE_ANON_KEY:
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY?.trim() ||
    undefined,
  NEXT_PUBLIC_MAP_DEFAULT_LAT: process.env.NEXT_PUBLIC_MAP_DEFAULT_LAT,
  NEXT_PUBLIC_MAP_DEFAULT_LNG: process.env.NEXT_PUBLIC_MAP_DEFAULT_LNG,
  NEXT_PUBLIC_MAP_DEFAULT_ZOOM: process.env.NEXT_PUBLIC_MAP_DEFAULT_ZOOM,
});

const PLACEHOLDER_URL_MARKERS = ["your-project-ref", "example.supabase.co"];
const PLACEHOLDER_KEY_MARKERS = [
  "your-supabase-anon",
  "your-anon-key",
  "your-publishable-key",
];

export interface SupabasePublicConfigStatus {
  hasUrl: boolean;
  hasAnonKey: boolean;
  urlValid: boolean;
  isPlaceholder: boolean;
  isReady: boolean;
}

export function isValidSupabaseUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "https:") return Boolean(parsed.hostname);
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Inspects public Supabase env readiness without exposing any key or URL values.
 */
export function getSupabasePublicConfigStatus(): SupabasePublicConfigStatus {
  const url = publicEnv.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  const hasUrl = Boolean(url);
  const hasAnonKey = Boolean(anonKey);
  const urlValid = isValidSupabaseUrl(url);

  const isPlaceholderUrl =
    Boolean(url) &&
    PLACEHOLDER_URL_MARKERS.some((marker) =>
      url!.toLowerCase().includes(marker)
    );
  const isPlaceholderKey =
    Boolean(anonKey) &&
    PLACEHOLDER_KEY_MARKERS.some((marker) =>
      anonKey!.toLowerCase().includes(marker)
    );
  const isPlaceholder = isPlaceholderUrl || isPlaceholderKey;

  return {
    hasUrl,
    hasAnonKey,
    urlValid,
    isPlaceholder,
    isReady: hasUrl && hasAnonKey && urlValid && !isPlaceholder,
  };
}

export function requireSupabasePublicEnv(): {
  url: string;
  anonKey: string;
} {
  const status = getSupabasePublicConfigStatus();

  if (!status.hasUrl || !status.hasAnonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY. Configure them in .env.local."
    );
  }

  if (status.isPlaceholder) {
    throw new Error(
      "Supabase environment variables still contain placeholder values. Update .env.local with your Supabase project credentials."
    );
  }

  if (!status.urlValid) {
    throw new Error(
      "Invalid NEXT_PUBLIC_SUPABASE_URL. Expected a valid https:// Supabase project URL (or http://127.0.0.1 for local Supabase CLI)."
    );
  }

  return {
    url: publicEnv.NEXT_PUBLIC_SUPABASE_URL!,
    anonKey: publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  };
}
