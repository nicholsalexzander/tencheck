import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { deviceIdFrom } from "@/server/device";
import { markShared, NotFoundError } from "@/server/scan-service";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    await markShared(getDb(), id, deviceIdFrom(request));
    return NextResponse.json({ ok: true, event: "share_card_shared" });
  } catch (err) {
    if (err instanceof NotFoundError) {
      return NextResponse.json({ error: "Scan not found" }, { status: 404 });
    }
    throw err;
  }
}
