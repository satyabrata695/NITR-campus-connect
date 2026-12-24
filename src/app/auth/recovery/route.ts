import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { appOrigin } from "@/features/auth/lib/server";

// The hosted default recovery template returns a PKCE code, not a token hash.
export async function GET(request: NextRequest) {
  const origin = appOrigin();
  let destination = "/forgot-password?error=link_invalid";
  const code = request.nextUrl.searchParams.get("code");
  const cookieStore = await cookies();
  if (cookieStore.get("nitr_recovery_requested")?.value === "1" && code && /^[0-9a-f-]{36}$/i.test(code)) {
    try {
      const client = await createSupabaseServerClient();
      const { data, error } = await client.auth.exchangeCodeForSession(code);
      if (!error && data.user && data.session) {
        cookieStore.set("nitr_recovery_session", "1", { httpOnly: true, sameSite: "lax", secure: origin.startsWith("https:"), path: "/", maxAge: 600 });
        destination = "/reset-password";
      }
    } catch { /* Never log recovery codes. */ }
  }
  const response = NextResponse.redirect(new URL(destination, origin));
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
