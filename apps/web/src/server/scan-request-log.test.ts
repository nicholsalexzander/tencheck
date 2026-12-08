import { describe, expect, it, vi } from "vitest";
import { DEFAULT_GEMINI_FALLBACK_MODEL, DEFAULT_GEMINI_MODEL, GEMINI_ATTEMPT_TIMEOUT_MS } from "@tencheck/shared";
import { estimateGeminiCostUsd, geminiUpstreamFrom, requestGeminiFindings } from "./grading/gemini";
import {
  appVersionFrom,
  GEMINI_LOG_MESSAGE_MAX,
  GEMINI_RPC_STATUS_MAX,
  geminiAttemptFlagsFromResponse,
  geminiUsageFromResponse,
  logScanRequest,
  recordCaptureMeta,
  recordFaceCvTimings,
  recordPrecheckLog,
  recordRetakeReasons,
  recordScanId,
  recordScanTimings,
  type PrecheckScanLog,
  requestIdFrom,
  sanitizeGeminiLogText,
  sanitizeGeminiRpcStatus,
  scanRequestLogLine,
  withScanLogContext,
  type GeminiUsageLog,
} from "./scan-request-log";

const FAKE_GEMINI_KEY = "AIzaSyFakeKeyNeverLogThis1234567890abcd";

