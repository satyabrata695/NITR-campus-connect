import { NextResponse } from "next/server";
import { verifySupabaseConnection } from "@/lib/supabase/health";

export const dynamic = "force-dynamic";

export async function GET() {
  const report = await verifySupabaseConnection();

  const httpStatus =
    report.status === "connected"
      ? 200
      : report.status === "unconfigured"
        ? 503
        : report.status === "auth_failed"
          ? 401
          : 500;

  return NextResponse.json(report, { status: httpStatus });
}
