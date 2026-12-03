import { mapScanFailure, type ScanStage } from "@tencheck/shared";

export function parseScanResponseBody(rawText: string): Record<string, unknown> {
  try {
    const json = JSON.parse(rawText) as unknown;
    if (json && typeof json === "object" && !Array.isArray(json)) {
      return json as Record<string, unknown>;
    }
  } catch {
    /* HTML 404 pages and empty bodies */
  }
  return {};
}

/** Live /api/scans retake and not-a-card results are 200 JSON with an id, not 422. */
export function remoteScanAccepted(status: number, json: Record<string, unknown>): boolean {
  return status >= 200 && status < 300 && typeof json.id === "string" && json.id.length > 0;
}

export function remoteScanFailureStage(status: number): ScanStage {
  return status >= 200 && status < 300 ? "parse" : "upload";
}

export function remoteScanFailureShape(
  status: number,
  json: Record<string, unknown>,
  rawText: string,
) {
  return mapScanFailure({
    status,
    body: json,
    rawText,
    err: new Error("scan failed"),
    stage: remoteScanFailureStage(status),
  });
}
