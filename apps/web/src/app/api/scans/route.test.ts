import { describe, expect, it, vi } from "vitest";
import {
  FRIENDLY_GRADING_BUSY,
  FRIENDLY_GRADING_UNAVAILABLE,
  INVALID_GRADER_MESSAGE,
  SCAN_ROUTE_MAX_DURATION_SECONDS,
  scanErrorBody,
} from "@tencheck/shared";
import { GradingBusyError, GradingUnavailableError } from "@/server/grading";
import { ScanTimeoutError } from "@/server/scan-limits";
import { isAbortOrTimeout, scanCatchResponse } from "@/server/scan-route-errors";
import { InvalidGraderError } from "@/server/scan-service";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { maxDuration, POST } from "./route";

describe("scans route payload guard", () => {
  it("returns a 413 JSON body when Content-Length exceeds the cap, without grading", async () => {
    const request = new Request("http://localhost/api/scans", {
      method: "POST",
      headers: {
        "content-type": "multipart/form-data; boundary=----test",
        "content-length": "4500000",
      },
    });
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const res = await POST(request);
    expect(res.status).toBe(413);
    const json = (await res.json()) as { code?: string; error?: string; message?: string };
    expect(json.code).toBe("payload_too_large");
    expect(json.error).toBe("payload_too_large");
    expect(json.message).toBe(scanErrorBody("payload_too_large").message);
    expect(info).toHaveBeenCalledTimes(1);
    const logged = JSON.parse(String(info.mock.calls[0]?.[0]));
    expect(logged.event).toBe("scans");
    expect(logged.status).toBe(413);
    expect(typeof logged.duration_ms).toBe("number");
    expect(logged.gemini_status).toBeUndefined();
    info.mockRestore();
  });
});

describe("capture_meta telemetry", () => {
  it("parses capture_meta for the log and never passes it into createScan", () => {
    const src = readFileSync(fileURLToPath(new URL("./route.ts", import.meta.url)), "utf8");
    expect(src).toContain("parseCaptureMetaFromForm");
    expect(src).toContain("recordCaptureMeta");
    expect(src).toContain("appVersion,");
    expect(src).toContain("createScan(getDb(), {");
    const createIdx = src.indexOf("createScan(getDb(), {");
    const createBlock = src.slice(createIdx, src.indexOf("});", createIdx) + 3);
    expect(createBlock).toContain("appVersion");
    expect(createBlock).not.toContain("captureMeta");
    expect(createBlock).not.toContain("capture_meta");
  });
});

describe("scans route duration", () => {
  it("exports maxDuration 120 so Vercel does not kill the function at the 60s Fluid default", () => {
    expect(maxDuration).toBe(120);
    expect(maxDuration).toBe(SCAN_ROUTE_MAX_DURATION_SECONDS);
  });

  it("maps Gemini abort / ScanTimeoutError to a 504 JSON timeout body", async () => {
    const abort = new Error("The operation was aborted.");
    abort.name = "AbortError";
    expect(isAbortOrTimeout(abort)).toBe(true);
    const fromAbort = scanCatchResponse(abort);
    expect(fromAbort.status).toBe(504);
    await expect(fromAbort.json()).resolves.toEqual(scanErrorBody("timeout"));

    const fromGeminiHang = scanCatchResponse(
      new GradingBusyError(503, FRIENDLY_GRADING_BUSY, {
        timedOut: true,
        model: "gemini-3.6-flash",
      }),
    );
    expect(fromGeminiHang.status).toBe(503);
    await expect(fromGeminiHang.json()).resolves.toEqual(scanErrorBody("grading_busy"));
    expect(fromGeminiHang.status).not.toBe(504);

    const fromDeadline = scanCatchResponse(new ScanTimeoutError());
    expect(fromDeadline.status).toBe(504);
    await expect(fromDeadline.json()).resolves.toEqual(scanErrorBody("timeout"));

    const fromUnknown = scanCatchResponse(new Error("boom"));
    expect(fromUnknown.status).toBe(500);
    await expect(fromUnknown.json()).resolves.toEqual(scanErrorBody("internal_error"));

    const fromInvalidGrader = scanCatchResponse(new InvalidGraderError());
    expect(fromInvalidGrader.status).toBe(400);
    await expect(fromInvalidGrader.json()).resolves.toEqual(
      scanErrorBody("bad_request", { message: INVALID_GRADER_MESSAGE }),
    );

    for (const status of [400, 404, 500]) {
      const fromUnavailable = scanCatchResponse(
        new GradingUnavailableError(FRIENDLY_GRADING_UNAVAILABLE, status),
      );
      expect(fromUnavailable.status).toBe(status);
      await expect(fromUnavailable.json()).resolves.toEqual(
        scanErrorBody("grading_unavailable", { message: FRIENDLY_GRADING_UNAVAILABLE }),
      );
    }
  });
});