describe("geminiAttemptFlagsFromResponse", () => {
  it("reads is_trading_card.value, is_trading_card.confidence, and flags.holder_present.value", () => {
    expect(
      geminiAttemptFlagsFromResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    is_trading_card: { value: false, confidence: 0.81 },
                    flags: { holder_present: { value: true, confidence: 0.9 } },
                  }),
                },
              ],
            },
          },
        ],
      }),
    ).toEqual({
      is_trading_card: false,
      is_trading_card_confidence: 0.81,
      holder_present: true,
    });
  });

  it("returns nulls when the body is missing, unparsable, or a timeout with no JSON", () => {
    expect(geminiAttemptFlagsFromResponse(null)).toEqual({
      is_trading_card: null,
      is_trading_card_confidence: null,
      holder_present: null,
    });
    expect(geminiAttemptFlagsFromResponse({ error: { status: "UNAVAILABLE" } })).toEqual({
      is_trading_card: null,
      is_trading_card_confidence: null,
      holder_present: null,
    });
    expect(
      geminiAttemptFlagsFromResponse({
        candidates: [{ content: { parts: [{ text: "{not-json" }] } }],
      }),
    ).toEqual({
      is_trading_card: null,
      is_trading_card_confidence: null,
      holder_present: null,
    });
    expect(
      geminiAttemptFlagsFromResponse({
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify({ flags: { holder_present: { confidence: 0.4 } } }) }],
            },
          },
        ],
      }),
    ).toEqual({
      is_trading_card: null,
      is_trading_card_confidence: null,
      holder_present: null,
    });
  });
});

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

    const withScan = scanRequestLogLine({
      requestId: "iad1::abc",
      status: 200,
      durationMs: 812,
      appVersion: "8",
      scanId: "scan-uuid-example",
    });
    expect(JSON.parse(withScan).scan_id).toBe("scan-uuid-example");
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
      primary_upstream_status?: { status?: number; error?: string };
      gemini_attempt_log?: Array<{ status?: number; error?: string }>;
    };
    expect(logged.gemini_status).toBe(503);
    expect(logged.gemini_error).toBe("UNAVAILABLE");
    expect(logged.primary_upstream_status).toEqual({ status: 503, error: "UNAVAILABLE" });
    expect(logged.gemini_attempt_log?.[0]).toMatchObject({ status: 503, error: "UNAVAILABLE" });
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
    expect(sanitizeGeminiRpcStatus("UNAVAILABLE")).toBe("UNAVAILABLE");
    expect(sanitizeGeminiRpcStatus(`UNAVAILABLE ?key=${FAKE_GEMINI_KEY}`)).not.toContain(FAKE_GEMINI_KEY);
    expect(sanitizeGeminiRpcStatus("RESOURCE_EXHAUSTED")?.length).toBeLessThanOrEqual(GEMINI_RPC_STATUS_MAX);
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
          model: "gemini-3.6-flash",
          fallbackModel: "gemini-3.8-flash",
          transport: async (_body, model) => {
            n += 1;
            if (model === "gemini-3.6-flash") {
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
        expect(result.model).toBe("gemini-3.8-flash");
        expect(n).toBe(2);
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
      primary_upstream_status?: { status?: number; error?: string };
      gemini_attempt_log?: Array<{ model: string; status?: number; error?: string }>;
    };
    expect(logged.gemini_model).toBe("gemini-3.8-flash");
    expect(logged.gemini_status).toBe(200);
    expect(logged.gemini_attempts).toBe(logged.gemini_attempt_log?.length);
    expect(logged.gemini_attempts).toBe(2);
    expect(logged.primary_upstream_status).toEqual({ status: 503, error: "UNAVAILABLE" });
    expect(logged.gemini_attempt_log?.[0]).toMatchObject({
      model: "gemini-3.6-flash",
      status: 503,
      error: "UNAVAILABLE",
      outcome: "busy",
    });
    expect(logged.gemini_attempt_log?.at(-1)).toMatchObject({
      model: "gemini-3.8-flash",
      status: 200,
      outcome: "ok",
    });
    expect(logged.gemini_attempt_log?.at(-1)?.error).toBeUndefined();
    expect(line).not.toContain(FAKE_GEMINI_KEY);
    expect(line).not.toMatch(/inlineData|image\/png/i);
    info.mockRestore();
  });

  it("logs scan_id, primary_upstream_status, and RPC strings, never secrets or prompt text", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const request = new Request("http://localhost/api/scans", {
      headers: { "x-app-version": "12" },
    });
    const SCAN_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    vi.useFakeTimers();
    vi.setSystemTime(0);
    try {
      await withScanLogContext(async () => {
        recordScanId(SCAN_ID);
        const pending = requestGeminiFindings({
          crops: [{ id: "front_tl", png: SECRET_PNG, width: 1, height: 1 }],
          cardName: SECRET_CARD,
          key: FAKE_GEMINI_KEY,
          model: DEFAULT_GEMINI_MODEL,
          fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
          transport: async (_body, model) => {
            if (model === DEFAULT_GEMINI_MODEL) {
              return {
                ok: false,
                status: 503,
                json: {
                  error: {
                    code: 503,
                    message: `The model is overloaded. ?key=${FAKE_GEMINI_KEY}`,
                    status: "UNAVAILABLE",
                  },
                },
              };
            }
            return { ok: true, status: 200, json: okGeminiJson(EXAMPLE_USAGE) };
          },
        });
        await vi.advanceTimersByTimeAsync(50);
        const result = await pending;
        expect(result.ok).toBe(true);
        logScanRequest(request, 200, 0);
      });
    } finally {
      vi.useRealTimers();
    }
    const line = String(info.mock.calls[0]?.[0]);
    const logged = JSON.parse(line) as {
      event?: string;
      scan_id?: string;
      primary_upstream_status?: { status?: number; error?: string };
      gemini_attempt_log?: Array<{
        model: string;
        status?: number;
        error?: string;
        outcome?: string;
        usage: GeminiUsageLog | null;
      }>;
    };
    expect(logged.event).toBe("scans");
    expect(logged.scan_id).toBe(SCAN_ID);
    expect(logged.primary_upstream_status).toEqual({ status: 503, error: "UNAVAILABLE" });
    expect(logged.gemini_attempt_log).toHaveLength(2);
    expect(logged.gemini_attempt_log?.[0]).toMatchObject({
      model: DEFAULT_GEMINI_MODEL,
      status: 503,
      error: "UNAVAILABLE",
      outcome: "busy",
      usage: null,
    });
    expect(logged.gemini_attempt_log?.[1]).toMatchObject({
      model: DEFAULT_GEMINI_FALLBACK_MODEL,
      status: 200,
      outcome: "ok",
      usage: EXAMPLE_USAGE,
    });
    expectPrivateScanLog(line);
    expect(line).not.toMatch(/GEMINI_API_KEY|user_id|email|@|x-goog-api-key/i);
    info.mockRestore();
  });
});

const SECRET_PNG = Buffer.from("FAKE_IMAGE_BYTES_NEVER_LOG_THIS");
const SECRET_CARD = "Charizard EX personal-data-never-log";

