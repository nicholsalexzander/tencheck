import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_GEMINI_FALLBACK_MODEL,
  DEFAULT_GEMINI_MODEL,
  FRIENDLY_GRADING_BUSY,
  FRIENDLY_GRADING_UNAVAILABLE,
  GEMINI_ATTEMPT_TIMEOUT_MS,
  GEMINI_BUDGET_MS,
  GEMINI_TIMEOUT_MS,
  GRADE_RULES,
  defaultFindings,
  hasGradeLikeOutput,
} from "@tencheck/shared";
import {
  applyGeminiToFindings,
  defaultGeminiTransport,
  estimateGeminiCostUsd,
  geminiBilledOutputTokens,
  geminiFallbackTimeoutMs,
  geminiHttpKind,
  geminiRetryWaitMs,
  geminiUsageLogWithCost,
  geminiUsageTokensFromJson,
  isGeminiQuotaBusy,
  isGeminiUnavailableBusy,
  isRetryableGeminiBusy,
  parseGeminiFindingsPayload,
  parseGeminiQuotaInfo,
  parseRetryAfterMs,
  requestGeminiFindings,
  resolveGeminiAttemptTimeoutMs,
  resolveGeminiFallbackModel,
  resolveGeminiModel,
  shouldSkipPrimaryRetries,
  EXPECTED_CROP_IDS,
  GEMINI_FINDINGS_PROMPT,
  GEMINI_INPUT_USD_PER_TOKEN,
  GEMINI_MIN_ATTEMPT_MS,
  GEMINI_OUTPUT_USD_PER_TOKEN,
  GEMINI_PRIMARY_RETRIES,
  GEMINI_RESPONSE_SCHEMA,
  type GeminiTransport,
} from "./gemini";
import { GradingBusyError } from "./provider";
import { logScanRequest, recordScanId, withScanLogContext } from "../scan-request-log";

const CLEAN_FLAGS = {
  holder_present: { value: false, confidence: 0.93 },
  multiple_cards_or_slab: { value: false, confidence: 0.93 },
  alteration_suspected: { value: false, confidence: 0.93 },
};
const DESIGN_BORDERLESS = { value: false, confidence: 0.95 };
const TRADING_CARD = { value: true, confidence: 0.95 };

function defect(id: string, type = "none", severity = "none") {
  return {
    region: id,
    type,
    severity,
    location: id,
    evidence_crop_id: id,
    confidence: 0.93,
  };
}

