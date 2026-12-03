import {
  SCAN_MAX_FILE_BYTES,
  combinedUploadBytes,
  contentLengthOverLimit,
  isUploadOverLimit,
  parseContentLength,
  scanErrorBody,
  type ScanErrorCode,
} from "@tencheck/shared";

export {
  SCAN_MAX_CONTENT_LENGTH,
  SCAN_MAX_FILE_BYTES,
  contentLengthOverLimit,
  parseContentLength,
} from "@tencheck/shared";

export class PayloadTooLargeError extends Error {
  readonly code = "payload_too_large" as const;
  constructor(message = scanErrorBody("payload_too_large").message) {
    super(message);
    this.name = "PayloadTooLargeError";
  }
}

export class ScanTimeoutError extends Error {
  readonly code = "timeout" as const;
  constructor(message = scanErrorBody("timeout").message) {
    super(message);
    this.name = "ScanTimeoutError";
  }
}

export function requestPayloadTooLarge(headers: Headers): boolean {
  return contentLengthOverLimit(parseContentLength(headers.get("content-length")));
}

export function filesPayloadTooLarge(fileBytes: readonly number[]): boolean {
  return isUploadOverLimit(combinedUploadBytes(fileBytes), SCAN_MAX_FILE_BYTES);
}

export async function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new ScanTimeoutError()), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function httpStatusForScanCode(code: ScanErrorCode): number {
  if (code === "payload_too_large") return 413;
  if (code === "timeout") return 504;
  if (code === "grading_busy") return 503;
  if (code === "unavailable" || code === "grading_unavailable") return 503;
  if (code === "not_a_card" || code === "retake") return 422;
  if (code === "offline" || code === "network") return 503;
  if (code === "bad_request") return 400;
  if (code === "not_found") return 404;
  if (code === "internal_error") return 500;
  if (code === "unparseable") return 502;
  if (code === "prepare_failed") return 400;
  if (code === "upload_failed") return 400;
  return 400;
}
