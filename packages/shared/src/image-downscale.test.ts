import { describe, expect, it } from "vitest";
import {
  GEMINI_ATTEMPT_TIMEOUT_MAX_MS,
  GEMINI_ATTEMPT_TIMEOUT_MS,
  GEMINI_BUDGET_MS,
  GEMINI_TIMEOUT_MS,
  SCAN_CLIENT_TIMEOUT_MS,
  SCAN_JPEG_QUALITY,
  SCAN_MAX_CONTENT_LENGTH,
  SCAN_MAX_FILE_BYTES,
  SCAN_MAX_LONG_EDGE_PX,
  SCAN_MIN_UPLOAD_LONG_PX,
  SCAN_MIN_UPLOAD_SHORT_PX,
  SCAN_MULTIPART_BUDGET_BYTES,
  SCAN_ROUTE_MAX_DURATION_SECONDS,
  VERCEL_BODY_LIMIT_BYTES,
  combinedUploadBytes,
  contentLengthOverLimit,
  downscaleSize,
  estimateJpegBytes,
  estimatedMultipartBytes,
  isUploadOverLimit,
  multipartWithinBudget,
  parseContentLength,
  uploadPixelsTooSmall,
} from "./image-downscale";

describe("image downscale planning", () => {
  it("shrinks a 12MP iPhone photo to the 2400px upload long edge", () => {
    const size = downscaleSize(4032, 3024);
    expect(size).toEqual({ width: 2400, height: 1800, didScale: true });
    expect(Math.max(size.width, size.height)).toBe(SCAN_MAX_LONG_EDGE_PX);
  });

  it("shrinks a portrait capture by the long edge", () => {
    const size = downscaleSize(3024, 4032);
    expect(size).toEqual({ width: 1800, height: 2400, didScale: true });
  });

  it("leaves an already-small photo alone", () => {
    expect(downscaleSize(1200, 900)).toEqual({ width: 1200, height: 900, didScale: false });
  });
});

describe("upload pixel floor", () => {
  it("accepts a 3:4 1800x2400 upload and rejects VGA / the old tall crop", () => {
    expect(SCAN_MIN_UPLOAD_SHORT_PX).toBe(1800);
    expect(SCAN_MIN_UPLOAD_LONG_PX).toBe(SCAN_MAX_LONG_EDGE_PX);
    expect(uploadPixelsTooSmall(1800, 2400)).toBe(false);
    expect(uploadPixelsTooSmall(2400, 1800)).toBe(false);
    expect(uploadPixelsTooSmall(480, 640)).toBe(true);
    expect(uploadPixelsTooSmall(1105, 2400)).toBe(true);
    expect(uploadPixelsTooSmall(1799, 2400)).toBe(true);
    expect(uploadPixelsTooSmall(1800, 2399)).toBe(true);
    expect(uploadPixelsTooSmall(undefined, undefined)).toBe(false);
  });
});

describe("scan duration ladder", () => {
  it("keeps Gemini under the client wait, and the client under the 120s route cap", () => {
    expect(SCAN_ROUTE_MAX_DURATION_SECONDS).toBe(120);
    expect(GEMINI_TIMEOUT_MS).toBe(45_000);
    expect(GEMINI_BUDGET_MS).toBe(GEMINI_TIMEOUT_MS);
    expect(GEMINI_ATTEMPT_TIMEOUT_MS).toBe(18_000);
    expect(GEMINI_ATTEMPT_TIMEOUT_MAX_MS).toBe(20_000);
    // 18s + 18s = 36s, 9s slack inside the 45s Gemini budget.
    expect(GEMINI_ATTEMPT_TIMEOUT_MS * 2).toBe(36_000);
    expect(GEMINI_ATTEMPT_TIMEOUT_MS * 2).toBeLessThan(GEMINI_BUDGET_MS);
    expect(GEMINI_BUDGET_MS - GEMINI_ATTEMPT_TIMEOUT_MS * 2).toBe(9_000);
    expect(GEMINI_ATTEMPT_TIMEOUT_MAX_MS * 2).toBeLessThan(GEMINI_BUDGET_MS);
    expect(SCAN_CLIENT_TIMEOUT_MS).toBe(115_000);
    expect(GEMINI_TIMEOUT_MS).toBeLessThan(SCAN_ROUTE_MAX_DURATION_SECONDS * 1000);
    expect(SCAN_CLIENT_TIMEOUT_MS).toBeLessThan(SCAN_ROUTE_MAX_DURATION_SECONDS * 1000);
    expect(GEMINI_TIMEOUT_MS).toBeLessThan(SCAN_CLIENT_TIMEOUT_MS);
    expect(GEMINI_ATTEMPT_TIMEOUT_MS * 2).toBeLessThan(SCAN_CLIENT_TIMEOUT_MS);
  });
});

describe("payload-size guard", () => {
  it("flags two uncompressed iPhone JPEGs as over Vercel's body limit", () => {
    const front = 2_800_000;
    const back = 2_600_000;
    const combined = combinedUploadBytes([front, back]);
    expect(combined).toBeGreaterThan(VERCEL_BODY_LIMIT_BYTES);
    expect(isUploadOverLimit(combined)).toBe(true);
  });

  it("keeps two 2400px JPEG sides under the 3 MB multipart budget", () => {
    const scaled = downscaleSize(4032, 3024);
    expect(scaled.width).toBe(SCAN_MAX_LONG_EDGE_PX);
    const each = estimateJpegBytes(scaled.width, scaled.height, SCAN_JPEG_QUALITY);
    const combined = combinedUploadBytes([each, each]);
    const multipart = estimatedMultipartBytes([each, each]);
    expect(combined).toBeLessThan(SCAN_MAX_FILE_BYTES);
    expect(multipart).toBeLessThanOrEqual(SCAN_MULTIPART_BUDGET_BYTES);
    expect(multipartWithinBudget([each, each])).toBe(true);
    expect(isUploadOverLimit(combined)).toBe(false);
  });

  it("rejects Content-Length over the 4 MB cap and parses the header", () => {
    expect(parseContentLength("4500000")).toBe(4_500_000);
    expect(parseContentLength("nope")).toBeNull();
    expect(parseContentLength(null)).toBeNull();
    expect(contentLengthOverLimit(4_500_000)).toBe(true);
    expect(contentLengthOverLimit(SCAN_MAX_CONTENT_LENGTH)).toBe(false);
    expect(contentLengthOverLimit(null)).toBe(false);
  });

  it("sample Kindling Burst PNGs would not trip the 413 guard", () => {
    const sampleFront = 223_675;
    const sampleBack = 114_984;
    expect(isUploadOverLimit(combinedUploadBytes([sampleFront, sampleBack]))).toBe(false);
  });
});
