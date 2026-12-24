import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "nitr-campus-connect",
    timestamp: new Date().toISOString(),
  });
}
