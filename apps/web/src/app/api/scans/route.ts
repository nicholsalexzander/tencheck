import { parseCaptureMetaFromForm, SAMPLE_CARDS } from "@tencheck/shared";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { deviceIdFrom } from "@/server/device";
import { queueFailedScanCaptureFromError, queueFailedScanCaptureFromResult } from "@/server/failed-scan-capture";
import { GradingBusyError, GradingUnavailableError } from "@/server/grading";
import { appVersionFrom, logScanRequest, recordCaptureMeta, recordGeminiScanLog, recordScanTimings, withScanLogContext } from "@/server/scan-request-log";
import { PayloadTooLargeError, filesPayloadTooLarge, requestPayloadTooLarge } from "@/server/scan-limits";
import { jsonError, scanCatchResponse } from "@/server/scan-route-errors";
import { createScan, startScanJob } from "@/server/scan-service";

export const runtime = "nodejs";
/** Fluid compute: Hobby default/max 300s, Pro max 800s. This route caps at 120s. Literal required by Next.js. */
export const maxDuration = 120;

async function withScanLog(request: Request, run: () => Promise<NextResponse>): Promise<NextResponse> {
  return withScanLogContext(async () => {
    const startedAt = Date.now();
    let status = 500;
    try {
      const res = await run();
      status = res.status;
      return res;
    } catch (err) {
      if (err instanceof GradingBusyError || err instanceof GradingUnavailableError) {
        recordGeminiScanLog({
          status: err.upstreamStatus,
          error: err.upstreamError,
          message: err.upstreamMessage,
          model: err.model,
        });
      }
      const res = scanCatchResponse(err);
      status = res.status;
      return res;
    } finally {
      logScanRequest(request, status, startedAt);
    }
  });
}

export async function GET(request: Request) {
  return withScanLog(request, async () =>
    NextResponse.json({
      cards: SAMPLE_CARDS,
      sample_prices_label: SAMPLE_CARDS[0] ? "Sample prices, not live market data" : "",
    }),
  );
}

export async function POST(request: Request) {
  return withScanLog(request, async () => {
    if (requestPayloadTooLarge(request.headers)) {
      return jsonError("payload_too_large", 413);
    }

    const deviceId = deviceIdFrom(request);
    const appVersion = appVersionFrom(request);
    const contentType = request.headers.get("content-type") ?? "";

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
          graderKeyPresent: Object.prototype.hasOwnProperty.call(body, "grader"),
          appVersion,
        });
        return NextResponse.json(started);
      }
    }

    const parseStarted = Date.now();
    const form = await request.formData();
    const cardIdRaw = form.get("cardId");
    const cardId =
      typeof cardIdRaw === "string" && cardIdRaw.trim() ? cardIdRaw.trim() : undefined;
    const scanId = form.get("scanId") ? String(form.get("scanId")) : undefined;
    const graderKeyPresent = form.has("grader");
    const graderRaw = form.get("grader");
    const grader = graderKeyPresent ? (graderRaw == null ? "" : String(graderRaw)) : undefined;
    const captureMeta = parseCaptureMetaFromForm(form);
    recordCaptureMeta(captureMeta);
    const frontFile = form.get("front");
    const backFile = form.get("back");
    if (!(frontFile instanceof File)) {
      recordScanTimings({ multipart_parse: Date.now() - parseStarted });
      return jsonError("bad_request", 400);
    }
    const front = Buffer.from(await frontFile.arrayBuffer());
    const back = backFile instanceof File ? Buffer.from(await backFile.arrayBuffer()) : null;
    recordScanTimings({ multipart_parse: Date.now() - parseStarted });
    if (filesPayloadTooLarge([front.byteLength, back?.byteLength ?? 0])) {
      throw new PayloadTooLargeError();
    }
    try {
      const result = await createScan(getDb(), {
        deviceId,
        cardId,
        front,
        back,
        scanId,
        grader,
        graderKeyPresent,
        appVersion,
      });
      queueFailedScanCaptureFromResult({ result, front, back, request });
      return NextResponse.json(result);
    } catch (err) {
      queueFailedScanCaptureFromError({ err, front, back, request, scanId });
      throw err;
    }
  });
}
