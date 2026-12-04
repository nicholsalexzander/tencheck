import { describe, expect, it, vi } from "vitest";
import { geminiUpstreamFrom, requestGeminiFindings } from "./grading/gemini";
import {
  appVersionFrom,
  GEMINI_LOG_MESSAGE_MAX,
  logScanRequest,
  requestIdFrom,
  sanitizeGeminiLogText,
  scanRequestLogLine,
  withScanLogContext,
} from "./scan-request-log";

const FAKE_GEMINI_KEY = "AIzaSyFakeKeyNeverLogThis1234567890abcd";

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

  it("includes Gemini upstream HTTP status and error.status, never a fake API key", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const request = new Request("http://localhost/api/scans", {
      headers: { "x-vercel-id": "iad1::gem", "x-app-version": "8" },
    });
    await withScanLogContext(async () => {
      await expect(
        requestGeminiFindings({
          crops: [{ id: "front_tl", png: Buffer.from("x"), width: 1, height: 1 }],
          cardName: "Test",
          key: FAKE_GEMINI_KEY,
          maxRetries: 0,
          fallbackModel: null,
          transport: async () => ({
            ok: false,
            status: 503,
            json: {
              error: {
                code: 503,
                message: `The model is overloaded. Retry https://generativelanguage.googleapis.com/v1beta/models/x:generateContent?key=${FAKE_GEMINI_KEY}`,
                status: "UNAVAILABLE",
              },
            },
          }),
        }),
      ).rejects.toMatchObject({
        name: "GradingBusyError",
        upstreamStatus: 503,
        upstreamError: "UNAVAILABLE",
      });
      logScanRequest(request, 503, Date.now() - 12);
    });
    expect(info).toHaveBeenCalledTimes(1);
    const line = String(info.mock.calls[0]?.[0]);
    const logged = JSON.parse(line) as {
      gemini_status?: number;
      gemini_error?: string;
      gemini_message?: string;
    };
    expect(logged.gemini_status).toBe(503);
    expect(logged.gemini_error).toBe("UNAVAILABLE");
    expect(logged.gemini_message).toMatch(/overloaded/i);
    expect(logged.gemini_message?.length).toBeLessThanOrEqual(GEMINI_LOG_MESSAGE_MAX);
    expect(line).not.toContain(FAKE_GEMINI_KEY);
    expect(line).not.toMatch(/\?key=/);
    expect(line).not.toMatch(/AIza/);
    expect(line).not.toMatch(/x-goog-api-key/i);
    expect(line).not.toMatch(/inlineData|image\/png|GEMINI_FINDINGS_PROMPT|You are TenCheck/i);
    info.mockRestore();
  });

  it("includes Gemini upstream status and error on non-busy failures too", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const request = new Request("http://localhost/api/scans", {
      headers: { "x-app-version": "8" },
    });
    await withScanLogContext(async () => {
      const result = await requestGeminiFindings({
        crops: [{ id: "front_tl", png: Buffer.from("x"), width: 1, height: 1 }],
        cardName: "Test",
        key: FAKE_GEMINI_KEY,
        maxRetries: 0,
        fallbackModel: null,
        transport: async () => ({
          ok: false,
          status: 400,
          json: {
            error: {
              code: 400,
              message: `API key not valid. Please pass a valid API key. ${FAKE_GEMINI_KEY}`,
              status: "INVALID_ARGUMENT",
            },
          },
        }),
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.upstreamStatus).toBe(400);
      expect(result.upstreamError).toBe("INVALID_ARGUMENT");
      expect(result.upstreamMessage).not.toContain(FAKE_GEMINI_KEY);
      logScanRequest(request, 200, Date.now() - 8);
    });
    const line = String(info.mock.calls[0]?.[0]);
    const logged = JSON.parse(line) as { gemini_status?: number; gemini_error?: string };
    expect(logged.gemini_status).toBe(400);
    expect(logged.gemini_error).toBe("INVALID_ARGUMENT");
    expect(line).not.toContain(FAKE_GEMINI_KEY);
    info.mockRestore();
  });

  it("strips keys and query strings from Gemini error.message", () => {
    const raw = `Overloaded https://generativelanguage.googleapis.com/v1beta/models/x:generateContent?key=${FAKE_GEMINI_KEY} x-goog-api-key: ${FAKE_GEMINI_KEY}`;
    const cleaned = sanitizeGeminiLogText(raw);
    expect(cleaned).not.toContain(FAKE_GEMINI_KEY);
    expect(cleaned).not.toMatch(/\?key=/);
    expect(cleaned.length).toBeLessThanOrEqual(GEMINI_LOG_MESSAGE_MAX);
    const parsed = geminiUpstreamFrom(
      { error: { status: "UNAVAILABLE", message: raw } },
      503,
    );
    expect(parsed.upstreamStatus).toBe(503);
    expect(parsed.upstreamError).toBe("UNAVAILABLE");
    expect(parsed.upstreamMessage).not.toContain(FAKE_GEMINI_KEY);
  });

  it("logs attempt count, per-attempt model and status, and the model used", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const request = new Request("http://localhost/api/scans", {
      headers: { "x-app-version": "9" },
    });
    vi.useFakeTimers();
    try {
      await withScanLogContext(async () => {
        let n = 0;
        const pending = requestGeminiFindings({
          crops: [{ id: "front_tl", png: Buffer.from("x"), width: 1, height: 1 }],
          cardName: "Test",
          key: FAKE_GEMINI_KEY,
          model: "gemini-3.8-flash",
          fallbackModel: "gemini-3.6-flash",
          transport: async (_body, model) => {
            n += 1;
            if (model === "gemini-3.8-flash") {
              return {
                ok: false,
                status: 503,
                json: { error: { code: 503, message: "high demand", status: "UNAVAILABLE" } },
              };
            }
            return {
              ok: true,
              status: 200,
              json: {
                candidates: [
                  {
                    content: {
                      parts: [
                        {
                          text: JSON.stringify({
                            defects: [
                              {
                                region: "front_tl",
                                type: "none",
                                severity: "none",
                                location: "front_tl",
                                evidence_crop_id: "front_tl",
                                confidence: 0.93,
                              },
                            ],
                            flags: {
                              holder_present: { value: false, confidence: 0.93 },
                              multiple_cards_or_slab: { value: false, confidence: 0.93 },
                              alteration_suspected: { value: false, confidence: 0.93 },
                            },
                            cut: { diamond_cut: "none", confidence: 0.93 },
                            design_borderless: { value: false, confidence: 0.95 },
                            is_trading_card: { value: true, confidence: 0.95 },
                          }),
                        },
                      ],
                    },
                  },
                ],
              },
            };
          },
        });
        const assertion = pending.then((result) => result);
        await vi.runAllTimersAsync();
        const result = await assertion;
        expect(result.ok).toBe(true);
        expect(result.model).toBe("gemini-3.6-flash");
        expect(n).toBeGreaterThan(1);
        logScanRequest(request, 200, Date.now() - 40);
      });
    } finally {
      vi.useRealTimers();
    }
    const line = String(info.mock.calls[0]?.[0]);
    const logged = JSON.parse(line) as {
      gemini_status?: number;
      gemini_model?: string;
      gemini_attempts?: number;
      gemini_attempt_log?: Array<{ model: string; status?: number }>;
    };
    expect(logged.gemini_model).toBe("gemini-3.6-flash");
    expect(logged.gemini_status).toBe(200);
    expect(logged.gemini_attempts).toBe(logged.gemini_attempt_log?.length);
    expect(logged.gemini_attempts).toBeGreaterThanOrEqual(2);
    expect(logged.gemini_attempt_log?.[0]).toMatchObject({
      model: "gemini-3.8-flash",
      status: 503,
      outcome: "busy",
    });
    expect(logged.gemini_attempt_log?.at(-1)).toMatchObject({
      model: "gemini-3.6-flash",
      status: 200,
      outcome: "ok",
    });
    expect(line).not.toContain(FAKE_GEMINI_KEY);
    expect(line).not.toMatch(/inlineData|image\/png/i);
    info.mockRestore();
  });
});
