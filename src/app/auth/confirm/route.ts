import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { appOrigin } from "@/features/auth/lib/server";
export async function GET(request: NextRequest) {
  const origin = appOrigin();
  // The hosted default template verifies at Supabase before redirecting here,
  // without forwarding a token hash. Do not imply verification from this URL alone.
  let destination = "/login?notice=confirmation_return";
  const token = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  if (type === "email" && token && /^[a-f0-9]{32,256}$/i.test(token)) {
    destination = "/verify-email?error=link_invalid";
    try {
      const client = await createSupabaseServerClient();
      const { error } = await client.auth.verifyOtp({ token_hash: token, type: "email" });
      if (!error) destination = "/account?verified=1";
    } catch { /* Never log confirmation tokens. */ }
  }
  const response = NextResponse.redirect(new URL(destination, origin));
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
