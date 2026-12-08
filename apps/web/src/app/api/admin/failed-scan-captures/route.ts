import { NextResponse } from "next/server";
import { adminCaptureTokenAuthorized } from "@/server/failed-scan-auth";
import { listFailedScanCaptures } from "@/server/failed-scan-capture";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  if (!adminCaptureTokenAuthorized(request)) {
    return new NextResponse("Unauthorized", { status: 401, headers: NO_STORE });
  }
  const captures = await listFailedScanCaptures();
  return NextResponse.json({ captures }, { headers: NO_STORE });
}
