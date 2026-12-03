import { FRIENDLY_GENERIC, FRIENDLY_NETWORK, FRIENDLY_OFFLINE, FRIENDLY_TIMEOUT, FRIENDLY_UNAVAILABLE, friendlyNetworkError, type FriendlyErrorShape } from "./network-error";
import { notACardUserMessage, retakeUserMessage } from "./grading/grade-rules";

export const SCAN_ERROR_CODES = [
  "payload_too_large",
  "timeout",
  "grading_busy",
  "offline",
  "network",
  "not_a_card",
  "retake",
  "unavailable",
  "bad_request",
  "unknown",
] as const;

export type ScanErrorCode = (typeof SCAN_ERROR_CODES)[number];

export const FRIENDLY_PAYLOAD_TOO_LARGE =
  "Those photos are too large to upload. Try again — TenCheck will shrink them on your phone.";
export const FRIENDLY_GRADING_BUSY = "Grading is busy right now. Try again in a moment.";
export const FRIENDLY_RETAKE =
  "That photo isn't a clear loose card. Take it out of any sleeve or holder and retake.";
export const FRIENDLY_BAD_REQUEST =
  "We couldn't process those photos. Retake front and back and try again.";

export type ScanErrorBody = {
  code: ScanErrorCode;
  error: ScanErrorCode;
  message: string;
  reasons?: string[];
};

const CODE_SET = new Set<string>(SCAN_ERROR_CODES);

export function isScanErrorCode(value: unknown): value is ScanErrorCode {
  return typeof value === "string" && CODE_SET.has(value);
}

export function friendlyMessageForScanCode(
  code: ScanErrorCode,
  reasons?: readonly string[],
): string {
  if (code === "payload_too_large") return FRIENDLY_PAYLOAD_TOO_LARGE;
  if (code === "timeout") return FRIENDLY_TIMEOUT;
  if (code === "grading_busy") return FRIENDLY_GRADING_BUSY;
  if (code === "offline") return FRIENDLY_OFFLINE;
  if (code === "network") return FRIENDLY_NETWORK;
  if (code === "unavailable") return FRIENDLY_UNAVAILABLE;
  if (code === "not_a_card") return notACardUserMessage() || FRIENDLY_RETAKE;
  if (code === "retake") return retakeUserMessage(reasons, undefined, FRIENDLY_RETAKE) || FRIENDLY_RETAKE;
  if (code === "bad_request") return FRIENDLY_BAD_REQUEST;
  return FRIENDLY_GENERIC;
}

export function scanErrorBody(
  code: ScanErrorCode,
  opts?: { message?: string; reasons?: string[] },
): ScanErrorBody {
  const reasons = opts?.reasons;
  return {
    code,
    error: code,
    message: opts?.message ?? friendlyMessageForScanCode(code, reasons),
    ...(reasons?.length ? { reasons } : {}),
  };
}

function recordFromBody(body: unknown): Record<string, unknown> | null {
  if (body && typeof body === "object" && !Array.isArray(body)) {
    return body as Record<string, unknown>;
  }
  return null;
}

function stringField(record: Record<string, unknown> | null, key: string): string | undefined {
  const value = record?.[key];
  return typeof value === "string" ? value : undefined;
}

function reasonsFrom(record: Record<string, unknown> | null): string[] | undefined {
  const raw = record?.reasons;
  if (!Array.isArray(raw)) return undefined;
  const reasons = raw.filter((item): item is string => typeof item === "string");
  return reasons.length ? reasons : undefined;
}

export function scanErrorCodeFromHttp(
  status?: number,
  body?: unknown,
  rawText?: string,
): ScanErrorCode | null {
  const record = recordFromBody(body);
  const explicit = stringField(record, "code") ?? stringField(record, "error");
  if (isScanErrorCode(explicit)) return explicit;
  if (explicit === "grading_unavailable") return "unavailable";
  if (explicit === "paywall") return null;

  const blob = `${rawText ?? ""} ${stringField(record, "message") ?? ""} ${explicit ?? ""}`.toLowerCase();
  if (blob.includes("function_payload_too_large") || blob.includes("payload too large")) {
    return "payload_too_large";
  }
  if (status === 413) return "payload_too_large";
  if (status === 429) return "grading_busy";
  if (status === 408 || status === 504) return "timeout";
  if (status === 400) return "bad_request";
  if (status === 503) {
    if (blob.includes("unavailable") || blob.includes("gemini_api_key")) return "unavailable";
    return "grading_busy";
  }
  return null;
}

export function mapScanFailure(input: {
  status?: number;
  body?: unknown;
  rawText?: string;
  err?: unknown;
  offline?: boolean;
}): FriendlyErrorShape {
  if (input.offline) {
    return { code: "offline", message: FRIENDLY_OFFLINE, retryable: true };
  }
  const record = recordFromBody(input.body);
  const reasons = reasonsFrom(record);
  const code = scanErrorCodeFromHttp(input.status, input.body, input.rawText);
  if (code) {
    const custom = stringField(record, "message");
    const passThrough =
      custom &&
      custom.trim() &&
      code !== "unknown" &&
      code !== "bad_request" &&
      code !== "retake" &&
      code !== "not_a_card";
    const message =
      code === "retake" || code === "not_a_card"
        ? friendlyMessageForScanCode(code, reasons)
        : passThrough
          ? custom
          : friendlyMessageForScanCode(code, reasons);
    return { code, message, retryable: true };
  }
  return friendlyNetworkError(input.err ?? new Error("scan failed"), {
    status: input.status,
    offline: false,
  });
}
