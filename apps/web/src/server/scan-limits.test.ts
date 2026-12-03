import { describe, expect, it } from "vitest";
import { SCAN_MAX_CONTENT_LENGTH, SCAN_MAX_FILE_BYTES } from "@tencheck/shared";
import {
  PayloadTooLargeError,
  ScanTimeoutError,
  filesPayloadTooLarge,
  httpStatusForScanCode,
  requestPayloadTooLarge,
  withDeadline,
} from "./scan-limits";

describe("scan payload-size guard", () => {
  it("rejects a Content-Length over the cap before reading the body", () => {
    const headers = new Headers({ "content-length": String(SCAN_MAX_CONTENT_LENGTH + 1) });
    expect(requestPayloadTooLarge(headers)).toBe(true);
    expect(requestPayloadTooLarge(new Headers({ "content-length": "1200" }))).toBe(false);
    expect(requestPayloadTooLarge(new Headers())).toBe(false);
  });

  it("rejects combined front+back bytes over the file cap", () => {
    expect(filesPayloadTooLarge([2_000_000, 2_000_000])).toBe(true);
    expect(filesPayloadTooLarge([400_000, 380_000])).toBe(false);
    expect(2_000_000 + 2_000_000).toBeGreaterThan(SCAN_MAX_FILE_BYTES);
  });

  it("maps payload_too_large to HTTP 413", () => {
    expect(httpStatusForScanCode("payload_too_large")).toBe(413);
    expect(new PayloadTooLargeError().code).toBe("payload_too_large");
  });

  it("maps timeout to HTTP 504", () => {
    expect(httpStatusForScanCode("timeout")).toBe(504);
    expect(new ScanTimeoutError().code).toBe("timeout");
  });
});

describe("scan handler deadline", () => {
  it("resolves when the work finishes in time", async () => {
    await expect(withDeadline(Promise.resolve("ok"), 50)).resolves.toBe("ok");
  });

  it("throws ScanTimeoutError when the work exceeds the budget", async () => {
    await expect(
      withDeadline(
        new Promise((resolve) => {
          setTimeout(resolve, 80);
        }),
        20,
      ),
    ).rejects.toBeInstanceOf(ScanTimeoutError);
  });
});