/** Example Gemini usageMetadata numbers (not real traffic). */
const EXAMPLE_USAGE = {
  promptTokenCount: 1842,
  candidatesTokenCount: 256,
  thoughtsTokenCount: 128,
  totalTokenCount: 2226,
  promptTokensDetails: [
    { modality: "TEXT", tokenCount: 210 },
    { modality: "IMAGE", tokenCount: 1632 },
  ],
  candidatesTokensDetails: [{ modality: "TEXT", tokenCount: 256 }],
} as const;

function findingsText() {
  return JSON.stringify({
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
  });
}

function okGeminiJson(usageMetadata?: unknown) {
  const json: Record<string, unknown> = {
    candidates: [{ content: { parts: [{ text: findingsText() }] } }],
  };
  if (usageMetadata !== undefined) json.usageMetadata = usageMetadata;
  return json;
}

function expectPrivateScanLog(line: string) {
  expect(line).not.toContain(FAKE_GEMINI_KEY);
  expect(line).not.toContain(SECRET_PNG.toString("base64"));
  expect(line).not.toContain("FAKE_IMAGE_BYTES_NEVER_LOG_THIS");
  expect(line).not.toContain(SECRET_CARD);
  expect(line).not.toMatch(/inlineData|image\/png|You are TenCheck|GEMINI_FINDINGS_PROMPT/i);
  expect(line).not.toMatch(/x-goog-api-key|\bAIza/i);
}

async function loggedScanLine(
  run: () => Promise<unknown>,
  status = 200,
): Promise<{ line: string; logged: Record<string, unknown> }> {
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  const request = new Request("http://localhost/api/scans", {
    headers: { "x-app-version": "12" },
  });
  try {
    await withScanLogContext(async () => {
      await run();
      logScanRequest(request, status, Date.now() - 20);
    });
    const line = String(info.mock.calls[0]?.[0]);
    return { line, logged: JSON.parse(line) as Record<string, unknown> };
  } finally {
    info.mockRestore();
  }
}