describe("Gemini findings parser", () => {
  it("accepts a findings-only payload and records cost from tokens", () => {
    const parsed = parseGeminiFindingsPayload({
      defects: EXPECTED_CROP_IDS.map((id) => defect(id)),
      flags: CLEAN_FLAGS,
      cut: { diamond_cut: "none", confidence: 0.93 },
      design_borderless: DESIGN_BORDERLESS,
      is_trading_card: TRADING_CARD,
    }, EXPECTED_CROP_IDS);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.findings.defects).toHaveLength(18);
    expect(GEMINI_RESPONSE_SCHEMA.required).toEqual([
      "defects",
      "flags",
      "cut",
      "design_borderless",
      "is_trading_card",
    ]);
    expect(estimateGeminiCostUsd(4000, 800)).toBeCloseTo(4000 * 0.75e-6 + 800 * 3.75e-6, 6);
  });

  it("rejects grade-like output instead of turning it into a grade", () => {
    const graded = parseGeminiFindingsPayload({
      defects: [],
      flags: CLEAN_FLAGS,
      grade: 10,
    });
    expect(graded.ok).toBe(false);
    if (graded.ok) return;
    expect(graded.reason).toMatch(/grade-like/i);
  });

  it("rejects unknown defect types against the rules-file enums", () => {
    const parsed = parseGeminiFindingsPayload({
      defects: [defect("front_tl", "magic_ding", "slight")],
      flags: CLEAN_FLAGS,
      cut: { diamond_cut: "none", confidence: 0.93 },
      design_borderless: DESIGN_BORDERLESS,
    });
    expect(parsed.ok).toBe(false);
    expect(GRADE_RULES.findings_schema.corners.types).toContain("whitening");
  });

  it("retakes when any of the 18 crop ids is missing", () => {
    const parsed = parseGeminiFindingsPayload(
      {
        defects: EXPECTED_CROP_IDS.filter((id) => id !== "front_tl").map((id) => defect(id)),
        flags: CLEAN_FLAGS,
        cut: { diamond_cut: "none", confidence: 0.93 },
        design_borderless: DESIGN_BORDERLESS,
        is_trading_card: TRADING_CARD,
      },
      EXPECTED_CROP_IDS,
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.reason).toMatch(/front_tl|model_output_invalid/);
  });

  it("does not treat {defects:[]} as a clean 10", () => {
    const parsed = parseGeminiFindingsPayload(
      { defects: [], flags: CLEAN_FLAGS, cut: { diamond_cut: "none", confidence: 0.93 }, design_borderless: DESIGN_BORDERLESS, is_trading_card: TRADING_CARD },
      EXPECTED_CROP_IDS,
    );
    expect(parsed.ok).toBe(false);
  });

  it("retakes when cut is missing", () => {
    const parsed = parseGeminiFindingsPayload(
      {
        defects: EXPECTED_CROP_IDS.map((id) => defect(id)),
        flags: CLEAN_FLAGS,
        design_borderless: DESIGN_BORDERLESS,
      },
      EXPECTED_CROP_IDS,
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.reason).toMatch(/cut/i);
  });

  it("allows one or more defects per crop and rejects none mixed with damage", () => {
    const extra = [
      ...EXPECTED_CROP_IDS.filter((id) => id !== "front_surface").map((id) => defect(id)),
      defect("front_surface", "scratch", "slight"),
      defect("front_surface", "stain", "slight"),
    ];
    const parsed = parseGeminiFindingsPayload(
      { defects: extra, flags: CLEAN_FLAGS, cut: { diamond_cut: "none", confidence: 0.93 }, design_borderless: DESIGN_BORDERLESS, is_trading_card: TRADING_CARD },
      EXPECTED_CROP_IDS,
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const applied = applyGeminiToFindings(
      defaultFindings({ corners: [], edges: [], surface: [] }),
      parsed.findings,
    );
    expect(applied.surface).toHaveLength(2);
    expect(applied.surface.map((s) => s.type).sort()).toEqual(["scratch", "stain"]);

    const mixed = parseGeminiFindingsPayload(
      {
        defects: [
          ...EXPECTED_CROP_IDS.filter((id) => id !== "front_surface").map((id) => defect(id)),
          defect("front_surface", "none", "none"),
          defect("front_surface", "scratch", "slight"),
        ],
        flags: CLEAN_FLAGS,
        cut: { diamond_cut: "none", confidence: 0.93 },
        design_borderless: DESIGN_BORDERLESS,
        is_trading_card: TRADING_CARD,
      },
      EXPECTED_CROP_IDS,
    );
    expect(mixed.ok).toBe(false);
    if (mixed.ok) return;
    expect(mixed.reason).toMatch(/none/i);
  });

  it("applyGeminiToFindings does not seed none@0.95 defaults", () => {
    const applied = applyGeminiToFindings(defaultFindings({ corners: [], edges: [] }), {
      defects: [],
      flags: CLEAN_FLAGS,
      cut: { diamond_cut: "none", confidence: 0.91 },
      design_borderless: DESIGN_BORDERLESS,
      is_trading_card: TRADING_CARD,
    });
    expect(applied.corners).toEqual([]);
    expect(applied.edges).toEqual([]);
    expect(applied.surface_scan_confidence).toEqual({ front: 0, back: 0 });
    expect(applied.cut?.confidence).toBe(0.91);
    expect(applied.flags.alteration_suspected?.confidence).toBe(0.93);
  });

  it("requires structured design_borderless and maps it onto findings", () => {
    const missing = parseGeminiFindingsPayload(
      {
        defects: EXPECTED_CROP_IDS.map((id) => defect(id)),
        flags: CLEAN_FLAGS,
        cut: { diamond_cut: "none", confidence: 0.93 },
      },
      EXPECTED_CROP_IDS,
    );
    expect(missing.ok).toBe(false);
    if (missing.ok) return;
    expect(missing.reason).toMatch(/design_borderless/i);

    const parsed = parseGeminiFindingsPayload(
      {
        defects: EXPECTED_CROP_IDS.map((id) => defect(id)),
        flags: CLEAN_FLAGS,
        cut: { diamond_cut: "none", confidence: 0.93 },
        design_borderless: { value: true, confidence: 0.95 },
        is_trading_card: TRADING_CARD,
      },
      EXPECTED_CROP_IDS,
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const applied = applyGeminiToFindings(defaultFindings({ corners: [], edges: [] }), parsed.findings);
    expect(applied.centering.design_borderless).toEqual({ value: true, confidence: 0.95 });
    expect(hasGradeLikeOutput(parsed.findings)).toBe(false);
  });

  it("requires is_trading_card {value, confidence} and maps it without defaulting true", () => {
    const missing = parseGeminiFindingsPayload(
      {
        defects: EXPECTED_CROP_IDS.map((id) => defect(id)),
        flags: CLEAN_FLAGS,
        cut: { diamond_cut: "none", confidence: 0.93 },
        design_borderless: DESIGN_BORDERLESS,
      },
      EXPECTED_CROP_IDS,
    );
    expect(missing.ok).toBe(false);
    if (missing.ok) return;
    expect(missing.reason).toMatch(/is_trading_card/i);

    const parsed = parseGeminiFindingsPayload(
      {
        defects: EXPECTED_CROP_IDS.map((id) => defect(id)),
        flags: CLEAN_FLAGS,
        cut: { diamond_cut: "none", confidence: 0.93 },
        design_borderless: DESIGN_BORDERLESS,
        is_trading_card: { value: false, confidence: 0.99 },
      },
      EXPECTED_CROP_IDS,
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const applied = applyGeminiToFindings(defaultFindings({ corners: [], edges: [], is_trading_card: undefined }), parsed.findings);
    expect(applied.is_trading_card).toEqual({ value: false, confidence: 0.99 });
  });

  it("prompt covers screens, printouts, proxies, non-card rectangles, and holders, and never a grade", () => {
    const prompt = GEMINI_FINDINGS_PROMPT.toLowerCase();
    for (const needle of [
      "screen",
      "screenshot",
      "printout",
      "proxy",
      "sleeve",
      "toploader",
      "slab",
      "phone",
      "monitor",
      "tv",
    ]) {
      expect(prompt, needle).toContain(needle);
    }
    expect(prompt).toContain("is_trading_card");
    expect(prompt).toContain(GRADE_RULES.findings_schema.is_trading_card.definition.toLowerCase());
    expect(prompt).toMatch(/never a grade|not a grader/);
    expect(GEMINI_FINDINGS_PROMPT).toContain("flags.holder_present");
    expect(GEMINI_FINDINGS_PROMPT).toContain("flags.multiple_cards_or_slab");
  });

  it("classifies Gemini 429/503 as busy and throws GradingBusyError", async () => {
    expect(geminiHttpKind(429)).toBe("busy");
    expect(geminiHttpKind(503)).toBe("busy");
    expect(geminiHttpKind(200)).toBe("ok");
    expect(geminiHttpKind(500)).toBe("error");
    await expect(
      requestGeminiFindings({
        crops: [{ id: "front_tl", png: Buffer.from("x"), width: 1, height: 1 }],
        cardName: "Test",
        key: "test-key",
        maxRetries: 0,
        fallbackModel: null,
        transport: async () => ({ ok: false, json: { error: "quota" }, status: 429 }),
      }),
    ).rejects.toBeInstanceOf(GradingBusyError);
  });

  it("threads Gemini HTTP status and error.status onto GradingBusyError", async () => {
    const fakeKey = "AIzaSyFakeKeyNeverLogThis1234567890abcd";
    await expect(
      requestGeminiFindings({
        crops: [{ id: "front_tl", png: Buffer.from("x"), width: 1, height: 1 }],
        cardName: "Test",
        key: fakeKey,
        maxRetries: 0,
        fallbackModel: null,
        transport: async () => ({
          ok: false,
          status: 503,
          json: {
            error: {
              code: 503,
              message: `The service is currently unavailable. ?key=${fakeKey}`,
              status: "UNAVAILABLE",
            },
          },
        }),
      }),
    ).rejects.toMatchObject({
      name: "GradingBusyError",
      status: 503,
      upstreamStatus: 503,
      upstreamError: "UNAVAILABLE",
    });
    try {
      await requestGeminiFindings({
        crops: [{ id: "front_tl", png: Buffer.from("x"), width: 1, height: 1 }],
        cardName: "Test",
        key: fakeKey,
        maxRetries: 0,
        fallbackModel: null,
        transport: async () => ({
          ok: false,
          status: 503,
          json: {
            error: {
              code: 503,
              message: `The service is currently unavailable. ?key=${fakeKey}`,
              status: "UNAVAILABLE",
            },
          },
        }),
      });
      throw new Error("expected GradingBusyError");
    } catch (err) {
      expect(err).toBeInstanceOf(GradingBusyError);
      const busy = err as GradingBusyError;
      expect(busy.upstreamMessage).toMatch(/unavailable/i);
      expect(busy.upstreamMessage).not.toContain(fakeKey);
      expect(busy.upstreamMessage).not.toMatch(/\?key=/);
    }
  });

  it("threads Gemini HTTP status and error.status through non-busy failures", async () => {
    const fakeKey = "AIzaSyFakeKeyNeverLogThis1234567890abcd";
    const result = await requestGeminiFindings({
      crops: [{ id: "front_tl", png: Buffer.from("x"), width: 1, height: 1 }],
      cardName: "Test",
      key: fakeKey,
      transport: async () => ({
        ok: false,
        status: 500,
        json: {
          error: {
            code: 500,
            message: `Internal error at https://generativelanguage.googleapis.com/v1beta/models/x:generateContent?key=${fakeKey}`,
            status: "INTERNAL",
          },
        },
      }),
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.upstreamStatus).toBe(500);
    expect(result.upstreamError).toBe("INTERNAL");
    expect(result.upstreamMessage).not.toContain(fakeKey);
    expect(result.upstreamMessage).not.toMatch(/\?key=/);
  });

  it("aborts a hanging mocked Gemini fetch after GEMINI_ATTEMPT_TIMEOUT_MS", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn((_url: string, init?: RequestInit) => {
      expect(String(_url)).toContain("generativelanguage.googleapis.com");
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const err = new Error("The operation was aborted.");
          err.name = "AbortError";
          reject(err);
        });
      });
    });
    vi.stubGlobal("fetch", fetch);
    try {
      const pending = defaultGeminiTransport({ contents: [] }, "test-model", "fake-key");
      await vi.advanceTimersByTimeAsync(GEMINI_ATTEMPT_TIMEOUT_MS);
      await expect(pending).resolves.toMatchObject({ ok: false, timedOut: true });
      expect(fetch).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("maps a mocked transport AbortError to grading_busy, not a 504 timeout", async () => {
    const abort = new Error("The operation was aborted.");
    abort.name = "AbortError";
    await expect(
      requestGeminiFindings({
        crops: [{ id: "front_tl", png: Buffer.from("x"), width: 1, height: 1 }],
        cardName: "Test",
        key: "test-key",
        maxRetries: 0,
        fallbackModel: null,
        transport: async () => {
          throw abort;
        },
      }),
    ).rejects.toMatchObject({
      name: "GradingBusyError",
      code: "grading_busy",
      status: 503,
      timedOut: true,
      message: FRIENDLY_GRADING_BUSY,
    });
  });
});

const CROP = { id: "front_tl", png: Buffer.from("x"), width: 1, height: 1 };

function okGeminiJson(
  ids: readonly string[] = [CROP.id],
  usage: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number } = {
    promptTokenCount: 11,
    candidatesTokenCount: 7,
  },
) {
  return {
    candidates: [
      {
        content: {
          parts: [
            {
              text: JSON.stringify({
                defects: ids.map((id) => defect(id)),
                flags: CLEAN_FLAGS,
                cut: { diamond_cut: "none", confidence: 0.93 },
                design_borderless: DESIGN_BORDERLESS,
                is_trading_card: TRADING_CARD,
              }),
            },
          ],
        },
      },
    ],
    usageMetadata: usage,
  };
}

