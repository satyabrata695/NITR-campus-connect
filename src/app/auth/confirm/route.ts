import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { appOrigin } from "@/features/auth/lib/server";
import { safeAuthDestination } from "@/features/auth/lib/validation";

export async function GET(request: NextRequest) {
  const origin = appOrigin();
  const savedNextRaw = request.cookies.get("nitr_auth_next")?.value;
  const savedNext = savedNextRaw ? safeAuthDestination(savedNextRaw) : "/account";
  const hasCustomNext = savedNext !== "/account";

  // The hosted default template verifies at Supabase before redirecting here,
  // without forwarding a token hash. Do not imply verification from this URL alone.
  let destination = hasCustomNext
    ? `/login?notice=confirmation_return&next=${encodeURIComponent(savedNext)}`
    : "/login?notice=confirmation_return";
  const token = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  if (type === "email" && token && /^[a-f0-9]{32,256}$/i.test(token)) {
    destination = hasCustomNext
      ? `/verify-email?error=link_invalid&next=${encodeURIComponent(savedNext)}`
      : "/verify-email?error=link_invalid";
    try {
      const client = await createSupabaseServerClient();
      const { error } = await client.auth.verifyOtp({ token_hash: token, type: "email" });
      if (!error) destination = hasCustomNext ? savedNext : "/account?verified=1";
    } catch { /* Never log confirmation tokens. */ }
  }
  const response = NextResponse.redirect(new URL(destination, origin));
  if (savedNextRaw) {
    response.cookies.delete("nitr_auth_next");
  }
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
