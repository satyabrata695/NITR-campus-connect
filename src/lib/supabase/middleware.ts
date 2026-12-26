import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublicConfigStatus, publicEnv } from "@/lib/env";
import type { Database } from "@/types/database";
import { safeAuthDestination } from "@/features/auth/lib/validation";

type CookieToSet = {
  name: string;
  value: string;
  options: CookieOptions;
};

/**
 * Architectural helper for Next.js middleware session refresh.
 *
 * - Safely no-ops when Supabase credentials are not yet configured.
 * - Role-based route redirects (/account, /shopkeeper, /admin) will be wired
 *   in the authentication step while keeping all public routes open.
 */
export async function refreshSupabaseSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const protectedAccount = ["/account", "/admin", "/shopkeeper"].some(path => request.nextUrl.pathname === path || request.nextUrl.pathname.startsWith(`${path}/`));
  const loginResponse = () => {
    const url = new URL("/login", publicEnv.NEXT_PUBLIC_APP_URL);
    url.searchParams.set("next", safeAuthDestination(request.nextUrl.pathname + request.nextUrl.search));
    const result = NextResponse.redirect(url);
    response.cookies.getAll().forEach(cookie => result.cookies.set(cookie));
    result.headers.set("Cache-Control", "private, no-store");
    return result;
  };

  const status = getSupabasePublicConfigStatus();
  if (!status.isReady) {
    return protectedAccount ? loginResponse() : response;
  }

  const url = publicEnv.NEXT_PUBLIC_SUPABASE_URL!;
  const anonKey = publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

  const supabase = createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: CookieToSet[]) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        const previousCookies = response.cookies.getAll();
        response = NextResponse.next({ request });
        previousCookies.forEach(cookie => response.cookies.set(cookie));
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  let authenticated = false;
  try {
    const { data, error } = await supabase.auth.getUser();
    authenticated = !error && Boolean(data.user);
  } catch {
    // Do not block public page rendering on transient network issues.
  }

  if (protectedAccount && !authenticated) return loginResponse();
  // Authentication-dependent HTML and refreshed cookies must not enter shared caches.
  response.headers.set("Cache-Control", "private, no-store");
  if (
    request.nextUrl.pathname.startsWith("/auth/") ||
    request.nextUrl.pathname === "/reset-password" ||
    request.nextUrl.pathname === "/accept-invite"
  ) {
    response.headers.set("Referrer-Policy", "no-referrer");
  }
  return response;
}
