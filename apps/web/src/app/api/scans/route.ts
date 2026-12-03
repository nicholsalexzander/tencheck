import { SAMPLE_CARDS } from "@tencheck/shared";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { deviceIdFrom } from "@/server/device";
import { GradingUnavailableError } from "@/server/grading";
import { createScan, PaywallError, startScanJob } from "@/server/scan-service";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({
    cards: SAMPLE_CARDS,
    sample_prices_label: SAMPLE_CARDS[0] ? "Sample prices, not live market data" : "",
  });
}

export async function POST(request: Request) {
  const deviceId = deviceIdFrom(request);
  const contentType = request.headers.get("content-type") ?? "";

  try {
    if (contentType.includes("application/json")) {
      const body = (await request.json()) as {
        action?: string;
        cardId?: string;
        scanId?: string;
        grader?: string;
      };
      if (body.action === "start") {
        const started = await startScanJob(getDb(), {
          deviceId,
          cardId: body.cardId,
          grader: body.grader,
        });
        return NextResponse.json(started);
      }
    }

    const form = await request.formData();
    const cardId = String(form.get("cardId") ?? "");
    const scanId = form.get("scanId") ? String(form.get("scanId")) : undefined;
    const grader = form.get("grader") ? String(form.get("grader")) : undefined;
    const frontFile = form.get("front");
    const backFile = form.get("back");
    if (!cardId || !(frontFile instanceof File)) {
      return NextResponse.json({ error: "front image and cardId are required" }, { status: 400 });
    }
    const front = Buffer.from(await frontFile.arrayBuffer());
    const back = backFile instanceof File ? Buffer.from(await backFile.arrayBuffer()) : null;
    const result = await createScan(getDb(), { deviceId, cardId, front, back, scanId, grader });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof PaywallError) {
      return NextResponse.json(
        {
          error: "paywall",
          message: "3 free scans used. Preview paywall is mock-only.",
          entitlement: err.entitlement,
        },
        { status: 402 },
      );
    }
    if (err instanceof GradingUnavailableError) {
      return NextResponse.json({ error: "grading_unavailable", message: err.message }, { status: 503 });
    }
    const message = err instanceof Error ? err.message : "Scan failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
