import {
  FRIENDLY_GENERIC,
  FRIENDLY_NETWORK,
  FRIENDLY_OFFLINE,
  FRIENDLY_TIMEOUT,
  FRIENDLY_UNAVAILABLE,
  friendlyNetworkError,
  scanDebugLine,
  type FriendlyErrorShape,
  type ScanStage,
} from "./network-error";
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
  "grading_unavailable",
  "bad_request",
  "prepare_failed",
  "not_found",
  "internal_error",
  "unparseable",
  "upload_failed",
  "unknown",
] as const;

export type ScanErrorCode = (typeof SCAN_ERROR_CODES)[number];

export const FRIENDLY_PAYLOAD_TOO_LARGE =
  "Those photos are too large to upload. Try again — TenCheck will shrink them on your phone.";
export const FRIENDLY_GRADING_BUSY = "Grading is busy, try again shortly";
export const FRIENDLY_GRADING_UNAVAILABLE =
  "Grading isn't available right now. This didn't use a free scan. Try again in a moment.";
export const FRIENDLY_RETAKE =
  "That photo isn't a clear loose card. Take it out of any sleeve or holder and retake.";
export const FRIENDLY_BAD_REQUEST =
  "We couldn't process those photos. Retake front and back and try again.";
export const FRIENDLY_PREPARE =
  "We couldn't read that photo. Capture it again, or pick a downloaded JPEG from your library.";
export const FRIENDLY_NOT_FOUND = "TenCheck couldn't reach the scan service. Try again.";
export const FRIENDLY_UNPARSEABLE = "The server sent a response we couldn't read. Try again.";
export const FRIENDLY_INTERNAL = "The server couldn't finish grading. Try again.";
export const FRIENDLY_UPLOAD = "We couldn't upload those photos. Try again.";
export const FRIENDLY_PHOTO_TOO_SMALL =
  "Photo was too small to grade. Retake with the camera's normal photo mode.";

/** Client-side capture/prepare guard: do not upload a sub-1800×2400 photo. */
export class PhotoTooSmallError extends Error {
  readonly code = "retake" as const;
  readonly width: number;
  readonly height: number;
  constructor(width: number, height: number) {
    super(FRIENDLY_PHOTO_TOO_SMALL);
    this.name = "PhotoTooSmallError";
    this.width = width;
    this.height = height;
  }
}

export function isPhotoTooSmallError(err: unknown): err is PhotoTooSmallError {
  return err instanceof PhotoTooSmallError;
}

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
  if (code === "grading_unavailable") return FRIENDLY_GRADING_UNAVAILABLE;
  if (code === "not_a_card") return notACardUserMessage() || FRIENDLY_RETAKE;
  if (code === "retake") {
    return retakeUserMessage(reasons, undefined, FRIENDLY_RETAKE) || FRIENDLY_RETAKE;
  }
  if (code === "bad_request") return FRIENDLY_BAD_REQUEST;
  if (code === "prepare_failed") return FRIENDLY_PREPARE;
  if (code === "not_found") return FRIENDLY_NOT_FOUND;
  if (code === "unparseable") return FRIENDLY_UNPARSEABLE;
  if (code === "internal_error") return FRIENDLY_INTERNAL;
  if (code === "upload_failed") return FRIENDLY_UPLOAD;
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

export function prepareFailureDetail(err: unknown, uri?: string): string {
  const blob = `${err instanceof Error ? err.message : String(err ?? "")} ${uri ?? ""}`.toLowerCase();
  if (/\.hei[cf]\b|image\/hei[cf]|\bheic\b|\bheif\b/.test(blob)) return "heic";
  if (/\bph:\/\/|assets-library:/.test(blob)) return "ph";
  if (/not readable|cannot be found|could not load|image cannot be found|corrupted image/.test(blob)) {
    return "not_readable";
  }
  return "prepare_failed";
}

