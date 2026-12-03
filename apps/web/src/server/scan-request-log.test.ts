import { describe, expect, it } from "vitest";
import { appVersionFrom, requestIdFrom, scanRequestLogLine } from "./scan-request-log";

describe("scan request log", () => {
  it("builds one JSON line with request id, status, duration, and app version", () => {
    const line = scanRequestLogLine({
      requestId: "iad1::abc",
      status: 200,
      durationMs: 812,
      appVersion: "8",
    });
    expect(JSON.parse(line)).toEqual({
      event: "scans",
      request_id: "iad1::abc",
      status: 200,
      duration_ms: 812,
      app_version: "8",
    });
    expect(line).not.toMatch(/image|key|token|device/i);
  });

  it("reads x-vercel-id and x-app-version", () => {
    const request = new Request("http://localhost/api/scans", {
      headers: { "x-vercel-id": "iad1::x", "x-app-version": "8" },
    });
    expect(requestIdFrom(request)).toBe("iad1::x");
    expect(appVersionFrom(request)).toBe("8");
  });
});