describe("gemini usageMetadata on scans log", () => {
  it("copies Gemini usageMetadata field names, including thoughts and modality details", () => {
    expect(geminiUsageFromResponse({ usageMetadata: EXAMPLE_USAGE })).toEqual({
      promptTokenCount: 1842,
      candidatesTokenCount: 256,
      thoughtsTokenCount: 128,
      totalTokenCount: 2226,
      promptTokensDetails: [
        { modality: "TEXT", tokenCount: 210 },
        { modality: "IMAGE", tokenCount: 1632 },
      ],
      candidatesTokensDetails: [{ modality: "TEXT", tokenCount: 256 }],
    });
  });

  it("sets each count to null when usageMetadata is present but incomplete, and omits details", () => {
    expect(geminiUsageFromResponse({ usageMetadata: { promptTokenCount: 9 } })).toEqual({
      promptTokenCount: 9,
      candidatesTokenCount: null,
      thoughtsTokenCount: null,
      totalTokenCount: null,
    });
  });

  it("returns null usage when usageMetadata is missing or malformed, and never throws", () => {
    expect(geminiUsageFromResponse(undefined)).toBeNull();
    expect(geminiUsageFromResponse(null)).toBeNull();
    expect(geminiUsageFromResponse({})).toBeNull();
    expect(geminiUsageFromResponse({ usageMetadata: null })).toBeNull();
    expect(geminiUsageFromResponse({ usageMetadata: "nope" })).toBeNull();
    const throwing = {
      get usageMetadata() {
        throw new Error("usageMetadata getter failed");
      },
    };
    expect(() => geminiUsageFromResponse(throwing)).not.toThrow();
    expect(geminiUsageFromResponse(throwing)).toBeNull();
  });

  it("does not copy extra usageMetadata keys (no prompt text, images, or secrets)", () => {
    const usage = geminiUsageFromResponse({
      usageMetadata: {
        ...EXAMPLE_USAGE,
        cachedContentTokenCount: 4,
        prompt: "You are TenCheck",
        inlineData: { mimeType: "image/png", data: "abc" },
      },
      candidates: [{ content: { parts: [{ text: "secret-response" }] } }],
    });
    expect(usage).toEqual({
      promptTokenCount: 1842,
      candidatesTokenCount: 256,
      thoughtsTokenCount: 128,
      totalTokenCount: 2226,
      promptTokensDetails: [
        { modality: "TEXT", tokenCount: 210 },
        { modality: "IMAGE", tokenCount: 1632 },
      ],
      candidatesTokensDetails: [{ modality: "TEXT", tokenCount: 256 }],
    });
    expect(JSON.stringify(usage)).not.toMatch(/You are TenCheck|inlineData|image\/png|secret-response/);
  });

  it("logs usage on a successful try with full usageMetadata", async () => {
    const { line, logged } = await loggedScanLine(async () => {
      const result = await requestGeminiFindings({
        crops: [{ id: "front_tl", png: SECRET_PNG, width: 1, height: 1 }],
        cardName: SECRET_CARD,
        key: FAKE_GEMINI_KEY,
        maxRetries: 0,
        fallbackModel: null,
        transport: async () => ({ ok: true, status: 200, json: okGeminiJson(EXAMPLE_USAGE) }),
      });
      expect(result.ok).toBe(true);
    });
    const attempts = logged.gemini_attempt_log as Array<{
      model: string;
      status?: number;
      outcome?: string;
      latency_ms?: number;
      usage: GeminiUsageLog | null;
    }>;
    expect(attempts).toHaveLength(1);
    expect(attempts[0]).toMatchObject({
      model: DEFAULT_GEMINI_MODEL,
      status: 200,
      outcome: "ok",
      usage: {
        ...EXAMPLE_USAGE,
        cost_usd: estimateGeminiCostUsd(1842, 256, 128),
      },
    });
    expect(attempts[0]?.usage?.promptTokenCount).toBe(1842);
    expect(attempts[0]?.usage?.candidatesTokenCount).toBe(256);
    expect(attempts[0]?.usage?.thoughtsTokenCount).toBe(128);
    expect(attempts[0]?.usage?.cost_usd).toBe(estimateGeminiCostUsd(1842, 256, 128));
    expect(typeof attempts[0]?.latency_ms).toBe("number");
    expectPrivateScanLog(line);
  });

  it("logs usage null when a successful try has no usageMetadata", async () => {
    const { line, logged } = await loggedScanLine(async () => {
      const result = await requestGeminiFindings({
        crops: [{ id: "front_tl", png: SECRET_PNG, width: 1, height: 1 }],
        cardName: SECRET_CARD,
        key: FAKE_GEMINI_KEY,
        maxRetries: 0,
        fallbackModel: null,
        transport: async () => ({ ok: true, status: 200, json: okGeminiJson() }),
      });
      expect(result.ok).toBe(true);
    });
    const attempts = logged.gemini_attempt_log as Array<{ usage: GeminiUsageLog | null }>;
    expect(attempts).toHaveLength(1);
    expect(attempts[0]?.usage).toBeNull();
    expectPrivateScanLog(line);
  });

  it("logs usage null on a failed try", async () => {
    const { line, logged } = await loggedScanLine(async () => {
      const result = await requestGeminiFindings({
        crops: [{ id: "front_tl", png: SECRET_PNG, width: 1, height: 1 }],
        cardName: SECRET_CARD,
        key: FAKE_GEMINI_KEY,
        maxRetries: 0,
        fallbackModel: null,
        transport: async () => ({
          ok: false,
          status: 500,
          json: { error: { code: 500, message: "internal", status: "INTERNAL" } },
        }),
      });
      expect(result.ok).toBe(false);
    });
    const attempts = logged.gemini_attempt_log as Array<{
      status?: number;
      outcome?: string;
      usage: GeminiUsageLog | null;
    }>;
    expect(attempts).toHaveLength(1);
    expect(attempts[0]).toMatchObject({
      model: DEFAULT_GEMINI_MODEL,
      status: 500,
      outcome: "error",
      usage: null,
    });
    expectPrivateScanLog(line);
  });

  it("logs usage null on a timed-out try", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const request = new Request("http://localhost/api/scans", {
      headers: { "x-app-version": "12" },
    });
    try {
      await withScanLogContext(async () => {
        const pending = requestGeminiFindings({
          crops: [{ id: "front_tl", png: SECRET_PNG, width: 1, height: 1 }],
          cardName: SECRET_CARD,
          key: FAKE_GEMINI_KEY,
          model: DEFAULT_GEMINI_MODEL,
          fallbackModel: null,
          maxRetries: 0,
          attemptTimeoutMs: GEMINI_ATTEMPT_TIMEOUT_MS,
          transport: async () => {
            await new Promise(() => {});
            return { ok: false, json: null };
          },
        });
        const assertion = expect(pending).rejects.toMatchObject({ name: "GradingBusyError" });
        await vi.advanceTimersByTimeAsync(GEMINI_ATTEMPT_TIMEOUT_MS);
        await assertion;
        logScanRequest(request, 503, 0);
      });
    } finally {
      vi.useRealTimers();
    }
    const line = String(info.mock.calls[0]?.[0]);
    const logged = JSON.parse(line) as {
      gemini_attempt_log?: Array<{
        status?: number | string;
        outcome?: string;
        usage: GeminiUsageLog | null;
      }>;
    };
    expect(logged.gemini_attempt_log?.[0]).toMatchObject({
      model: DEFAULT_GEMINI_MODEL,
      status: "timeout",
      outcome: "timeout",
      usage: null,
      is_trading_card: null,
      is_trading_card_confidence: null,
      holder_present: null,
    });
    expectPrivateScanLog(line);
    info.mockRestore();
  });

  it("logs is_trading_card, confidence, and holder_present from a parsed attempt, null on timeout", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const request = new Request("http://localhost/api/scans", {
      headers: { "x-app-version": "12" },
    });
    try {
      await withScanLogContext(async () => {
        const pending = requestGeminiFindings({
          crops: [{ id: "front_tl", png: SECRET_PNG, width: 1, height: 1 }],
          cardName: SECRET_CARD,
          key: FAKE_GEMINI_KEY,
          model: DEFAULT_GEMINI_MODEL,
          fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
          attemptTimeoutMs: GEMINI_ATTEMPT_TIMEOUT_MS,
          transport: async (_body, model) => {
            if (model === DEFAULT_GEMINI_MODEL) {
              await new Promise(() => {});
              return { ok: false, json: null };
            }
            return {
              ok: true,
              status: 200,
              json: okGeminiJson(EXAMPLE_USAGE),
            };
          },
        });
        await vi.advanceTimersByTimeAsync(GEMINI_ATTEMPT_TIMEOUT_MS);
        const result = await pending;
        expect(result.ok).toBe(true);
        logScanRequest(request, 200, 0);
      });
    } finally {
      vi.useRealTimers();
    }
    const line = String(info.mock.calls[0]?.[0]);
    const logged = JSON.parse(line) as {
      gemini_attempt_log?: Array<{
        model: string;
        status?: number | string;
        outcome?: string;
        is_trading_card: boolean | null;
        is_trading_card_confidence: number | null;
        holder_present: boolean | null;
      }>;
    };
    expect(logged.gemini_attempt_log).toHaveLength(2);
    expect(logged.gemini_attempt_log?.[0]).toEqual(
      expect.objectContaining({
        model: DEFAULT_GEMINI_MODEL,
        status: "timeout",
        outcome: "timeout",
        is_trading_card: null,
        is_trading_card_confidence: null,
        holder_present: null,
      }),
    );
    expect(logged.gemini_attempt_log?.[1]).toEqual(
      expect.objectContaining({
        model: DEFAULT_GEMINI_FALLBACK_MODEL,
        status: 200,
        outcome: "ok",
        is_trading_card: true,
        is_trading_card_confidence: 0.95,
        holder_present: false,
      }),
    );
    expect(line).not.toMatch(/inlineData|image\/png|base64|https?:\/\/|AIza|key=/i);
    expectPrivateScanLog(line);
    info.mockRestore();
  });

  it("logs null usage on a failed try then real usage on the successful retry", async () => {
    vi.useFakeTimers();
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const request = new Request("http://localhost/api/scans", {
      headers: { "x-app-version": "12" },
    });
    try {
      await withScanLogContext(async () => {
        let n = 0;
        const pending = requestGeminiFindings({
          crops: [{ id: "front_tl", png: SECRET_PNG, width: 1, height: 1 }],
          cardName: SECRET_CARD,
          key: FAKE_GEMINI_KEY,
          model: DEFAULT_GEMINI_MODEL,
          fallbackModel: null,
          transport: async (_body, model) => {
            n += 1;
            if (n === 1) {
              return {
                ok: false,
                status: 503,
                json: { error: { code: 503, message: "high demand", status: "UNAVAILABLE" } },
              };
            }
            expect(model).toBe(DEFAULT_GEMINI_MODEL);
            return { ok: true, status: 200, json: okGeminiJson(EXAMPLE_USAGE) };
          },
        });
        const assertion = pending.then((result) => result);
        await vi.runAllTimersAsync();
        const result = await assertion;
        expect(result.ok).toBe(true);
        expect(n).toBe(2);
        logScanRequest(request, 200, Date.now() - 40);
      });
    } finally {
      vi.useRealTimers();
    }
    const line = String(info.mock.calls[0]?.[0]);
    const logged = JSON.parse(line) as {
      gemini_attempt_log?: Array<{
        model: string;
        status?: number;
        outcome?: string;
        usage: GeminiUsageLog | null;
      }>;
    };
    expect(logged.gemini_attempt_log).toHaveLength(2);
    expect(logged.gemini_attempt_log?.[0]).toMatchObject({
      model: DEFAULT_GEMINI_MODEL,
      status: 503,
      error: "UNAVAILABLE",
      outcome: "busy",
      usage: null,
    });
    expect(logged.gemini_attempt_log?.[1]).toMatchObject({
      model: DEFAULT_GEMINI_MODEL,
      status: 200,
      outcome: "ok",
      usage: EXAMPLE_USAGE,
    });
    expectPrivateScanLog(line);
    info.mockRestore();
  });
});

