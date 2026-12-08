/**
 * Keep scan uploads well under Vercel's ~4.5 MB serverless body limit.
 * 2400 px long edge so a card filling about half the frame still has ~1200 px on its long side
 * (retake_rules.resolution). CV runs on a <=1600 px working copy; the card is cut from the full upload.
 */
export const VERCEL_BODY_LIMIT_BYTES = 4_500_000;
/** Whole multipart body target (files + boundaries). Must stay under ~3 MB. */
export const SCAN_MULTIPART_BUDGET_BYTES = 3_000_000;
/** Combined front+back file bytes; leaves ~200 KB for multipart overhead. */
export const SCAN_MAX_FILE_BYTES = 2_800_000;
/** Content-Length cap — still under Vercel, slightly above the 3 MB budget. */
export const SCAN_MAX_CONTENT_LENGTH = 3_500_000;
export const SCAN_MAX_LONG_EDGE_PX = 2400;
/** Final upload must be at least this 3:4 size (2400 long-edge downscale of a 3024×4032 capture). */
export const SCAN_MIN_UPLOAD_SHORT_PX = 1800;
export const SCAN_MIN_UPLOAD_LONG_PX = 2400;
export const SCAN_JPEG_QUALITY = 0.72;
/** Per-image budget so two JPEGs plus multipart stay under 3 MB. */
export const SCAN_MAX_BYTES_PER_IMAGE = 1_200_000;
/**
 * When a photo is over SCAN_MAX_BYTES_PER_IMAGE, try these in order: lower JPEG quality first,
 * then shrink. Keeping pixels matters more for small cards than JPEG quality does.
 */
export const SCAN_OVERSIZE_LADDER: readonly { maxLongEdge: number; compress: number }[] = [
  { maxLongEdge: 2400, compress: 0.6 },
  { maxLongEdge: 2000, compress: 0.6 },
  { maxLongEdge: 1600, compress: 0.55 },
];

/**
 * Timing ladder so a hung Gemini generateContent cannot eat the route:
 *
 *   /api/scans maxDuration     120s  Vercel per-route cap (Fluid Hobby max 300s, Pro 800s)
 *   mobile scan POST wait      55s   SCAN_CLIENT_TIMEOUT_MS  (build 18; not raised here)
 *   Gemini wall-clock budget   45s   GEMINI_BUDGET_MS (primary + fallback)
 *   per-attempt abort          18s   GEMINI_ATTEMPT_TIMEOUT_MS
 *
 * Arithmetic (defaults):
 *   At most 2 primary attempts (1 try + 1 retry on 503), then one fallback.
 *   Fallback's 18s is reserved from the 45s budget before any primary call.
 *   18s primary + 18s fallback = 36s  <  45s Gemini budget  (9s slack)
 *   Slack covers a fast 503 + capped backoff before the one retry.
 *   45s Gemini budget          <  55s client wait
 *   55s client wait            <  120s route maxDuration
 *
 * A hang is aborted at 18s (AbortController) and treated like busy: skip
 * remaining primary retries and call gemini-3.6-flash with its own 18s abort.
 * A second primary 503 also goes straight to fallback. Worst case both hang:
 * 36s, then JSON grading_busy (never a 504). The client wait is longer than
 * the Gemini worst case so the app gets the server's honest error, not its
 * own timeout — but 55s is below a 120s route, so a slow CV+Gemini run can
 * still hit the client first. Override per-attempt abort with
 * GEMINI_ATTEMPT_TIMEOUT_MS (ms); two attempts must still fit in
 * GEMINI_BUDGET_MS with slack.
 */
export const SCAN_ROUTE_MAX_DURATION_SECONDS = 120;
export const SCAN_CLIENT_TIMEOUT_MS = 55_000;
export const GEMINI_TIMEOUT_MS = 45_000;
/** Alias: overall Gemini wall-clock budget, including retries and fallback. */
export const GEMINI_BUDGET_MS = GEMINI_TIMEOUT_MS;
/**
 * Hard abort for a single generateContent call. 18 + 18 = 36s, leaving 9s of
 * the 45s budget for overhead and a fast-503 retry that still reserves 18s
 * for the fallback.
 */
export const GEMINI_ATTEMPT_TIMEOUT_MS = 18_000;
/** Env override is clamped so two attempts plus 5s slack still fit in 45s. */
export const GEMINI_ATTEMPT_TIMEOUT_MAX_MS = 20_000;
export const SCAN_MULTIPART_OVERHEAD_BYTES = 64_000;

export type PixelSize = { width: number; height: number };

export type DownscaleSize = PixelSize & { didScale: boolean };

/** True when a measured photo is below the 1800×2400 upload floor. Missing sizes do not fail. */
export function uploadPixelsTooSmall(width?: number, height?: number): boolean {
  if (typeof width !== "number" || typeof height !== "number") return false;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) return false;
  const short = Math.min(width, height);
  const long = Math.max(width, height);
  return short < SCAN_MIN_UPLOAD_SHORT_PX || long < SCAN_MIN_UPLOAD_LONG_PX;
}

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
