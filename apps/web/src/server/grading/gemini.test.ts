import { describe, expect, it, vi } from "vitest";
import { GEMINI_TIMEOUT_MS, GRADE_RULES, defaultFindings, hasGradeLikeOutput } from "@tencheck/shared";
import {
  applyGeminiToFindings,
  defaultGeminiTransport,
  estimateGeminiCostUsd,
  geminiHttpKind,
  parseGeminiFindingsPayload,
  requestGeminiFindings,
  EXPECTED_CROP_IDS,
  GEMINI_FINDINGS_PROMPT,
  GEMINI_RESPONSE_SCHEMA,
} from "./gemini";
import { GradingBusyError } from "./provider";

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

  it("aborts a hanging mocked Gemini fetch after GEMINI_TIMEOUT_MS", async () => {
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
      const assertion = expect(pending).rejects.toMatchObject({ name: "AbortError" });
      await vi.advanceTimersByTimeAsync(GEMINI_TIMEOUT_MS);
      await assertion;
      expect(fetch).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("lets a mocked transport AbortError propagate so the route can return JSON", async () => {
    const abort = new Error("The operation was aborted.");
    abort.name = "AbortError";
    await expect(
      requestGeminiFindings({
        crops: [{ id: "front_tl", png: Buffer.from("x"), width: 1, height: 1 }],
        cardName: "Test",
        key: "test-key",
        transport: async () => {
          throw abort;
        },
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});
