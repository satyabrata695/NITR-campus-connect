import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Lightweight server-authoritative clock endpoint (UTC ISO) used by Realtime
 * time-based transition schedulers so opening/closing/override/offer boundaries
 * never rely solely on a visitor's local system clock.
 */
export async function GET() {
  return NextResponse.json(
    { nowIso: new Date().toISOString() },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    }
  );
}
