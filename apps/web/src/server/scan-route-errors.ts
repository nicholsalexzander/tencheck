import { FRIENDLY_GRADING_UNAVAILABLE, scanErrorBody } from "@tencheck/shared";
import { NextResponse } from "next/server";
import { GradingBusyError, GradingUnavailableError } from "@/server/grading";
import { PayloadTooLargeError, ScanTimeoutError } from "@/server/scan-limits";
import { InvalidGraderError, PaywallError } from "@/server/scan-service";

export function jsonError(
  code: Parameters<typeof scanErrorBody>[0],
  status: number,
  extra?: { message?: string },
) {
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
  if (err instanceof InvalidGraderError) {
    return jsonError("bad_request", 400, { message: err.message });
  }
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
  // Gemini per-attempt timeouts are GradingBusyError (503), not a 504.
  // Check busy/unavailable before the abort regex so a busy message cannot
  // be misclassified as a platform timeout.
  if (err instanceof GradingBusyError) {
    return jsonError("grading_busy", err.status);
  }
  if (err instanceof GradingUnavailableError) {
    return jsonError("grading_unavailable", err.status, { message: FRIENDLY_GRADING_UNAVAILABLE });
  }
  if (isAbortOrTimeout(err)) {
    return jsonError("timeout", 504);
  }
  return jsonError("internal_error", 500);
}