export function isFormDataPartFailure(err: unknown): boolean {
  const blob = `${err instanceof Error ? err.message : String(err ?? "")}`.toLowerCase();
  return (
    blob.includes("formdatapart") ||
    blob.includes("unsupported formdata") ||
    blob.includes("creating blobs from") ||
    blob.includes("formdata")
  );
}

export function scanErrorCodeFromHttp(
  status?: number,
  body?: unknown,
  rawText?: string,
): ScanErrorCode | null {
  const record = recordFromBody(body);
  const explicit = stringField(record, "code") ?? stringField(record, "error");
  if (isScanErrorCode(explicit)) return explicit;
  if (explicit === "grading_unavailable") return "grading_unavailable";
  if (explicit === "paywall") return null;

  const blob = `${rawText ?? ""} ${stringField(record, "message") ?? ""} ${explicit ?? ""}`.toLowerCase();
  if (blob.includes("function_payload_too_large") || blob.includes("payload too large")) {
    return "payload_too_large";
  }
  if (status === 413) return "payload_too_large";
  if (status === 429) return "grading_busy";
  if (status === 408 || status === 504) return "timeout";
  if (status === 404) return "not_found";
  if (status === 422) return "retake";
  if (status === 400) return "bad_request";
  if (status === 500) return "internal_error";
  if (status === 503) {
    if (blob.includes("unavailable") || blob.includes("gemini_api_key")) return "unavailable";
    return "grading_busy";
  }
  return null;
}

function attachDebug(
  shape: Omit<FriendlyErrorShape, "debug">,
  input: { status?: number; stage?: ScanStage },
): FriendlyErrorShape {
  const stage = input.stage ?? shape.stage ?? (input.status != null ? "upload" : "grade");
  return {
    ...shape,
    stage,
    debug: scanDebugLine({ stage, status: input.status, code: shape.code }),
  };
}

export function mapScanFailure(input: {
  status?: number;
  body?: unknown;
  rawText?: string;
  err?: unknown;
  offline?: boolean;
  stage?: ScanStage;
}): FriendlyErrorShape {
  if (input.offline) {
    return friendlyNetworkError(input.err ?? new Error("offline"), {
      offline: true,
      status: input.status,
      stage: input.stage ?? "upload",
    });
  }
  if (isPhotoTooSmallError(input.err)) {
    return {
      code: "retake",
      message: FRIENDLY_PHOTO_TOO_SMALL,
      retryable: true,
      stage: input.stage ?? "prepare",
      debug: scanDebugLine({
        stage: input.stage ?? "prepare",
        code: `${input.err.width}x${input.err.height}`,
        thrown: input.err,
      }),
    };
  }
  if (input.stage === "prepare") {
    const detail = prepareFailureDetail(input.err);
    return {
      code: "prepare_failed",
      message: FRIENDLY_PREPARE,
      retryable: true,
      stage: "prepare",
      debug: scanDebugLine({ stage: "prepare", code: detail, thrown: input.err }),
    };
  }
  if (isFormDataPartFailure(input.err)) {
    return {
      code: "upload_failed",
      message: FRIENDLY_UPLOAD,
      retryable: true,
      stage: "upload",
      debug: scanDebugLine({ stage: "upload", code: "upload_failed", thrown: input.err }),
    };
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
    return attachDebug({ code, message, retryable: true }, input);
  }
  const httpOk = input.status != null && input.status >= 200 && input.status < 300;
  // 2xx that failed the id/JSON contract (no client exception yet). Client throws
  // after a 200 — payload mapping, persist, result render — stay unknown + sanitized.
  if (httpOk && (input.stage === "parse" || input.stage == null)) {
    return attachDebug(
      { code: "unparseable", message: FRIENDLY_UNPARSEABLE, retryable: true },
      { status: input.status, stage: "parse" },
    );
  }
  return friendlyNetworkError(input.err ?? new Error("scan failed"), {
    status: input.status,
    offline: false,
    stage: input.stage,
  });
}
