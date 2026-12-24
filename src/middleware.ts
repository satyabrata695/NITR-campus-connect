import type { NextRequest } from "next/server";
import { refreshSupabaseSession } from "@/lib/supabase/middleware";

/**
 * Next.js 15 Middleware entry point.
 *
 * Refreshes Supabase Auth session cookies when configured (no-op if env vars
 * are not yet set). Public routes remain accessible without authentication;
 * role-based route redirects for /account, /shopkeeper, and /admin will be
 * wired here during the authentication phase.
 */
export async function middleware(request: NextRequest) {
  return refreshSupabaseSession(request);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except static files and Next.js internals:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - common static asset extensions
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
