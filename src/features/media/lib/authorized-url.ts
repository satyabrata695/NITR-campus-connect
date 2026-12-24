import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { IMAGE_BUCKET } from "./paths";

export const SIGNED_IMAGE_URL_TTL_SECONDS = 60;
const CANONICAL_IMAGE_PATH = /^(shops|users)\/[a-z0-9/-]+\.webp$/;

export interface SignedImageResult {
  url: string;
  expiresAt: number;
}

function isSafeImagePath(path: string): boolean {
  return CANONICAL_IMAGE_PATH.test(path) && !path.includes("..");
}

/** Uses the request's JWT/publishable key, never the service role, for signing. */
export async function getAuthorizedImageUrl(
  path: string
): Promise<SignedImageResult | null> {
  if (!isSafeImagePath(path)) return null;
  const client = await createSupabaseServerClient();
  const { data, error } = await client.storage
    .from(IMAGE_BUCKET)
    .createSignedUrl(path, SIGNED_IMAGE_URL_TTL_SECONDS);
  if (error || !data?.signedUrl) return null;
  return {
    url: data.signedUrl,
    expiresAt: Date.now() + SIGNED_IMAGE_URL_TTL_SECONDS * 1000,
  };
}

/**
 * Batch-signs authorized private Storage image paths using the caller's session
 * (never service-role). Invalid or unauthorized paths are omitted from the map.
 */
export async function getAuthorizedImageUrls(
  paths: readonly string[]
): Promise<Map<string, SignedImageResult>> {
  const result = new Map<string, SignedImageResult>();
  const uniquePaths = Array.from(new Set(paths.filter(isSafeImagePath)));
  if (uniquePaths.length === 0) return result;

  try {
    const client = await createSupabaseServerClient();
    const { data, error } = await client.storage
      .from(IMAGE_BUCKET)
      .createSignedUrls(uniquePaths, SIGNED_IMAGE_URL_TTL_SECONDS);

    if (error || !Array.isArray(data)) return result;

    const expiresAt = Date.now() + SIGNED_IMAGE_URL_TTL_SECONDS * 1000;
    for (const entry of data) {
      if (entry.path && entry.signedUrl && !entry.error) {
        result.set(entry.path, { url: entry.signedUrl, expiresAt });
      }
    }
  } catch {
    // Graceful fallback: callers render placeholder visuals if signing fails.
  }

  return result;
}
