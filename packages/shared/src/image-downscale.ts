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
 * /api/scans sets maxDuration = 60s. Hobby + Fluid compute allows up to 300s
 * (https://vercel.com/docs/functions/configuring-functions/duration); 60s is a
 * per-route cap so a hung grade cannot run for the full plan maximum.
 *
 * Gemini budget is 45s for every attempt (primary retries + one fallback) so
 * the route can still return JSON before the platform 504. Never start an
 * attempt that cannot finish inside the remaining budget. The mobile client
 * waits 55s so that JSON (or a 504) can arrive.
 */
export const SCAN_ROUTE_MAX_DURATION_SECONDS = 60;
export const SCAN_CLIENT_TIMEOUT_MS = 55_000;
export const GEMINI_TIMEOUT_MS = 45_000;
/** Alias: overall Gemini wall-clock budget, including retries and fallback. */
export const GEMINI_BUDGET_MS = GEMINI_TIMEOUT_MS;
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
