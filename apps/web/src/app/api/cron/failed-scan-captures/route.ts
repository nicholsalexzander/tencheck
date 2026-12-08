import { NextResponse } from "next/server";
import { cronSecretAuthorized } from "@/server/failed-scan-auth";
import { deleteExpiredFailedScanCaptures } from "@/server/failed-scan-capture";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!cronSecretAuthorized(request)) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const result = await deleteExpiredFailedScanCaptures();
  return NextResponse.json({ deleted: result.deleted.length, scan_ids: result.deleted });
}
