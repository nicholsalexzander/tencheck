/**
 * Keep scan uploads well under Vercel's ~4.5 MB serverless body limit.
 * 1600 px long edge matches the CV blur pipeline (rectified card long side).
 */
export const VERCEL_BODY_LIMIT_BYTES = 4_500_000;
/** Whole multipart body target (files + boundaries). Must stay under ~3 MB. */
export const SCAN_MULTIPART_BUDGET_BYTES = 3_000_000;
/** Combined front+back file bytes; leaves ~200 KB for multipart overhead. */
export const SCAN_MAX_FILE_BYTES = 2_800_000;
/** Content-Length cap — still under Vercel, slightly above the 3 MB budget. */
export const SCAN_MAX_CONTENT_LENGTH = 3_500_000;
export const SCAN_MAX_LONG_EDGE_PX = 1600;
export const SCAN_JPEG_QUALITY = 0.72;
/** Per-image budget so two JPEGs plus multipart stay under 3 MB. */
export const SCAN_MAX_BYTES_PER_IMAGE = 1_200_000;

/**
 * Hobby default maxDuration is 10s (not changed in this PR). Client waits just
 * longer so a platform 504 can arrive and map to timeout copy.
 */
export const SCAN_CLIENT_TIMEOUT_MS = 12_000;
/** Abort Gemini before Hobby's 10s kill so the route can return JSON. */
export const GEMINI_TIMEOUT_MS = 8_000;
export const SCAN_MULTIPART_OVERHEAD_BYTES = 64_000;

export type PixelSize = { width: number; height: number };

export type DownscaleSize = PixelSize & { didScale: boolean };

export function downscaleSize(
  width: number,
  height: number,
  maxLongEdge = SCAN_MAX_LONG_EDGE_PX,
): DownscaleSize {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const longEdge = Math.max(w, h);
  if (longEdge <= maxLongEdge) return { width: w, height: h, didScale: false };
  const scale = maxLongEdge / longEdge;
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
    didScale: true,
  };
}

export function parseContentLength(value: string | null | undefined): number | null {
  if (value == null || value === "") return null;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function contentLengthOverLimit(
  contentLength: number | null,
  limit = SCAN_MAX_CONTENT_LENGTH,
): boolean {
  return contentLength != null && contentLength > limit;
}

export function combinedUploadBytes(sizes: readonly number[]): number {
  return sizes.reduce((sum, n) => sum + Math.max(0, n), 0);
}

export function isUploadOverLimit(bytes: number, limit = SCAN_MAX_FILE_BYTES): boolean {
  return bytes > limit;
}

export function estimatedMultipartBytes(fileBytes: readonly number[]): number {
  return combinedUploadBytes(fileBytes) + SCAN_MULTIPART_OVERHEAD_BYTES;
}

export function multipartWithinBudget(fileBytes: readonly number[]): boolean {
  return estimatedMultipartBytes(fileBytes) <= SCAN_MULTIPART_BUDGET_BYTES;
}

/** Conservative JPEG size guess used only in tests / planning, not for gating. */
export function estimateJpegBytes(width: number, height: number, quality = SCAN_JPEG_QUALITY): number {
  const pixels = Math.max(1, width) * Math.max(1, height);
  return Math.round(pixels * (0.08 + 0.22 * quality));
}
