import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { deviceIdFrom } from "@/server/device";
import { purchasePlan } from "@/server/scan-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json()) as { plan?: string; scanId?: string };
  if (body.plan !== "monthly" && body.plan !== "annual") {
    return NextResponse.json({ error: "plan must be monthly or annual" }, { status: 400 });
  }
  try {
    const result = await purchasePlan(getDb(), {
      deviceId: deviceIdFrom(request),
      plan: body.plan,
      scanId: body.scanId ?? null,
    });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Purchase failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
