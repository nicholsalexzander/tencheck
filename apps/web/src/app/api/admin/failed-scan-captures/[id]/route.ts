import { NextResponse } from "next/server";
import { adminCaptureTokenAuthorized } from "@/server/failed-scan-auth";
import { getFailedScanCapture } from "@/server/failed-scan-capture";
import { stripCaptureMeta } from "@/server/failed-scan-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!adminCaptureTokenAuthorized(request)) {
    return new NextResponse("Unauthorized", { status: 401, headers: NO_STORE });
  }
  const { id } = await context.params;
  const record = await getFailedScanCapture(id);
  if (!record) {
    return new NextResponse("Not found", { status: 404, headers: NO_STORE });
  }
  const url = new URL(request.url);
  const file = url.searchParams.get("file");
  if (file === "front" || file === "back") {
    const bytes = file === "front" ? record.front_bytes : record.back_bytes;
    if (!bytes) {
      return new NextResponse("Not found", { status: 404, headers: NO_STORE });
    }
    const type =
      bytes[0] === 0xff && bytes[1] === 0xd8
        ? "image/jpeg"
        : bytes[0] === 0x89 && bytes[1] === 0x50
          ? "image/png"
          : "application/octet-stream";
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        ...NO_STORE,
        "Content-Type": type,
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `attachment; filename="${record.scan_id}-${file}"`,
      },
    });
  }
  return NextResponse.json(stripCaptureMeta(record), { headers: NO_STORE });
}
