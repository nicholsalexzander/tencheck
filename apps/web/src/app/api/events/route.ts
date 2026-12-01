import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { listEvents } from "@/server/events";

export const runtime = "nodejs";

/** Dogfood read endpoint: list events from our own table. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit") ?? 100)));
  const rows = await listEvents(getDb().db, limit);
  return NextResponse.json({
    table: "events",
    columns: ["event_name", "user_id", "scan_id", "ts", "props"],
    events: rows,
  });
}
