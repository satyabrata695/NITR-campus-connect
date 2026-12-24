import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabasePublicConfigStatus, publicEnv } from "@/lib/env";
import { safeAuthDestination } from "./validation";

export function appOrigin() {
  const url = new URL(publicEnv.NEXT_PUBLIC_APP_URL);
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash || (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)))) throw new Error("Invalid application origin configuration");
  return url.origin;
}

export const getCurrentUser = cache(async () => {
  if (!getSupabasePublicConfigStatus().isReady) return null;
  try {
    const client = await createSupabaseServerClient();
    const { data, error } = await client.auth.getUser();
    return error ? null : data.user;
  } catch { return null; }
});

export async function requireUser(next = "/account") {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(safeAuthDestination(next))}`);
  return user;
}

export async function redirectIfAuthenticated(next: unknown = "/account") {
  if (await getCurrentUser()) redirect(safeAuthDestination(next));
}
