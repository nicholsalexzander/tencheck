import { describe, expect, it } from "vitest";
import { HYBRID_MODEL_VERSION, STUB_MODEL_VERSION } from "@tencheck/shared";
import { HybridGradingProvider } from "./hybrid";
import { selectGradingProvider } from "./provider";
import { syntheticCardPng } from "./cv/synthetic";
import { EXPECTED_CROP_IDS, type GeminiTransport } from "./gemini";

const CARD_MM = { w: 63.5, h: 88.9 };
const CARD_H = 1760;
const CARD_W = Math.round((CARD_H * CARD_MM.w) / CARD_MM.h);
const MARGIN = 80;
const LARGE = { width: CARD_W + MARGIN * 2, height: CARD_H + MARGIN * 2, margin: MARGIN };

const CLEAN_FLAGS = {
  holder_present: { value: false, confidence: 0.93 },
  multiple_cards_or_slab: { value: false, confidence: 0.93 },
  alteration_suspected: { value: false, confidence: 0.93 },
};

function defectsFor(
  ids: readonly string[],
  tweak?: (id: string) => { type: string; severity: string },
) {
  return ids.map((id) => {
    const extra = tweak?.(id) ?? { type: "none", severity: "none" };
    return {
      region: id,
      type: extra.type,
      severity: extra.severity,
      location: id,
      evidence_crop_id: id,
      confidence: 0.93,
    };
  });
}

function cleanPayload(
  ids: readonly string[] = EXPECTED_CROP_IDS,
  tweak?: (id: string) => { type: string; severity: string },
  flags = CLEAN_FLAGS,
) {
  return {
    defects: defectsFor(ids, tweak),
    flags,
    cut: { diamond_cut: "none" as const, confidence: 0.93 },
  };
}

function transportWith(payload: unknown, prompt = 4200, completion = 900): GeminiTransport {
  return async () => ({
    ok: true,
    json: {
      candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
      usageMetadata: { promptTokenCount: prompt, candidatesTokenCount: completion },
    },
  });
}

