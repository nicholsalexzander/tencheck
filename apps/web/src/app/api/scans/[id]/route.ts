import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { deviceIdFrom } from "@/server/device";
import { getScan, NotFoundError } from "@/server/scan-service";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    const result = await getScan(getDb(), id, deviceIdFrom(request));
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof NotFoundError) {
      return NextResponse.json({ error: "Scan not found" }, { status: 404 });
    }
    throw err;
  }
}
