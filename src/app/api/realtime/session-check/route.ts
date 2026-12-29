import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/features/auth/lib/server";
import { canManageShop } from "@/features/authorization/permissions";
import { getCurrentAuthorizationContext } from "@/features/authorization/server";
import { serverEnv } from "@/lib/env.server";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Live authorization verification endpoint called when a management session
 * receives a `permissions` invalidation event or private channel denial.
 * Never caches and never leaks internal user/role metadata to anonymous callers.
 */
export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "no-store, no-cache, must-revalidate" };

  if (serverEnv.AUTHORIZATION_CONTEXT_READY !== "true") {
    return NextResponse.json(
      { authenticated: false, active: false, permitted: false, redirectTo: "/login" },
      { status: 503, headers }
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { authenticated: false, active: false, permitted: false, redirectTo: "/login" },
      { status: 401, headers }
    );
  }

  const context = await getCurrentAuthorizationContext();
  if (!context || context.user_id !== user.id || context.account_status !== "active") {
    return NextResponse.json(
      {
        authenticated: true,
        active: false,
        permitted: false,
        redirectTo: "/access-denied",
      },
      { status: 403, headers }
    );
  }

  const mode = request.nextUrl.searchParams.get("mode");
  const shopId = request.nextUrl.searchParams.get("shopId");

  if (mode === "admin") {
    const ok = context.role === "admin";
    return NextResponse.json(
      {
        authenticated: true,
        active: true,
        permitted: ok,
        redirectTo: ok ? null : "/access-denied",
      },
      { status: ok ? 200 : 403, headers }
    );
  }

  if (shopId && UUID_RE.test(shopId)) {
    const ok = canManageShop(context, shopId, "shops:update-assigned");
    return NextResponse.json(
      {
        authenticated: true,
        active: true,
        permitted: ok,
        redirectTo: ok ? null : "/access-denied",
      },
      { status: ok ? 200 : 403, headers }
    );
  }

  const hasActiveShop =
    context.role === "admin" ||
    (context.role === "shopkeeper" &&
      context.assignments.some((a) => a.publication_status !== "archived"));

  return NextResponse.json(
    {
      authenticated: true,
      active: true,
      permitted: hasActiveShop,
      redirectTo: hasActiveShop ? null : "/access-denied",
    },
    { status: hasActiveShop ? 200 : 403, headers }
  );
}
