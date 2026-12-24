import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { appOrigin } from "@/features/auth/lib/server";
import { safeAuthDestination } from "@/features/auth/lib/validation";
export async function GET(request: NextRequest) {
  const origin = appOrigin();
  let destination = "/login?error=link_invalid";
  const code = request.nextUrl.searchParams.get("code");
  if (code && code.length <= 2048) {
    try {
      const client = await createSupabaseServerClient();
      const { error } = await client.auth.exchangeCodeForSession(code);
      if (!error) destination = safeAuthDestination(request.nextUrl.searchParams.get("next"));
    } catch { /* Do not log provider credentials. */ }
  }
  const response = NextResponse.redirect(new URL(destination, origin));
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
