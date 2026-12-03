import { SAMPLE_CARDS, SCAN_ROUTE_MAX_DURATION_SECONDS, scanErrorBody } from "@tencheck/shared";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { deviceIdFrom } from "@/server/device";
import { GradingBusyError, GradingUnavailableError } from "@/server/grading";
import {
  PayloadTooLargeError,
  ScanTimeoutError,
  filesPayloadTooLarge,
  requestPayloadTooLarge,
} from "@/server/scan-limits";
import { createScan, PaywallError, startScanJob } from "@/server/scan-service";

export const runtime = "nodejs";
/** Hobby + Fluid compute max is 300s; this route caps at 60s. */
export const maxDuration = SCAN_ROUTE_MAX_DURATION_SECONDS;

function jsonError(code: Parameters<typeof scanErrorBody>[0], status: number, extra?: { message?: string }) {
  return NextResponse.json(scanErrorBody(code, extra), { status });
}

export function isAbortOrTimeout(err: unknown): boolean {
  if (err instanceof ScanTimeoutError) return true;
  if (typeof DOMException !== "undefined" && err instanceof DOMException && err.name === "AbortError") {
    return true;
  }
  if (err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError")) return true;
  const message = err instanceof Error ? err.message : "";
  return /timeout|timed out|aborted/i.test(message);
}

export function scanCatchResponse(err: unknown): NextResponse {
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
  if (err instanceof PayloadTooLargeError) {
    return jsonError("payload_too_large", 413);
  }
  if (isAbortOrTimeout(err)) {
    return jsonError("timeout", 504);
  }
  if (err instanceof GradingBusyError) {
    return jsonError("grading_busy", err.status);
  }
  if (err instanceof GradingUnavailableError) {
    return jsonError("unavailable", 503, { message: err.message });
  }
  return jsonError("bad_request", 400);
}

export async function GET() {
  return NextResponse.json({
    cards: SAMPLE_CARDS,
    sample_prices_label: SAMPLE_CARDS[0] ? "Sample prices, not live market data" : "",
  });
}

export async function POST(request: Request) {
  if (requestPayloadTooLarge(request.headers)) {
    return jsonError("payload_too_large", 413);
  }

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
      return jsonError("bad_request", 400);
    }
    const front = Buffer.from(await frontFile.arrayBuffer());
    const back = backFile instanceof File ? Buffer.from(await backFile.arrayBuffer()) : null;
    if (filesPayloadTooLarge([front.byteLength, back?.byteLength ?? 0])) {
      throw new PayloadTooLargeError();
    }
    const result = await createScan(getDb(), { deviceId, cardId, front, back, scanId, grader });
    return NextResponse.json(result);
  } catch (err) {
    return scanCatchResponse(err);
  }
}
