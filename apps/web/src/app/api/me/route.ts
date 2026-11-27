import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { deviceIdFrom } from "@/server/device";
import { getMe } from "@/server/scan-service";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const surface = new URL(request.url).searchParams.get("surface");
  const me = await getMe(getDb(), deviceIdFrom(request), { surface });
  return NextResponse.json(me);
}
