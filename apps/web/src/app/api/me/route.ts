import { parseGraderId } from "@tencheck/shared";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { deviceIdFrom } from "@/server/device";
import { getMe, setDefaultGrader } from "@/server/scan-service";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const surface = new URL(request.url).searchParams.get("surface");
  const me = await getMe(getDb(), deviceIdFrom(request), { surface });
  return NextResponse.json(me);
}

export async function PATCH(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { default_grader?: unknown };
  const grader = parseGraderId(body.default_grader);
  const defaultGrader = await setDefaultGrader(getDb(), deviceIdFrom(request), grader);
  const me = await getMe(getDb(), deviceIdFrom(request));
  return NextResponse.json({ ...me, default_grader: defaultGrader });
}