describe("precheck numbers on scans log", () => {
  const sample: PrecheckScanLog = {
    reason: "precheck_card_not_found",
    skipped_vision: true,
    faces: [
      {
        face: "front",
        ok: false,
        quad_source: "fitted",
        outline_confident: false,
        edge_support_min: 0.31,
        aspect_error_pct: 21.25,
        print_energy: 9.8,
        colorfulness: 22.1,
        grid_score: 0.02,
        holder_plastic: { rigid_outer_edge: false },
        image_w: 1600,
        image_h: 1200,
        card_long_side_px: 1600,
        frame_margin_pct: 0,
        quad_fit_residual_px: 0.8,
        outline_fit_residual_px: { top: 0.4, right: 0.6, bottom: 0.5, left: 3.2 },
      },
    ],
  };

  it("adds timings_ms to the JSON line only when recorded", () => {
    const without = JSON.parse(scanRequestLogLine({ requestId: "r", status: 200, durationMs: 1, appVersion: null }));
    expect(without.timings_ms).toBeUndefined();
    const line = scanRequestLogLine({
      requestId: "r",
      status: 200,
      durationMs: 1,
      appVersion: null,
      timings: {
        multipart_parse: 12,
        inspect_front: 1100,
        inspect_back: 980,
        gemini: 33600,
        persist: 40,
        front: { decode: 80, downscale: 200, outline: 400, warp: 150, crops: 90, glare: 120, precheck: 50, encode: 20 },
      },
    });
    expect(JSON.parse(line).timings_ms).toEqual({
      multipart_parse: 12,
      inspect_front: 1100,
      inspect_back: 980,
      gemini: 33600,
      persist: 40,
      front: { decode: 80, downscale: 200, outline: 400, warp: 150, crops: 90, glare: 120, precheck: 50, encode: 20 },
    });
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      withScanLogContext(() => {
        recordScanTimings({ multipart_parse: 9, inspect_front: 50 });
        recordFaceCvTimings("front", { decode: 7, outline: 20 });
        recordFaceCvTimings("front", { warp: 11 });
        logScanRequest(new Request("http://localhost/api/scans"), 200, Date.now());
      });
      const logged = JSON.parse(String(info.mock.calls.at(-1)?.[0])) as {
        timings_ms?: { multipart_parse?: number; inspect_front?: number; front?: { decode?: number; outline?: number; warp?: number } };
      };
      expect(logged.timings_ms?.multipart_parse).toBe(9);
      expect(logged.timings_ms?.inspect_front).toBe(50);
      expect(logged.timings_ms?.front).toEqual({ decode: 7, outline: 20, warp: 11 });
    } finally {
      info.mockRestore();
    }
    expect(() => recordScanTimings({ persist: 1 })).not.toThrow();
  });

  it("adds the precheck block to the JSON line only when recorded", () => {
    const without = JSON.parse(scanRequestLogLine({ requestId: "r", status: 200, durationMs: 1, appVersion: null }));
    expect(without.precheck).toBeUndefined();
    const line = scanRequestLogLine({ requestId: "r", status: 200, durationMs: 1, appVersion: null, precheck: sample });
    expect(JSON.parse(line).precheck).toEqual(sample);
    expect(line).not.toMatch(/AIza|png|base64/i);
  });

  it("logScanRequest prints the precheck recorded inside the request context", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      withScanLogContext(() => {
        recordPrecheckLog(sample);
        logScanRequest(new Request("http://localhost/api/scans"), 200, Date.now());
      });
      const logged = JSON.parse(String(info.mock.calls.at(-1)?.[0]));
      expect(logged.precheck.reason).toBe("precheck_card_not_found");
      expect(logged.precheck.faces[0].outline_confident).toBe(false);
    } finally {
      info.mockRestore();
    }
  });

  it("recordPrecheckLog is a no-op outside a request context", () => {
    expect(() => recordPrecheckLog(sample)).not.toThrow();
  });

  it("adds final retake reason codes to the JSON line, never image bytes or secrets", () => {
    const line = scanRequestLogLine({
      requestId: "r",
      status: 200,
      durationMs: 1,
      appVersion: null,
      precheck: sample,
      retakeReasons: ["precheck_card_not_found"],
    });
    const logged = JSON.parse(line) as {
      retake_reasons?: string[];
      precheck?: PrecheckScanLog;
    };
    expect(logged.retake_reasons).toEqual(["precheck_card_not_found"]);
    expect(logged.precheck?.faces[0]?.outline_fit_residual_px).toEqual({
      top: 0.4,
      right: 0.6,
      bottom: 0.5,
      left: 3.2,
    });
    expect(line).not.toMatch(/AIza|png|base64|inlineData/i);
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      withScanLogContext(() => {
        recordPrecheckLog(sample);
        recordRetakeReasons(["occlusion", "resolution"]);
        logScanRequest(new Request("http://localhost/api/scans"), 200, Date.now());
      });
      const printed = JSON.parse(String(info.mock.calls.at(-1)?.[0]));
      expect(printed.retake_reasons).toEqual(["occlusion", "resolution"]);
    } finally {
      info.mockRestore();
    }
    expect(() => recordRetakeReasons(["resolution"])).not.toThrow();
  });
});