describe("HybridGradingProvider", () => {
  it("falls back to the stub when GEMINI_API_KEY is unset", async () => {
    const prev = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const provider = new HybridGradingProvider();
    const out = await provider.grade({
      front: syntheticCardPng(),
      back: syntheticCardPng({ face: "back" }),
      cardCategory: "pokemon",
      cardName: "Stub fallback",
    });
    expect(out.modelVersion).toBe(STUB_MODEL_VERSION);
    expect(out.costUsd).toBe(0);
    if (prev) process.env.GEMINI_API_KEY = prev;
  });

  it("walks CV → mocked Gemini findings → rules engine for a 58/42 card", async () => {
    const front = syntheticCardPng({ ...LARGE, left: 58, right: 42, top: 52, bottom: 48 });
    const back = syntheticCardPng({
      ...LARGE,
      face: "back",
      left: 60,
      right: 40,
      top: 52,
      bottom: 48,
    });
    const provider = new HybridGradingProvider({
      apiKey: "test-key",
      transport: transportWith(cleanPayload()),
    });
    const out = await provider.grade({
      front,
      back,
      cardCategory: "sports",
      cardName: "Walkthrough 58/42",
      grader: "PSA",
    });
    expect(out.modelVersion.startsWith(HYBRID_MODEL_VERSION)).toBe(true);
    expect(out.estimate.reshoot_required).toBe(false);
    expect(out.estimate.company_predictions?.PSA.engine_status).toBe("graded");
    expect(out.estimate.company_predictions?.PSA.high).toBe(9);
    expect(out.estimate.company_predictions?.SGC.high).toBe(9);
    expect(out.estimate.company_predictions?.CGC.high).toBe(9);
    expect(out.estimate.company_predictions?.PSA.confidence).toBeGreaterThanOrEqual(0.9);
    expect(out.estimate.company_predictions?.CGC.confidence).toBeGreaterThanOrEqual(0.9);
    expect(out.estimate.company_predictions?.SGC.confidence).toBeCloseTo(
      Math.round((out.estimate.company_predictions?.PSA.confidence ?? 0) * 0.9 * 1000) / 1000,
      8,
    );
    expect(out.estimate.company_predictions?.PSA.limiting_factors.join(" ")).toMatch(/centering/i);
    expect(out.estimate.grade_range?.high).toBe(9);
    expect(out.estimate.grade_range?.low).toBe(9);
    expect(out.promptTokens).toBe(4200);
    expect(out.completionTokens).toBe(900);
    expect(out.costUsd).toBeGreaterThan(0);
  });

  it("retakes when Gemini emits a grade instead of findings", async () => {
    const provider = new HybridGradingProvider({
      apiKey: "test-key",
      transport: transportWith({ defects: [], grade: 10, most_likely: 10 }),
    });
    const out = await provider.grade({
      front: syntheticCardPng({ ...LARGE, left: 55, right: 45 }),
      back: syntheticCardPng({ ...LARGE, face: "back", left: 60, right: 40 }),
      cardCategory: "pokemon",
      cardName: "Grade leak",
    });
    expect(out.estimate.reshoot_required).toBe(true);
    expect(out.estimate.grade_range).toBeUndefined();
    expect(out.estimate.most_likely).toBeUndefined();
    expect(out.estimate.retake_reasons?.join(" ") ?? out.estimate.photo_quality.summary).toMatch(
      /model_output_invalid|grade/i,
    );
  });

  it("retakes a {defects:[]} response instead of grading a 10", async () => {
    const provider = new HybridGradingProvider({
      apiKey: "test-key",
      transport: transportWith({
        defects: [],
        flags: CLEAN_FLAGS,
        cut: { diamond_cut: "none", confidence: 0.93 },
      }),
    });
    const out = await provider.grade({
      front: syntheticCardPng({ ...LARGE, left: 50, right: 50, top: 50, bottom: 50 }),
      back: syntheticCardPng({ ...LARGE, face: "back", left: 50, right: 50, top: 50, bottom: 50 }),
      cardCategory: "pokemon",
      cardName: "Empty defects",
      grader: "PSA",
    });
    expect(out.estimate.reshoot_required).toBe(true);
    expect(out.estimate.grade_range).toBeUndefined();
    expect(out.estimate.company_predictions?.PSA.engine_status).not.toBe("graded");
    expect(out.estimate.company_predictions?.PSA.high).not.toBe(10);
  });

  it("retakes when a crop id is missing from Gemini", async () => {
    const provider = new HybridGradingProvider({
      apiKey: "test-key",
      transport: transportWith(cleanPayload(EXPECTED_CROP_IDS.filter((id) => id !== "back_br"))),
    });
    const out = await provider.grade({
      front: syntheticCardPng({ ...LARGE, left: 50, right: 50 }),
      back: syntheticCardPng({ ...LARGE, face: "back", left: 50, right: 50 }),
      cardCategory: "pokemon",
      cardName: "Missing crop",
    });
    expect(out.estimate.reshoot_required).toBe(true);
    expect(out.estimate.retake_reasons?.join(" ")).toMatch(/model_output_invalid/);
    expect(out.estimate.grade_range).toBeUndefined();
  });

  it("caps the grade on a visible scratch reported as a finding, not a grade", async () => {
    const provider = new HybridGradingProvider({
      apiKey: "test-key",
      transport: transportWith(
        cleanPayload(EXPECTED_CROP_IDS, (id) =>
          id === "front_surface"
            ? { type: "scratch", severity: "slight" }
            : { type: "none", severity: "none" },
        ),
      ),
    });
    const out = await provider.grade({
      front: syntheticCardPng({ ...LARGE, left: 55, right: 45 }),
      back: syntheticCardPng({ ...LARGE, face: "back", left: 60, right: 40 }),
      cardCategory: "pokemon",
      cardName: "Scratch cap",
      grader: "PSA",
    });
    expect(out.estimate.reshoot_required).toBe(false);
    expect(out.estimate.company_predictions?.PSA.engine_status).toBe("graded");
    expect(out.estimate.company_predictions?.PSA.high).toBeLessThan(10);
    expect(out.estimate.company_predictions?.PSA.point_grade).toBeLessThanOrEqual(7.5);
  });

  it("reaches cannot_grade when Gemini reports an alteration", async () => {
    const provider = new HybridGradingProvider({
      apiKey: "test-key",
      transport: transportWith(
        cleanPayload(EXPECTED_CROP_IDS, undefined, {
          ...CLEAN_FLAGS,
          alteration_suspected: { value: true, confidence: 0.92 },
        }),
      ),
    });
    const out = await provider.grade({
      front: syntheticCardPng({ ...LARGE, left: 50, right: 50 }),
      back: syntheticCardPng({ ...LARGE, face: "back", left: 50, right: 50 }),
      cardCategory: "pokemon",
      cardName: "Trimmed",
      grader: "PSA",
    });
    expect(out.estimate.ungradable_risk?.flagged).toBe(true);
    expect(out.estimate.grade_range).toBeUndefined();
    expect(out.estimate.most_likely).toBeUndefined();
    expect(out.estimate.company_predictions?.PSA.engine_status).toBe("cannot_grade");
  });

  it("retakes a missing card without calling Gemini and without inventing a grade", async () => {
    const provider = new HybridGradingProvider({
      apiKey: "test-key",
      transport: async () => {
        throw new Error("Gemini must not be called when CV rejects the photo");
      },
    });
    const out = await provider.grade({
      front: syntheticCardPng({ empty: true }),
      back: null,
      cardCategory: "pokemon",
      cardName: "Empty frame",
    });
    expect(out.estimate.reshoot_required).toBe(true);
    expect(out.estimate.retake_reasons?.join(" ") ?? "").toMatch(/missing_face|quad/i);
    expect(out.estimate.grade_range).toBeUndefined();
    expect(out.estimate.most_likely).toBeUndefined();
  });

  it("retakes when the back photo is missing without inventing a grade", async () => {
    const provider = new HybridGradingProvider({
      apiKey: "test-key",
      transport: transportWith(cleanPayload(EXPECTED_CROP_IDS.filter((id) => id.startsWith("front_")))),
    });
    const out = await provider.grade({
      front: syntheticCardPng({ ...LARGE, left: 50, right: 50, top: 50, bottom: 50 }),
      back: null,
      cardCategory: "pokemon",
      cardName: "Front only",
    });
    expect(out.estimate.reshoot_required).toBe(true);
    expect(out.estimate.retake_reasons?.join(" ")).toMatch(/missing_face/);
    expect(out.estimate.grade_range).toBeUndefined();
    expect(out.estimate.most_likely).toBeUndefined();
  });

  it("selects hybrid only when GEMINI_API_KEY is set", () => {
    const prev = process.env.GEMINI_API_KEY;
    const prevProv = process.env.GRADING_PROVIDER;
    delete process.env.GRADING_PROVIDER;
    delete process.env.GEMINI_API_KEY;
    expect(selectGradingProvider()).toBe("stub");
    process.env.GEMINI_API_KEY = "x";
    expect(selectGradingProvider()).toBe("hybrid");
    process.env.GRADING_PROVIDER = "stub";
    expect(selectGradingProvider()).toBe("stub");
    if (prev) process.env.GEMINI_API_KEY = prev;
    else delete process.env.GEMINI_API_KEY;
    if (prevProv) process.env.GRADING_PROVIDER = prevProv;
    else delete process.env.GRADING_PROVIDER;
  });
});
