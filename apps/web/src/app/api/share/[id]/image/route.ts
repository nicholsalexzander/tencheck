import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { getSharePng, NotFoundError } from "@/server/scan-service";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    const png = await getSharePng(getDb(), id);
    return new NextResponse(Uint8Array.from(png), {
      headers: {
        "content-type": "image/png",
        "cache-control": "public, max-age=3600",
      },
    });
  } catch (err) {
    if (err instanceof NotFoundError) {
      return NextResponse.json({ error: "Share card not found" }, { status: 404 });
    }
    throw err;
  }
}