function busyJson(status: number, rpc: string, message = "This model is currently experiencing high demand.") {
  return { error: { code: status, message, status: rpc } };
}

describe("Gemini overload retry and fallback", () => {
  it("retries a 503 then succeeds on the same model", async () => {
    vi.useFakeTimers();
    const models: string[] = [];
    const statuses: number[] = [];
    const transport: GeminiTransport = async (_body, model) => {
      models.push(model);
      if (models.length === 1) {
        statuses.push(503);
        return { ok: false, status: 503, json: busyJson(503, "UNAVAILABLE") };
      }
      statuses.push(200);
      return { ok: true, status: 200, json: okGeminiJson() };
    };
    try {
      const pending = requestGeminiFindings({
        crops: [CROP],
        cardName: "Test",
        key: "test-key",
        model: DEFAULT_GEMINI_MODEL,
        fallbackModel: null,
        transport,
      });
      const assertion = pending.then((result) => result);
      await vi.runAllTimersAsync();
      const result = await assertion;
      expect(result.ok).toBe(true);
      expect(result.model).toBe(DEFAULT_GEMINI_MODEL);
      expect(models).toEqual([DEFAULT_GEMINI_MODEL, DEFAULT_GEMINI_MODEL]);
      expect(statuses).toEqual([503, 200]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("attempts gemini-3.6-flash first and gemini-3.8-flash as fallback", async () => {
    expect(DEFAULT_GEMINI_MODEL).toBe("gemini-3.6-flash");
    expect(DEFAULT_GEMINI_FALLBACK_MODEL).toBe("gemini-3.8-flash");
    expect(resolveGeminiModel({} as NodeJS.ProcessEnv)).toBe("gemini-3.6-flash");
    expect(resolveGeminiFallbackModel({} as NodeJS.ProcessEnv)).toBe("gemini-3.8-flash");

    vi.useFakeTimers();
    vi.setSystemTime(0);
    const models: string[] = [];
    const transport: GeminiTransport = async (_body, model) => {
      models.push(model);
      if (model === "gemini-3.6-flash") {
        return { ok: false, status: 503, json: busyJson(503, "UNAVAILABLE") };
      }
      return { ok: true, status: 200, json: okGeminiJson() };
    };
    try {
      const pending = requestGeminiFindings({
        crops: [CROP],
        cardName: "Test",
        key: "test-key",
        model: DEFAULT_GEMINI_MODEL,
        fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
        transport,
      });
      const assertion = pending.then((result) => result);
      await vi.runAllTimersAsync();
      const result = await assertion;
      expect(result.ok).toBe(true);
      expect(models[0]).toBe("gemini-3.6-flash");
      expect(models.at(-1)).toBe("gemini-3.8-flash");
      expect(models).toEqual(["gemini-3.6-flash", "gemini-3.8-flash"]);
      expect(result.model).toBe("gemini-3.8-flash");
    } finally {
      vi.useRealTimers();
    }
  });

  it("skips primary retry on 503 and succeeds once on the fallback model", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const models: string[] = [];
    const transport: GeminiTransport = async (_body, model) => {
      models.push(model);
      if (model === DEFAULT_GEMINI_MODEL) {
        return { ok: false, status: 503, json: busyJson(503, "UNAVAILABLE") };
      }
      return { ok: true, status: 200, json: okGeminiJson() };
    };
    try {
      let resolved = false;
      const pending = requestGeminiFindings({
        crops: [CROP],
        cardName: "Test",
        key: "test-key",
        model: DEFAULT_GEMINI_MODEL,
        fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
        transport,
      }).then((result) => {
        resolved = true;
        return result;
      });
      await vi.advanceTimersByTimeAsync(250);
      expect(resolved).toBe(true);
      const result = await pending;
      expect(result.ok).toBe(true);
      expect(result.model).toBe(DEFAULT_GEMINI_FALLBACK_MODEL);
      expect(models).toEqual([DEFAULT_GEMINI_MODEL, DEFAULT_GEMINI_FALLBACK_MODEL]);
      expect(Date.now()).toBeLessThan(1_000);
    } finally {
      vi.useRealTimers();
    }
  });

  it("on primary 503 goes to fallback immediately with leftover budget of at least 18s", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const models: string[] = [];
    const timeouts: number[] = [];
    const transport: GeminiTransport = async (_body, model, _key, opts) => {
      models.push(model);
      timeouts.push(opts?.timeoutMs ?? 0);
      if (model === DEFAULT_GEMINI_MODEL) {
        return { ok: false, status: 503, json: busyJson(503, "UNAVAILABLE") };
      }
      return { ok: true, status: 200, json: okGeminiJson() };
    };
    try {
      let resolved = false;
      const pending = requestGeminiFindings({
        crops: [CROP],
        cardName: "Test",
        key: "test-key",
        model: DEFAULT_GEMINI_MODEL,
        fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
        attemptTimeoutMs: GEMINI_ATTEMPT_TIMEOUT_MS,
        budgetMs: GEMINI_BUDGET_MS,
        transport,
      }).then((result) => {
        resolved = true;
        return result;
      });
      await vi.advanceTimersByTimeAsync(50);
      expect(resolved).toBe(true);
      const result = await pending;
      expect(result.ok).toBe(true);
      expect(result.model).toBe(DEFAULT_GEMINI_FALLBACK_MODEL);
      expect(models).toEqual([DEFAULT_GEMINI_MODEL, DEFAULT_GEMINI_FALLBACK_MODEL]);
      expect(Date.now()).toBeLessThan(1_000);
      expect(timeouts[1]).toBeGreaterThanOrEqual(GEMINI_ATTEMPT_TIMEOUT_MS);
      expect(timeouts[1]).toBeLessThanOrEqual(GEMINI_BUDGET_MS);
    } finally {
      vi.useRealTimers();
    }
  });

  it("on primary 503 then fallback timeout returns grading_busy inside the 45s budget", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const models: string[] = [];
    const timeouts: number[] = [];
    const PRIMARY_BUSY_MS = 16_700;
    const transport: GeminiTransport = async (_body, model, _key, opts) => {
      models.push(model);
      timeouts.push(opts?.timeoutMs ?? 0);
      if (model === DEFAULT_GEMINI_MODEL) {
        await new Promise((resolve) => setTimeout(resolve, PRIMARY_BUSY_MS));
        return {
          ok: false,
          status: 503,
          json: busyJson(503, "UNAVAILABLE"),
          elapsedMs: PRIMARY_BUSY_MS,
        };
      }
      await new Promise(() => {});
      return { ok: false, json: null };
    };
    try {
      const pending = requestGeminiFindings({
        crops: [CROP],
        cardName: "Test",
        key: "test-key",
        model: DEFAULT_GEMINI_MODEL,
        fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
        attemptTimeoutMs: GEMINI_ATTEMPT_TIMEOUT_MS,
        budgetMs: GEMINI_BUDGET_MS,
        transport,
      });
      const assertion = expect(pending).rejects.toMatchObject({
        name: "GradingBusyError",
        code: "grading_busy",
        status: 503,
        timedOut: true,
        message: FRIENDLY_GRADING_BUSY,
        model: DEFAULT_GEMINI_FALLBACK_MODEL,
      });
      await vi.advanceTimersByTimeAsync(PRIMARY_BUSY_MS);
      expect(models).toEqual([DEFAULT_GEMINI_MODEL, DEFAULT_GEMINI_FALLBACK_MODEL]);
      expect(timeouts[1]).toBeGreaterThanOrEqual(GEMINI_ATTEMPT_TIMEOUT_MS);
      expect(timeouts[1]).toBe(GEMINI_BUDGET_MS - PRIMARY_BUSY_MS);
      await vi.advanceTimersByTimeAsync(timeouts[1] ?? GEMINI_ATTEMPT_TIMEOUT_MS);
      await assertion;
      expect(Date.now()).toBeLessThanOrEqual(GEMINI_BUDGET_MS);
    } finally {
      vi.useRealTimers();
    }
  });

  it("maps fallback 503 to grading_busy with status 503", async () => {
    vi.useFakeTimers();
    const transport: GeminiTransport = async () => ({
      ok: false,
      status: 503,
      json: busyJson(503, "UNAVAILABLE"),
    });
    try {
      const pending = requestGeminiFindings({
        crops: [CROP],
        cardName: "Test",
        key: "test-key",
        model: DEFAULT_GEMINI_MODEL,
        fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
        transport,
      });
      const assertion = expect(pending).rejects.toMatchObject({
        name: "GradingBusyError",
        code: "grading_busy",
        status: 503,
        upstreamStatus: 503,
        upstreamError: "UNAVAILABLE",
        model: DEFAULT_GEMINI_FALLBACK_MODEL,
      });
      await vi.runAllTimersAsync();
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps 429 on the mapped busy error when primary and fallback are RESOURCE_EXHAUSTED", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const models: string[] = [];
    const transport: GeminiTransport = async (_body, model) => {
      models.push(model);
      return { ok: false, status: 429, json: busyJson(429, "RESOURCE_EXHAUSTED") };
    };
    try {
      const pending = requestGeminiFindings({
        crops: [CROP],
        cardName: "Test",
        key: "test-key",
        model: DEFAULT_GEMINI_MODEL,
        fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
        transport,
      });
      const assertion = expect(pending).rejects.toMatchObject({
        name: "GradingBusyError",
        status: 429,
        upstreamStatus: 429,
        upstreamError: "RESOURCE_EXHAUSTED",
      });
      await vi.advanceTimersByTimeAsync(250);
      await assertion;
      expect(models).toEqual([DEFAULT_GEMINI_MODEL, DEFAULT_GEMINI_FALLBACK_MODEL]);
      expect(Date.now()).toBeLessThan(1_000);
    } finally {
      vi.useRealTimers();
    }
  });

  it("skips primary retries on a 429 with Google retryDelay 30s and reaches fallback promptly", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const models: string[] = [];
    const transport: GeminiTransport = async (_body, model) => {
      models.push(model);
      if (model === DEFAULT_GEMINI_MODEL) {
        return {
          ok: false,
          status: 429,
          json: {
            error: {
              code: 429,
              message: "Resource exhausted",
              status: "RESOURCE_EXHAUSTED",
              details: [{ retryDelay: "30s" }],
            },
          },
        };
      }
      return { ok: true, status: 200, json: okGeminiJson() };
    };
    try {
      let resolved = false;
      const pending = requestGeminiFindings({
        crops: [CROP],
        cardName: "Test",
        key: "test-key",
        model: DEFAULT_GEMINI_MODEL,
        fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
        transport,
      }).then((result) => {
        resolved = true;
        return result;
      });
      await vi.advanceTimersByTimeAsync(250);
      expect(resolved).toBe(true);
      const result = await pending;
      expect(result.ok).toBe(true);
      expect(result.model).toBe(DEFAULT_GEMINI_FALLBACK_MODEL);
      expect(models).toEqual([DEFAULT_GEMINI_MODEL, DEFAULT_GEMINI_FALLBACK_MODEL]);
      expect(Date.now()).toBeLessThan(1_000);
    } finally {
      vi.useRealTimers();
    }
  });

  it("skips primary retries on a 429 Retry-After 45s header and reaches fallback promptly", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const models: string[] = [];
    const transport: GeminiTransport = async (_body, model) => {
      models.push(model);
      if (model === DEFAULT_GEMINI_MODEL) {
        return {
          ok: false,
          status: 429,
          retryAfterMs: 45_000,
          json: busyJson(429, "RESOURCE_EXHAUSTED"),
        };
      }
      return { ok: true, status: 200, json: okGeminiJson() };
    };
    try {
      let resolved = false;
      const pending = requestGeminiFindings({
        crops: [CROP],
        cardName: "Test",
        key: "test-key",
        model: DEFAULT_GEMINI_MODEL,
        fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
        transport,
      }).then((result) => {
        resolved = true;
        return result;
      });
      await vi.advanceTimersByTimeAsync(250);
      expect(resolved).toBe(true);
      const result = await pending;
      expect(result.ok).toBe(true);
      expect(result.model).toBe(DEFAULT_GEMINI_FALLBACK_MODEL);
      expect(models).toEqual([DEFAULT_GEMINI_MODEL, DEFAULT_GEMINI_FALLBACK_MODEL]);
      expect(Date.now()).toBeLessThan(1_000);
    } finally {
      vi.useRealTimers();
    }
  });

  it("returns an honest grading_unavailable error when fallback is 400, 404, or 500", async () => {
    for (const status of [400, 404, 500]) {
      const models: string[] = [];
      await expect(
        requestGeminiFindings({
          crops: [CROP],
          cardName: "Test",
          key: "test-key",
          model: DEFAULT_GEMINI_MODEL,
          fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
          clock: { now: () => Date.now(), sleep: async () => {} },
          transport: async (_body, model) => {
            models.push(model);
            if (model === DEFAULT_GEMINI_MODEL) {
              return { ok: false, status: 429, json: busyJson(429, "RESOURCE_EXHAUSTED") };
            }
            return {
              ok: false,
              status,
              json: { error: { code: status, message: "upstream", status: "INVALID_ARGUMENT" } },
            };
          },
        }),
      ).rejects.toMatchObject({
        name: "GradingUnavailableError",
        code: "grading_unavailable",
        status,
        message: FRIENDLY_GRADING_UNAVAILABLE,
      });
      expect(models).toEqual([DEFAULT_GEMINI_MODEL, DEFAULT_GEMINI_FALLBACK_MODEL]);
    }
  });

  it("does not start an attempt once the remaining Gemini budget would be exceeded", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const transport = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 44_500));
      return { ok: false, status: 503, json: busyJson(503, "UNAVAILABLE") };
    });
    try {
      const pending = requestGeminiFindings({
        crops: [CROP],
        cardName: "Test",
        key: "test-key",
        model: DEFAULT_GEMINI_MODEL,
        fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
        budgetMs: GEMINI_TIMEOUT_MS,
        minAttemptMs: GEMINI_MIN_ATTEMPT_MS,
        attemptTimeoutMs: 18_000,
        transport,
      });
      const assertion = expect(pending).rejects.toMatchObject({
        name: "GradingBusyError",
        code: "grading_busy",
        timedOut: true,
      });
      // 18s primary hang → skip retries → 18s fallback hang = 36s, still inside 45s.
      await vi.advanceTimersByTimeAsync(18_000);
      await vi.advanceTimersByTimeAsync(18_000);
      await assertion;
      expect(transport).toHaveBeenCalledTimes(2);
      expect(Date.now()).toBeLessThan(GEMINI_BUDGET_MS);
    } finally {
      vi.useRealTimers();
    }
  });

  it("times out the primary at 18s and succeeds on the fallback without retrying the primary", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const models: string[] = [];
    const transport: GeminiTransport = async (_body, model) => {
      models.push(model);
      if (model === DEFAULT_GEMINI_MODEL) {
        await new Promise(() => {});
        return { ok: false, json: null };
      }
      return { ok: true, status: 200, json: okGeminiJson() };
    };
    try {
      const pending = requestGeminiFindings({
        crops: [CROP],
        cardName: "Test",
        key: "test-key",
        model: DEFAULT_GEMINI_MODEL,
        fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
        attemptTimeoutMs: GEMINI_ATTEMPT_TIMEOUT_MS,
        budgetMs: GEMINI_BUDGET_MS,
        transport,
      });
      await vi.advanceTimersByTimeAsync(GEMINI_ATTEMPT_TIMEOUT_MS);
      const result = await pending;
      expect(result.ok).toBe(true);
      expect(result.model).toBe(DEFAULT_GEMINI_FALLBACK_MODEL);
      expect(models.filter((m) => m === DEFAULT_GEMINI_MODEL)).toEqual([DEFAULT_GEMINI_MODEL]);
      expect(models.filter((m) => m === DEFAULT_GEMINI_FALLBACK_MODEL)).toEqual([
        DEFAULT_GEMINI_FALLBACK_MODEL,
      ]);
      expect(Date.now()).toBe(GEMINI_ATTEMPT_TIMEOUT_MS);
      expect(Date.now()).toBeLessThan(GEMINI_BUDGET_MS);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reproduces prod 503 then hung fallback: one primary try, leftover budget, every attempt logged", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const models: string[] = [];
    const timeouts: number[] = [];
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const request = new Request("http://localhost/api/scans", {
      headers: { "x-app-version": "11" },
    });
    const SCAN_ID = "11111111-2222-4333-8444-555555555555";
    const PRIMARY_BUSY_MS = 16_700;
    const transport: GeminiTransport = async (_body, model, _key, opts) => {
      models.push(model);
      timeouts.push(opts?.timeoutMs ?? 0);
      if (model === DEFAULT_GEMINI_MODEL) {
        await new Promise((resolve) => setTimeout(resolve, PRIMARY_BUSY_MS));
        return {
          ok: false,
          status: 503,
          json: busyJson(503, "UNAVAILABLE"),
          elapsedMs: PRIMARY_BUSY_MS,
        };
      }
      await new Promise(() => {});
      return { ok: false, json: null };
    };
    try {
      await withScanLogContext(async () => {
        recordScanId(SCAN_ID);
        const pending = requestGeminiFindings({
          crops: [CROP],
          cardName: "Test",
          key: "test-key",
          model: DEFAULT_GEMINI_MODEL,
          fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
          maxRetries: 2,
          attemptTimeoutMs: GEMINI_ATTEMPT_TIMEOUT_MS,
          budgetMs: GEMINI_BUDGET_MS,
          transport,
        });
        const assertion = expect(pending).rejects.toMatchObject({
          name: "GradingBusyError",
          code: "grading_busy",
          status: 503,
          timedOut: true,
          message: FRIENDLY_GRADING_BUSY,
          model: DEFAULT_GEMINI_FALLBACK_MODEL,
        });
        await vi.advanceTimersByTimeAsync(PRIMARY_BUSY_MS);
        expect(models).toEqual([DEFAULT_GEMINI_MODEL, DEFAULT_GEMINI_FALLBACK_MODEL]);
        await vi.advanceTimersByTimeAsync(timeouts[1] ?? GEMINI_ATTEMPT_TIMEOUT_MS);
        await assertion;
        expect(GEMINI_PRIMARY_RETRIES).toBe(1);
        expect(timeouts[1]).toBeGreaterThanOrEqual(GEMINI_ATTEMPT_TIMEOUT_MS);
        expect(Date.now()).toBeLessThanOrEqual(GEMINI_BUDGET_MS);
        logScanRequest(request, 503, 0);
      });
    } finally {
      vi.useRealTimers();
    }
    const line = String(info.mock.calls[0]?.[0]);
    const logged = JSON.parse(line) as {
      scan_id?: string;
      primary_upstream_status?: { status?: number | string; error?: string };
      gemini_attempt_log?: Array<{
        model: string;
        status?: number | string;
        error?: string;
        outcome?: string;
        latency_ms?: number;
      }>;
    };
    expect(logged.scan_id).toBe(SCAN_ID);
    expect(logged.primary_upstream_status).toEqual({ status: 503, error: "UNAVAILABLE" });
    expect(logged.gemini_attempt_log).toHaveLength(2);
    expect(logged.gemini_attempt_log?.[0]).toMatchObject({
      model: DEFAULT_GEMINI_MODEL,
      status: 503,
      error: "UNAVAILABLE",
      outcome: "busy",
    });
    expect(logged.gemini_attempt_log?.[1]).toMatchObject({
      model: DEFAULT_GEMINI_FALLBACK_MODEL,
      status: "timeout",
      error: "TIMEOUT",
      outcome: "timeout",
    });
    expect(logged.gemini_attempt_log?.[1]?.latency_ms).toBeGreaterThanOrEqual(GEMINI_ATTEMPT_TIMEOUT_MS);
    expect(line).not.toMatch(/test-key|inlineData|image\/png|You are TenCheck|GEMINI_API_KEY|AIza/i);
    info.mockRestore();
  });

  it("returns grading_busy when primary and fallback both time out, inside the 45s budget", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const models: string[] = [];
    const transport: GeminiTransport = async (_body, model) => {
      models.push(model);
      await new Promise(() => {});
      return { ok: false, json: null };
    };
    try {
      const pending = requestGeminiFindings({
        crops: [CROP],
        cardName: "Test",
        key: "test-key",
        model: DEFAULT_GEMINI_MODEL,
        fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
        attemptTimeoutMs: GEMINI_ATTEMPT_TIMEOUT_MS,
        budgetMs: GEMINI_BUDGET_MS,
        transport,
      });
      const assertion = expect(pending).rejects.toMatchObject({
        name: "GradingBusyError",
        code: "grading_busy",
        status: 503,
        timedOut: true,
        message: FRIENDLY_GRADING_BUSY,
        model: DEFAULT_GEMINI_FALLBACK_MODEL,
      });
      await vi.advanceTimersByTimeAsync(GEMINI_ATTEMPT_TIMEOUT_MS);
      await vi.advanceTimersByTimeAsync(GEMINI_ATTEMPT_TIMEOUT_MS);
      await assertion;
      expect(models).toEqual([DEFAULT_GEMINI_MODEL, DEFAULT_GEMINI_FALLBACK_MODEL]);
      expect(Date.now()).toBe(GEMINI_ATTEMPT_TIMEOUT_MS * 2);
      expect(Date.now()).toBeLessThan(GEMINI_BUDGET_MS);
    } finally {
      vi.useRealTimers();
    }
  });

  it("logs outcome timeout with model and elapsed ms in gemini_attempt_log", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const request = new Request("http://localhost/api/scans", {
      headers: { "x-app-version": "11" },
    });
    try {
      await withScanLogContext(async () => {
        const pending = requestGeminiFindings({
          crops: [CROP],
          cardName: "Test",
          key: "test-key",
          model: DEFAULT_GEMINI_MODEL,
          fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
          attemptTimeoutMs: GEMINI_ATTEMPT_TIMEOUT_MS,
          budgetMs: GEMINI_BUDGET_MS,
          transport: async (_body, model) => {
            if (model === DEFAULT_GEMINI_MODEL) {
              await new Promise(() => {});
              return { ok: false, json: null };
            }
            return { ok: true, status: 200, json: okGeminiJson() };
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
      gemini_model?: string;
      gemini_attempt_log?: Array<{
        model: string;
        status?: number | string;
        outcome?: string;
        latency_ms?: number;
      }>;
    };
    expect(logged.gemini_model).toBe(DEFAULT_GEMINI_FALLBACK_MODEL);
    expect(logged.gemini_attempt_log?.[0]).toMatchObject({
      model: DEFAULT_GEMINI_MODEL,
      status: "timeout",
      outcome: "timeout",
      latency_ms: GEMINI_ATTEMPT_TIMEOUT_MS,
    });
    expect(logged.gemini_attempt_log?.at(-1)).toMatchObject({
      model: DEFAULT_GEMINI_FALLBACK_MODEL,
      status: 200,
      outcome: "ok",
    });
    info.mockRestore();
  });

  it("parses QuotaFailure metric and RetryInfo delay from a 429 body", () => {
    const json = {
      error: {
        code: 429,
        message:
          "Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 15",
        status: "RESOURCE_EXHAUSTED",
        details: [
          {
            "@type": "type.googleapis.com/google.rpc.QuotaFailure",
            violations: [
              {
                quotaMetric: "generativelanguage.googleapis.com/generate_content_free_tier_requests",
                quotaId: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier",
              },
            ],
          },
          {
            "@type": "type.googleapis.com/google.rpc.RetryInfo",
            retryDelay: "32s",
          },
        ],
      },
    };
    const parsed = parseGeminiQuotaInfo(json);
    expect(parsed.quotaMetric).toBe(
      "generativelanguage.googleapis.com/generate_content_free_tier_requests",
    );
    expect(parsed.quotaId).toBe("GenerateRequestsPerMinutePerProjectPerModel-FreeTier");
    expect(parsed.retryDelayMs).toBe(32_000);
    expect(isGeminiQuotaBusy(429, "RESOURCE_EXHAUSTED")).toBe(true);
    expect(
      shouldSkipPrimaryRetries(
        new GradingBusyError(429, FRIENDLY_GRADING_BUSY, {
          upstreamStatus: 429,
          upstreamError: "RESOURCE_EXHAUSTED",
          quotaMetric: parsed.quotaMetric,
        }),
      ),
    ).toBe(true);
    expect(
      shouldSkipPrimaryRetries(
        new GradingBusyError(503, FRIENDLY_GRADING_BUSY, {
          upstreamStatus: 503,
          upstreamError: "UNAVAILABLE",
        }),
      ),
    ).toBe(true);
    expect(isGeminiUnavailableBusy(503, "UNAVAILABLE")).toBe(true);
    expect(isGeminiUnavailableBusy(429, "RESOURCE_EXHAUSTED")).toBe(false);
    expect(resolveGeminiAttemptTimeoutMs({} as NodeJS.ProcessEnv)).toBe(GEMINI_ATTEMPT_TIMEOUT_MS);
    expect(
      geminiFallbackTimeoutMs({
        remainingMs: GEMINI_BUDGET_MS - 16_700,
        attemptTimeoutMs: GEMINI_ATTEMPT_TIMEOUT_MS,
        useRemainingBudget: true,
      }),
    ).toBe(GEMINI_BUDGET_MS - 16_700);
    expect(
      geminiFallbackTimeoutMs({
        remainingMs: GEMINI_BUDGET_MS - 16_700,
        attemptTimeoutMs: GEMINI_ATTEMPT_TIMEOUT_MS,
        useRemainingBudget: true,
      }),
    ).toBeGreaterThanOrEqual(GEMINI_ATTEMPT_TIMEOUT_MS);
    expect(
      geminiFallbackTimeoutMs({
        remainingMs: GEMINI_BUDGET_MS - GEMINI_ATTEMPT_TIMEOUT_MS,
        attemptTimeoutMs: GEMINI_ATTEMPT_TIMEOUT_MS,
      }),
    ).toBe(GEMINI_ATTEMPT_TIMEOUT_MS);
  });

  it("logs outcome quota with metric and retryDelay, then skips to fallback", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const request = new Request("http://localhost/api/scans", {
      headers: { "x-app-version": "11" },
    });
    const models: string[] = [];
    try {
      await withScanLogContext(async () => {
        const pending = requestGeminiFindings({
          crops: [CROP],
          cardName: "Test",
          key: "test-key",
          model: DEFAULT_GEMINI_MODEL,
          fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
          transport: async (_body, model) => {
            models.push(model);
            if (model === DEFAULT_GEMINI_MODEL) {
              return {
                ok: false,
                status: 429,
                json: {
                  error: {
                    code: 429,
                    message: "Resource exhausted",
                    status: "RESOURCE_EXHAUSTED",
                    details: [
                      {
                        "@type": "type.googleapis.com/google.rpc.QuotaFailure",
                        violations: [
                          {
                            quotaMetric:
                              "generativelanguage.googleapis.com/generate_content_free_tier_input_token_count",
                            quotaId: "GenerateContentInputTokensPerModelPerMinute-FreeTier",
                          },
                        ],
                      },
                      { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "45s" },
                    ],
                  },
                },
              };
            }
            return { ok: true, status: 200, json: okGeminiJson() };
          },
        });
        await vi.advanceTimersByTimeAsync(250);
        const result = await pending;
        expect(result.ok).toBe(true);
        expect(result.model).toBe(DEFAULT_GEMINI_FALLBACK_MODEL);
        expect(Date.now()).toBeLessThan(1_000);
        logScanRequest(request, 200, 0);
      });
    } finally {
      vi.useRealTimers();
    }
    expect(models).toEqual([DEFAULT_GEMINI_MODEL, DEFAULT_GEMINI_FALLBACK_MODEL]);
    const logged = JSON.parse(String(info.mock.calls[0]?.[0])) as {
      gemini_attempt_log?: Array<{
        model: string;
        outcome?: string;
        quotaMetric?: string;
        retryDelayMs?: number;
        status?: number;
      }>;
    };
    expect(logged.gemini_attempt_log?.[0]).toMatchObject({
      model: DEFAULT_GEMINI_MODEL,
      status: 429,
      outcome: "quota",
      quotaMetric: "generativelanguage.googleapis.com/generate_content_free_tier_input_token_count",
      retryDelayMs: 45_000,
    });
    info.mockRestore();
  });

  it("does not retry 400, 401, 403, or parse/validation errors", async () => {
    const calls: number[] = [];
    for (const status of [400, 401, 403]) {
      calls.length = 0;
      const result = await requestGeminiFindings({
        crops: [CROP],
        cardName: "Test",
        key: "test-key",
        model: DEFAULT_GEMINI_MODEL,
        fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
        transport: async () => {
          calls.push(status);
          return {
            ok: false,
            status,
            json: { error: { code: status, message: "no", status: "INVALID_ARGUMENT" } },
          };
        },
      });
      expect(result.ok).toBe(false);
      expect(calls).toHaveLength(1);
    }

    const parseCalls: string[] = [];
    const parsed = await requestGeminiFindings({
      crops: [CROP],
      cardName: "Test",
      key: "test-key",
      model: DEFAULT_GEMINI_MODEL,
      fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
      transport: async (_body, model) => {
        parseCalls.push(model);
        return {
          ok: true,
          status: 200,
          json: { candidates: [{ content: { parts: [{ text: "not-json" }] } }] },
        };
      },
    });
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.reason).toMatch(/not valid JSON/i);
    expect(parseCalls).toEqual([DEFAULT_GEMINI_MODEL]);
  });

  it("records the model that actually returned findings", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const transport: GeminiTransport = async (_body, model) => {
      if (model === DEFAULT_GEMINI_MODEL) {
        return { ok: false, status: 503, json: busyJson(503, "UNAVAILABLE") };
      }
      return { ok: true, status: 200, json: okGeminiJson() };
    };
    try {
      const pending = requestGeminiFindings({
        crops: [CROP],
        cardName: "Test",
        key: "test-key",
        model: DEFAULT_GEMINI_MODEL,
        fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
        transport,
      });
      await vi.advanceTimersByTimeAsync(250);
      const result = await pending;
      expect(result.ok).toBe(true);
      expect(result.model).toBe(DEFAULT_GEMINI_FALLBACK_MODEL);
      expect(Date.now()).toBeLessThan(1_000);
    } finally {
      vi.useRealTimers();
    }
  });

  it("skips fallback when GEMINI_FALLBACK_MODEL is empty", async () => {
    vi.useFakeTimers();
    const prev = process.env.GEMINI_FALLBACK_MODEL;
    process.env.GEMINI_FALLBACK_MODEL = "";
    const models: string[] = [];
    const transport: GeminiTransport = async (_body, model) => {
      models.push(model);
      return { ok: false, status: 503, json: busyJson(503, "UNAVAILABLE") };
    };
    try {
      expect(resolveGeminiFallbackModel()).toBeNull();
      const pending = requestGeminiFindings({
        crops: [CROP],
        cardName: "Test",
        key: "test-key",
        model: DEFAULT_GEMINI_MODEL,
        transport,
      });
      const assertion = expect(pending).rejects.toBeInstanceOf(GradingBusyError);
      await vi.runAllTimersAsync();
      await assertion;
      expect(models.every((m) => m === DEFAULT_GEMINI_MODEL)).toBe(true);
      expect(models).toHaveLength(1 + GEMINI_PRIMARY_RETRIES);
    } finally {
      if (prev === undefined) delete process.env.GEMINI_FALLBACK_MODEL;
      else process.env.GEMINI_FALLBACK_MODEL = prev;
      vi.useRealTimers();
    }
  });

  it("honors Retry-After capped by the remaining budget", () => {
    expect(parseRetryAfterMs("2")).toBe(2_000);
    expect(
      geminiRetryWaitMs({
        retryIndex: 0,
        remainingMs: 45_000,
        minAttemptMs: 1_000,
        reserveMs: 1_000,
        retryAfterMs: 44_000,
      }),
    ).toBe(43_000);
    expect(
      geminiRetryWaitMs({
        retryIndex: 0,
        remainingMs: 10_000,
        minAttemptMs: 1_000,
        retryAfterMs: 2_000,
      }),
    ).toBe(2_000);
    expect(
      geminiRetryWaitMs({
        retryIndex: 0,
        remainingMs: 2_500,
        minAttemptMs: 1_000,
        retryAfterMs: 10_000,
      }),
    ).toBe(1_500);
    expect(
      geminiRetryWaitMs({
        retryIndex: 0,
        remainingMs: 800,
        minAttemptMs: 1_000,
        retryAfterMs: 2_000,
      }),
    ).toBeNull();
  });

  it("retries a mocked fetch 503 then succeeds on the same model", async () => {
    vi.useFakeTimers();
    let n = 0;
    const fetch = vi.fn(async (url: string) => {
      n += 1;
      expect(String(url)).toContain(
        `generativelanguage.googleapis.com/v1beta/models/${DEFAULT_GEMINI_MODEL}:generateContent`,
      );
      if (n === 1) {
        return {
          ok: false,
          status: 503,
          headers: new Headers({ "retry-after": "1" }),
          json: async () => busyJson(503, "UNAVAILABLE"),
        };
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => okGeminiJson(),
      };
    });
    vi.stubGlobal("fetch", fetch);
    try {
      const pending = requestGeminiFindings({
        crops: [CROP],
        cardName: "Test",
        key: "fake-key",
        model: DEFAULT_GEMINI_MODEL,
        fallbackModel: null,
      });
      const assertion = pending.then((result) => result);
      await vi.runAllTimersAsync();
      const result = await assertion;
      expect(result.ok).toBe(true);
      expect(result.model).toBe(DEFAULT_GEMINI_MODEL);
      expect(fetch).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("does not treat 400, 401, 403 as retryable busy", () => {
    expect(isRetryableGeminiBusy(400, "UNAVAILABLE")).toBe(false);
    expect(isRetryableGeminiBusy(401, "RESOURCE_EXHAUSTED")).toBe(false);
    expect(isRetryableGeminiBusy(403, "UNAVAILABLE")).toBe(false);
    expect(isRetryableGeminiBusy(503, "UNAVAILABLE")).toBe(true);
    expect(isRetryableGeminiBusy(429, "RESOURCE_EXHAUSTED")).toBe(true);
    expect(geminiHttpKind(500)).toBe("error");
    expect(isRetryableGeminiBusy(500, "INTERNAL")).toBe(false);
    expect(isGeminiQuotaBusy(429, "RESOURCE_EXHAUSTED")).toBe(true);
    expect(isGeminiQuotaBusy(503, "UNAVAILABLE")).toBe(false);
    expect(isGeminiQuotaBusy(undefined, "RESOURCE_EXHAUSTED")).toBe(true);
    expect(isGeminiUnavailableBusy(503, "UNAVAILABLE")).toBe(true);
    expect(isGeminiUnavailableBusy(undefined, "UNAVAILABLE")).toBe(true);
    expect(isGeminiUnavailableBusy(429, "RESOURCE_EXHAUSTED")).toBe(false);
    expect(isGeminiUnavailableBusy(400, "UNAVAILABLE")).toBe(false);
  });

  it("keeps the 429 fallback abort at 18s and does not wait on Retry-After", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const models: string[] = [];
    const timeouts: number[] = [];
    const transport: GeminiTransport = async (_body, model, _key, opts) => {
      models.push(model);
      timeouts.push(opts?.timeoutMs ?? 0);
      if (model === DEFAULT_GEMINI_MODEL) {
        return {
          ok: false,
          status: 429,
          retryAfterMs: 45_000,
          json: busyJson(429, "RESOURCE_EXHAUSTED"),
        };
      }
      return { ok: true, status: 200, json: okGeminiJson() };
    };
    try {
      let resolved = false;
      const pending = requestGeminiFindings({
        crops: [CROP],
        cardName: "Test",
        key: "test-key",
        model: DEFAULT_GEMINI_MODEL,
        fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
        attemptTimeoutMs: GEMINI_ATTEMPT_TIMEOUT_MS,
        budgetMs: GEMINI_BUDGET_MS,
        transport,
      }).then((result) => {
        resolved = true;
        return result;
      });
      await vi.advanceTimersByTimeAsync(250);
      expect(resolved).toBe(true);
      const result = await pending;
      expect(result.ok).toBe(true);
      expect(models).toEqual([DEFAULT_GEMINI_MODEL, DEFAULT_GEMINI_FALLBACK_MODEL]);
      expect(timeouts[1]).toBe(GEMINI_ATTEMPT_TIMEOUT_MS);
      expect(Date.now()).toBeLessThan(1_000);
    } finally {
      vi.useRealTimers();
    }
  });
});

/** Live gemini-3.6-flash scan usageMetadata (not a real Gemini call). */
const LIVE_THINKING_USAGE = {
  promptTokenCount: 20_622,
  candidatesTokenCount: 771,
  thoughtsTokenCount: 1_396,
} as const;

describe("Gemini cost_usd bills thinking tokens as output", () => {
  it("uses the Standard paid 3.8-flash / 3.6-flash rates ($0.75 / $3.75 per 1M)", () => {
    expect(DEFAULT_GEMINI_MODEL).toBe("gemini-3.6-flash");
    expect(DEFAULT_GEMINI_FALLBACK_MODEL).toBe("gemini-3.8-flash");
    expect(GEMINI_INPUT_USD_PER_TOKEN).toBe(0.75 / 1_000_000);
    expect(GEMINI_OUTPUT_USD_PER_TOKEN).toBe(3.75 / 1_000_000);
  });

  it("bills candidatesTokenCount + thoughtsTokenCount as output (0.023593)", () => {
    // 20,622×$0.75/1M + (771+1,396)×$3.75/1M. Candidates-only was 0.018358 (~22% low).
    expect(estimateGeminiCostUsd(20_622, 771, 1_396)).toBe(0.023593);
    expect(estimateGeminiCostUsd(20_622, geminiBilledOutputTokens(771, 1_396))).toBe(0.023593);
  });

  it("treats a missing thoughtsTokenCount as 0", async () => {
    const usage = geminiUsageTokensFromJson({
      usageMetadata: { promptTokenCount: 20_622, candidatesTokenCount: 771 },
    });
    expect(usage).toEqual({ promptTokens: 20_622, candidatesTokens: 771, thoughtsTokens: 0 });
    expect(geminiBilledOutputTokens(usage.candidatesTokens, usage.thoughtsTokens)).toBe(771);
    expect(estimateGeminiCostUsd(usage.promptTokens, usage.candidatesTokens)).toBe(0.018358);
    expect(estimateGeminiCostUsd(usage.promptTokens, usage.candidatesTokens, usage.thoughtsTokens)).toBe(
      0.018358,
    );

    const result = await requestGeminiFindings({
      crops: [CROP],
      cardName: "Test",
      key: "test-key",
      maxRetries: 0,
      fallbackModel: null,
      transport: async () => ({
        ok: true,
        status: 200,
        json: okGeminiJson([CROP.id], { promptTokenCount: 20_622, candidatesTokenCount: 771 }),
      }),
    });
    expect(result.ok).toBe(true);
    expect(result.promptTokens).toBe(20_622);
    expect(result.completionTokens).toBe(771);
    expect(estimateGeminiCostUsd(result.promptTokens, result.completionTokens)).toBe(0.018358);
  });

  it("stamps input, output, thinking, and cost_usd onto log usage", () => {
    const usage = geminiUsageLogWithCost({
      promptTokenCount: LIVE_THINKING_USAGE.promptTokenCount,
      candidatesTokenCount: LIVE_THINKING_USAGE.candidatesTokenCount,
      thoughtsTokenCount: LIVE_THINKING_USAGE.thoughtsTokenCount,
      totalTokenCount: 20_622 + 771 + 1_396,
    });
    expect(usage).toMatchObject({
      promptTokenCount: 20_622,
      candidatesTokenCount: 771,
      thoughtsTokenCount: 1_396,
      cost_usd: 0.023593,
    });
  });

  it("does not model cachedContentTokenCount", () => {
    const usage = geminiUsageTokensFromJson({
      usageMetadata: {
        promptTokenCount: 20_622,
        candidatesTokenCount: 771,
        thoughtsTokenCount: 1_396,
        cachedContentTokenCount: 4_000,
      },
    });
    expect(usage).toEqual({
      promptTokens: 20_622,
      candidatesTokens: 771,
      thoughtsTokens: 1_396,
    });
    expect(estimateGeminiCostUsd(usage.promptTokens, usage.candidatesTokens, usage.thoughtsTokens)).toBe(
      0.023593,
    );
  });

  it("sums cost across tries when the primary has no usage and the fallback succeeds", async () => {
    const result = await requestGeminiFindings({
      crops: [CROP],
      cardName: "Test",
      key: "test-key",
      model: DEFAULT_GEMINI_MODEL,
      fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
      clock: { now: () => Date.now(), sleep: async () => {} },
      transport: async (_body, model) => {
        if (model === DEFAULT_GEMINI_MODEL) {
          return { ok: false, status: 503, json: busyJson(503, "UNAVAILABLE") };
        }
        return { ok: true, status: 200, json: okGeminiJson([CROP.id], LIVE_THINKING_USAGE) };
      },
    });
    expect(result.ok).toBe(true);
    expect(result.model).toBe(DEFAULT_GEMINI_FALLBACK_MODEL);
    expect(result.promptTokens).toBe(20_622);
    expect(result.completionTokens).toBe(771 + 1_396);
    expect(estimateGeminiCostUsd(result.promptTokens, result.completionTokens)).toBe(0.023593);
  });

  it("sums tokens from every try that reports usage", async () => {
    const result = await requestGeminiFindings({
      crops: [CROP],
      cardName: "Test",
      key: "test-key",
      model: DEFAULT_GEMINI_MODEL,
      fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
      clock: { now: () => Date.now(), sleep: async () => {} },
      transport: async (_body, model) => {
        if (model === DEFAULT_GEMINI_MODEL) {
          return {
            ok: false,
            status: 503,
            json: {
              ...busyJson(503, "UNAVAILABLE"),
              usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 10, thoughtsTokenCount: 5 },
            },
          };
        }
        return { ok: true, status: 200, json: okGeminiJson([CROP.id], LIVE_THINKING_USAGE) };
      },
    });
    expect(result.ok).toBe(true);
    expect(result.promptTokens).toBe(100 + 20_622);
    expect(result.completionTokens).toBe(10 + 5 + 771 + 1_396);
    expect(estimateGeminiCostUsd(100 + 20_622, 10 + 771, 5 + 1_396)).toBe(
      estimateGeminiCostUsd(result.promptTokens, result.completionTokens),
    );
  });
});