describe("capture_meta on scans log", () => {
  const sample = {
    app_version: "0.1.0",
    app_build: "20",
    front: {
      source: "live_finder_auto" as const,
      zoom: {
        applied: 2.5,
        computed: 2.8,
        clamped: 2.5,
        lens: "builtInWideAngleCamera",
        min_focus_distance_mm: 150,
        model: "iPhone14,5",
      },
      lock: {
        margin_left_pct: 12.1,
        margin_right_pct: 11.8,
        margin_top_pct: 10,
        margin_bottom_pct: 10.2,
        card_height_pct: 79.8,
        aspect_error_pct: 2.4,
        confidence: 0.91,
        margin_ok: true,
        height_ok: true,
      },
      photo_size: { before: { w: 3024, h: 4032 }, after: { w: 1800, h: 2400 } },
    },
  };

  it("omits capture_meta unless recorded, then prints numbers and enums only", () => {
    const without = JSON.parse(scanRequestLogLine({ requestId: "r", status: 200, durationMs: 1, appVersion: null }));
    expect(without.capture_meta).toBeUndefined();
    const line = scanRequestLogLine({
      requestId: "r",
      status: 200,
      durationMs: 1,
      appVersion: "20",
      captureMeta: sample,
    });
    expect(JSON.parse(line).capture_meta).toEqual(sample);
    expect(line).not.toMatch(/user_id|device_id|AIza|data:image|file:\/\//i);
  });

  it("logScanRequest prints capture_meta recorded inside the request context", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      withScanLogContext(() => {
        recordCaptureMeta(sample);
        logScanRequest(new Request("http://localhost/api/scans"), 200, Date.now());
      });
      const logged = JSON.parse(String(info.mock.calls.at(-1)?.[0]));
      expect(logged.event).toBe("scans");
      expect(logged.capture_meta.front.source).toBe("live_finder_auto");
      expect(logged.capture_meta.front.zoom.model).toBe("iPhone14,5");
    } finally {
      info.mockRestore();
    }
    expect(() => recordCaptureMeta(sample)).not.toThrow();
  });
});
