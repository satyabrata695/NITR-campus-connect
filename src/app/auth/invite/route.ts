import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { appOrigin } from "@/features/auth/lib/server";

const INVITE_COOKIE = "nitr_invite_session";

function setInviteCookie(response: NextResponse, origin: string) {
  response.cookies.set(INVITE_COOKIE, "1", {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https:"),
    path: "/",
    maxAge: 600,
  });
}

/**
 * Handles Supabase Auth invitation links (custom token_hash template, PKCE code,
 * or redirect to /accept-invite when GoTrue uses an implicit hash fragment).
 * Never logs tokens, codes, or provider errors.
 */
export async function GET(request: NextRequest) {
  const origin = appOrigin();
  const token = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  const code = request.nextUrl.searchParams.get("code");
  const errorParam = request.nextUrl.searchParams.get("error");

  let destination = "/accept-invite";
  let verified = false;

  if (errorParam) {
    destination = "/accept-invite?error=link_invalid";
  } else if (
    type === "invite" &&
    token &&
    /^[a-f0-9]{32,256}$/i.test(token)
  ) {
    destination = "/accept-invite?error=link_invalid";
    try {
      const client = await createSupabaseServerClient();
      const { data, error } = await client.auth.verifyOtp({
        token_hash: token,
        type: "invite",
      });
      if (!error && data.user && data.session) {
        verified = true;
        destination = "/accept-invite";
      }
    } catch {
      /* Never log invitation tokens. */
    }
  } else if (code && code.length <= 2048) {
    destination = "/accept-invite?error=link_invalid";
    try {
      const client = await createSupabaseServerClient();
      const { data, error } = await client.auth.exchangeCodeForSession(code);
      if (!error && data.user && data.session) {
        verified = true;
        destination = "/accept-invite";
      }
    } catch {
      /* Never log invitation codes. */
    }
  }

  const response = NextResponse.redirect(new URL(destination, origin));
  if (verified) setInviteCookie(response, origin);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

/**
 * Same-origin session bootstrap for default GoTrue implicit-hash invite links.
 * Verifies the user holds a genuine Supabase invited session before issuing
 * the HttpOnly `nitr_invite_session` marker cookie.
 */
export async function POST(request: NextRequest) {
  const origin = appOrigin();
  if (request.headers.get("origin") !== origin) {
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const body = (await request.json()) as {
      accessToken?: unknown;
      refreshToken?: unknown;
    };
    const accessToken =
      typeof body.accessToken === "string" ? body.accessToken : "";
    const refreshToken =
      typeof body.refreshToken === "string" ? body.refreshToken : "";

    if (
      !accessToken ||
      !refreshToken ||
      accessToken.length > 4096 ||
      refreshToken.length > 4096
    ) {
      return NextResponse.json(
        { error: "Invalid invitation session." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const client = await createSupabaseServerClient();
    const { data: sessionData, error: sessionError } =
      await client.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });

    if (sessionError || !sessionData.user) {
      return NextResponse.json(
        { error: "This invitation link is invalid or expired." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { data: verifiedUser, error: userError } =
      await client.auth.getUser();
    if (userError || !verifiedUser.user || !verifiedUser.user.invited_at) {
      return NextResponse.json(
        { error: "This invitation link is invalid or expired." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    const response = NextResponse.json(
      { ok: true },
      { status: 200, headers: { "Cache-Control": "private, no-store" } }
    );
    setInviteCookie(response, origin);
    return response;
  } catch {
    return NextResponse.json(
      { error: "Unable to verify invitation." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }
}
