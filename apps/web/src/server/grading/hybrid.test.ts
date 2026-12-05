import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_GEMINI_FALLBACK_MODEL,
  DEFAULT_GEMINI_MODEL,
  FRIENDLY_GRADING_UNAVAILABLE,
  GRADING_UNAVAILABLE_MESSAGE,
  HYBRID_MODEL_VERSION,
  HYBRID_PRECHECK_MODEL,
  STUB_MODEL_VERSION,
  cvPrechecks,
  hybridModelVersion,
  notACardUserMessage,
  retakeUserMessage,
} from "@tencheck/shared";
import { HybridGradingProvider, findingsFromVision } from "./hybrid";
import { StubGradingProvider } from "./stub";
import {
  GradingUnavailableError,
  isDemoStubAllowed,
  selectGradingProvider,
  warnDemoStubInProduction,
  type GradeInput,
} from "./provider";
import { inspectCardImage } from "./cv/card-vision";
import { physicalCardPng, syntheticCardPng } from "./cv/synthetic";
import { EXPECTED_CROP_IDS, type GeminiTransport } from "./gemini";
import { logScanRequest, withScanLogContext } from "../scan-request-log";

const CARD_MM = { w: 63.5, h: 88.9 };
const CARD_H = 1760;
const CARD_W = Math.round((CARD_H * CARD_MM.w) / CARD_MM.h);
const MARGIN = 80;
const LARGE = { width: CARD_W + MARGIN * 2, height: CARD_H + MARGIN * 2, margin: MARGIN };
const LARGE_FRONT = syntheticCardPng({ ...LARGE, left: 55, right: 45 });
const LARGE_BACK = syntheticCardPng({ ...LARGE, face: "back", left: 55, right: 45 });
const LARGE_SQUARE_FRONT = syntheticCardPng({ ...LARGE, left: 50, right: 50, top: 50, bottom: 50 });
const LARGE_SQUARE_BACK = syntheticCardPng({ ...LARGE, face: "back", left: 50, right: 50, top: 50, bottom: 50 });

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
  design_borderless = { value: false, confidence: 0.95 },
  is_trading_card = { value: true, confidence: 0.95 },
) {
  return {
    defects: defectsFor(ids, tweak),
    flags,
    cut: { diamond_cut: "none" as const, confidence: 0.93 },
    design_borderless,
    is_trading_card,
  };
}

const ENV = process.env as Record<string, string | undefined>;
function setNodeEnv(value: string | undefined) {
  if (value === undefined) delete ENV.NODE_ENV;
  else ENV.NODE_ENV = value;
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
      front: syntheticCardPng({ ...LARGE, left: 55, right: 45 }),
      back: syntheticCardPng({ ...LARGE, face: "back", left: 55, right: 45 }),
      cardCategory: "pokemon",
      cardName: "Stub fallback",
      grader: "PSA",
    });
    expect(out.modelVersion).toBe(STUB_MODEL_VERSION);
    expect(out.sampleGrade).toBe(true);
    expect(out.costUsd).toBe(0);
    if (prev) process.env.GEMINI_API_KEY = prev;
  });

  it("throws when grader is omitted instead of defaulting to PSA", async () => {
    const prev = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const provider = new HybridGradingProvider();
    await expect(
      provider.grade({
        front: syntheticCardPng({ ...LARGE, left: 55, right: 45 }),
        back: syntheticCardPng({ ...LARGE, face: "back", left: 55, right: 45 }),
        cardCategory: "pokemon",
        cardName: "No grader",
      } as GradeInput),
    ).rejects.toThrow(/grader is required/);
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
    expect(out.sampleGrade).toBe(false);
    expect(out.estimate.reshoot_required).toBe(false);
    expect(Object.keys(out.estimate.company_predictions ?? {})).toEqual(["PSA"]);
    expect(out.estimate.company_predictions?.PSA.engine_status).toBe("graded");
    expect(out.estimate.company_predictions?.PSA.high).toBe(9);
    expect(out.estimate.company_predictions?.SGC).toBeUndefined();
    expect(out.estimate.company_predictions?.CGC).toBeUndefined();
    expect(out.estimate.company_predictions?.PSA.confidence).toBeGreaterThanOrEqual(0.9);
    expect(out.estimate.company_predictions?.PSA.limiting_factors.join(" ")).toMatch(/centering/i);
    expect(out.estimate.grade_range?.high).toBe(9);
    expect(out.estimate.grade_range?.low).toBe(9);
    expect(out.promptTokens).toBe(4200);
    expect(out.completionTokens).toBe(900);
    expect(out.costUsd).toBeGreaterThan(0);
  });

  it("records the fallback model id on modelVersion without inventing a grade", async () => {
    const models: string[] = [];
    const provider = new HybridGradingProvider({
      apiKey: "test-key",
      model: "gemini-3.8-flash",
      fallbackModel: "gemini-3.6-flash",
      maxRetries: 1,
      clock: { now: () => Date.now(), sleep: async () => {} },
      transport: async (body, model, key) => {
        models.push(model);
        if (model === "gemini-3.8-flash") {
          return { ok: false, status: 503, json: { error: { status: "UNAVAILABLE", message: "high demand" } } };
        }
        return transportWith(cleanPayload())(body, model, key);
      },
    });
    const out = await provider.grade({
      front: LARGE_FRONT,
      back: LARGE_BACK,
      cardCategory: "sports",
      cardName: "Fallback model version",
      grader: "PSA",
    });
    expect(models[0]).toBe("gemini-3.8-flash");
    expect(models.at(-1)).toBe("gemini-3.6-flash");
    expect(out.modelVersion).toBe(`${HYBRID_MODEL_VERSION}:gemini-3.6-flash`);
    expect(out.sampleGrade).toBe(false);
    expect(out.estimate.company_predictions?.PSA.engine_status).toBe("graded");
  });

  it("throws grading_unavailable when the fallback returns 400, 404, or 500", async () => {
    for (const status of [400, 404, 500]) {
      const provider = new HybridGradingProvider({
        apiKey: "test-key",
        model: DEFAULT_GEMINI_MODEL,
        fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
        clock: { now: () => Date.now(), sleep: async () => {} },
        transport: async (_body, model) => {
          if (model === DEFAULT_GEMINI_MODEL) {
            return {
              ok: false,
              status: 429,
              json: { error: { status: "RESOURCE_EXHAUSTED", message: "quota" } },
            };
          }
          return {
            ok: false,
            status,
            json: { error: { code: status, message: "upstream", status: "INTERNAL" } },
          };
        },
      });
      await expect(
        provider.grade({
          front: LARGE_FRONT,
          back: LARGE_BACK,
          cardCategory: "sports",
          cardName: "Fallback http error",
          grader: "PSA",
        }),
      ).rejects.toMatchObject({
        name: "GradingUnavailableError",
        code: "grading_unavailable",
        status,
        message: FRIENDLY_GRADING_UNAVAILABLE,
      });
    }
  });

  it("walks a Pokemon TCG 58/42 card and applies the CGC TCG assumption (confidence ~0.837)", async () => {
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
      cardCategory: "pokemon",
      cardName: "Pokemon TCG walkthrough 58/42",
      grader: "CGC",
    });
    expect(out.estimate.reshoot_required).toBe(false);
    expect(Object.keys(out.estimate.company_predictions ?? {})).toEqual(["CGC"]);
    expect(out.estimate.company_predictions?.CGC.engine_status).toBe("graded");
    expect(out.estimate.company_predictions?.CGC.high).toBe(9);
    expect(out.estimate.company_predictions?.CGC.confidence).toBeCloseTo(0.837, 3);
    expect(out.estimate.company_predictions?.PSA).toBeUndefined();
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
      grader: "PSA",
    });
    expect(out.estimate.reshoot_required).toBe(true);
    expect(out.estimate.grade_range).toBeUndefined();
    expect(out.estimate.most_likely).toBeUndefined();
    expect(out.estimate.subgrades).toBeUndefined();
    expect(out.estimate.confidence).toBeUndefined();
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
      grader: "PSA",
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
    expect(out.estimate.subgrades).toBeUndefined();
    expect(out.estimate.confidence).toBeUndefined();
    expect(out.estimate.photo_quality.summary).toMatch(/suspected alteration/i);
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
      grader: "PSA",
    });
    expect(out.estimate.reshoot_required).toBe(true);
    // Nothing card-shaped anywhere: fail closed as not card-like (same as before PR #27).
    expect(out.estimate.retake_reasons).toEqual(["precheck_not_card_like"]);
    expect(out.estimate.grade_range).toBeUndefined();
    expect(out.estimate.most_likely).toBeUndefined();
    expect(out.estimate.photo_quality.summary).toBe(retakeUserMessage(["precheck_not_card_like"]));
    expect(out.modelVersion).toBe(hybridModelVersion(HYBRID_PRECHECK_MODEL));
    expect(out.modelVersion).not.toContain(DEFAULT_GEMINI_MODEL);
  });

  it("never grades a whole-photo (frame) outline: no Gemini call, no stub, no numbers", async () => {
    // Card fills the photo edge to edge: its sides are the photo's sides, which no edge check can verify.
    const FULL = { width: CARD_W, height: CARD_H, margin: 0 };
    const front = syntheticCardPng({ ...FULL, left: 50, right: 50 });
    const back = syntheticCardPng({ ...FULL, face: "back", left: 50, right: 50 });
    const cv = inspectCardImage(front, "front");
    expect(cv.ok).toBe(false);
    expect(cv.photo.quad_detected).toBe(false);
    let calls = 0;
    const provider = new HybridGradingProvider({
      apiKey: "test-key",
      transport: async () => {
        calls += 1;
        throw new Error("Gemini must not be called for a non-confident outline");
      },
    });
    const out = await provider.grade({ front, back, cardCategory: "sports", cardName: "Frame", grader: "PSA" });
    expect(calls).toBe(0);
    expect(out.estimate.reshoot_required).toBe(true);
    expect(out.estimate.grade_range).toBeUndefined();
    expect(out.estimate.most_likely).toBeUndefined();
    // Retake from CV findings only (no Gemini, so no identity confirmation either).
    expect(out.estimate.retake_reasons?.length ?? 0).toBeGreaterThan(0);
    expect(out.estimate.subgrades).toBeUndefined();

    // Without a key the demo stub must not grade it either.
    const prev = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const noKey = await new HybridGradingProvider().grade({ front, back, cardCategory: "sports", cardName: "Frame", grader: "PSA" });
      expect(noKey.modelVersion).not.toBe(STUB_MODEL_VERSION);
      expect(noKey.estimate.reshoot_required).toBe(true);
      expect(noKey.estimate.grade_range).toBeUndefined();
    } finally {
      if (prev) process.env.GEMINI_API_KEY = prev;
    }
  });

  it("logs the CV pre-check numbers and that Gemini was skipped", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      await withScanLogContext(async () => {
        const provider = new HybridGradingProvider({
          apiKey: "test-key",
          transport: async () => {
            throw new Error("Gemini must not be called when CV rejects the photo");
          },
        });
        await provider.grade({
          front: syntheticCardPng({ empty: true }),
          back: null,
          cardCategory: "sports",
          cardName: "Empty frame log",
          grader: "PSA",
        });
        logScanRequest(new Request("http://localhost/api/scans"), 200, Date.now());
      });
      const logged = JSON.parse(String(info.mock.calls.at(-1)?.[0]));
      expect(logged.precheck.reason).toBe("precheck_not_card_like");
      expect(logged.precheck.skipped_vision).toBe(true);
      expect(logged.precheck.faces).toHaveLength(1);
      expect(logged.precheck.faces[0]).toMatchObject({ face: "front", ok: false, outline_confident: false });
      expect(typeof logged.precheck.faces[0].image_w).toBe("number");
    } finally {
      info.mockRestore();
    }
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
      grader: "PSA",
    });
    expect(out.estimate.reshoot_required).toBe(true);
    expect(out.estimate.retake_reasons).toEqual(["not_a_card"]);
    expect(out.estimate.grade_range).toBeUndefined();
    expect(out.estimate.most_likely).toBeUndefined();
    expect(out.modelVersion).toBe(hybridModelVersion(HYBRID_PRECHECK_MODEL));
    expect(out.modelVersion).not.toContain("gemini");
  });

  it("gates the demo stub by env without inventing a production grade", () => {
    expect(isDemoStubAllowed({ NODE_ENV: "production" })).toBe(false);
    expect(isDemoStubAllowed({ VERCEL_ENV: "production" })).toBe(false);
    expect(isDemoStubAllowed({ NODE_ENV: "production", VERCEL_ENV: "preview" })).toBe(true);
    expect(isDemoStubAllowed({ NODE_ENV: "production", TENCHECK_DEMO_STUB: "1" })).toBe(true);
    expect(isDemoStubAllowed({ NODE_ENV: "test" })).toBe(true);
    expect(isDemoStubAllowed({ NODE_ENV: "development" })).toBe(true);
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

  it("applies multiple defects on one crop so surface group limits can fire", async () => {
    const payload = cleanPayload(EXPECTED_CROP_IDS, (id) =>
      id === "front_surface" ? { type: "scratch", severity: "slight" } : { type: "none", severity: "none" },
    );
    payload.defects = [
      ...payload.defects.filter((d) => d.evidence_crop_id !== "front_surface"),
      {
        region: "front_surface",
        type: "scratch",
        severity: "slight",
        location: "front_surface",
        evidence_crop_id: "front_surface",
        confidence: 0.93,
      },
      {
        region: "front_surface",
        type: "scuff",
        severity: "slight",
        location: "front_surface",
        evidence_crop_id: "front_surface",
        confidence: 0.93,
      },
    ];
    const oneScratch = cleanPayload(EXPECTED_CROP_IDS, (id) =>
      id === "front_surface" ? { type: "scratch", severity: "slight" } : { type: "none", severity: "none" },
    );
    const pairProvider = new HybridGradingProvider({
      apiKey: "test-key",
      transport: transportWith(payload),
    });
    const oneProvider = new HybridGradingProvider({
      apiKey: "test-key",
      transport: transportWith(oneScratch),
    });
    const input = {
      front: syntheticCardPng({ ...LARGE, left: 50, right: 50, top: 50, bottom: 50 }),
      back: syntheticCardPng({ ...LARGE, face: "back", left: 50, right: 50, top: 50, bottom: 50 }),
      cardCategory: "sports" as const,
      cardName: "Multi defect",
      grader: "CGC" as const,
    };
    const pair = await pairProvider.grade(input);
    const one = await oneProvider.grade(input);
    expect(pair.estimate.reshoot_required).toBe(false);
    expect(pair.estimate.company_predictions?.CGC.engine_status).toBe("graded");
    expect(pair.estimate.company_predictions?.CGC.point_grade).toBeLessThan(
      one.estimate.company_predictions?.CGC.point_grade ?? 10,
    );
  });

  it("fails closed in production with no key and no grade", async () => {
    const prev = {
      key: process.env.GEMINI_API_KEY,
      node: process.env.NODE_ENV,
      vercel: process.env.VERCEL_ENV,
      demo: process.env.TENCHECK_DEMO_STUB,
      prov: process.env.GRADING_PROVIDER,
    };
    delete process.env.GEMINI_API_KEY;
    delete process.env.GRADING_PROVIDER;
    delete process.env.TENCHECK_DEMO_STUB;
    delete process.env.VERCEL_ENV;
    setNodeEnv("production");
    try {
      expect(isDemoStubAllowed()).toBe(false);
      expect(selectGradingProvider()).toBe("hybrid");
      const provider = new HybridGradingProvider();
      await expect(
        provider.grade({
          front: LARGE_FRONT,
          back: LARGE_BACK,
          cardCategory: "sports",
          cardName: "Prod no key",
          grader: "PSA",
        }),
      ).rejects.toBeInstanceOf(GradingUnavailableError);
      await expect(
        provider.grade({
          front: LARGE_FRONT,
          back: LARGE_BACK,
          cardCategory: "sports",
          cardName: "Prod no key",
          grader: "PSA",
        }),
      ).rejects.toThrow(GRADING_UNAVAILABLE_MESSAGE);
    } finally {
      if (prev.key) process.env.GEMINI_API_KEY = prev.key;
      else delete process.env.GEMINI_API_KEY;
      setNodeEnv(prev.node ?? "test");
      if (prev.vercel) process.env.VERCEL_ENV = prev.vercel;
      else delete process.env.VERCEL_ENV;
      if (prev.demo) process.env.TENCHECK_DEMO_STUB = prev.demo;
      else delete process.env.TENCHECK_DEMO_STUB;
      if (prev.prov) process.env.GRADING_PROVIDER = prev.prov;
      else delete process.env.GRADING_PROVIDER;
    }
  });

  it("keeps the stub + banner in Vercel preview and when TENCHECK_DEMO_STUB=1", { timeout: 20_000 }, async () => {
    const prev = {
      key: process.env.GEMINI_API_KEY,
      node: process.env.NODE_ENV,
      vercel: process.env.VERCEL_ENV,
      demo: process.env.TENCHECK_DEMO_STUB,
      prov: process.env.GRADING_PROVIDER,
    };
    delete process.env.GEMINI_API_KEY;
    delete process.env.GRADING_PROVIDER;
    try {
      setNodeEnv("production");
      process.env.VERCEL_ENV = "preview";
      delete process.env.TENCHECK_DEMO_STUB;
      expect(isDemoStubAllowed()).toBe(true);
      expect(selectGradingProvider()).toBe("stub");
      const preview = await new HybridGradingProvider().grade({
        front: LARGE_FRONT,
        back: LARGE_BACK,
        cardCategory: "sports",
        cardName: "Preview stub",
        grader: "PSA",
      });
      expect(preview.modelVersion).toBe(STUB_MODEL_VERSION);

      delete process.env.VERCEL_ENV;
      setNodeEnv("production");
      process.env.TENCHECK_DEMO_STUB = "1";
      expect(isDemoStubAllowed()).toBe(true);
      expect(selectGradingProvider()).toBe("stub");
      const demo = await new HybridGradingProvider().grade({
        front: LARGE_FRONT,
        back: LARGE_BACK,
        cardCategory: "sports",
        cardName: "Demo stub",
        grader: "PSA",
      });
      expect(demo.modelVersion).toBe(STUB_MODEL_VERSION);
      expect(demo.sampleGrade).toBe(true);
    } finally {
      if (prev.key) process.env.GEMINI_API_KEY = prev.key;
      else delete process.env.GEMINI_API_KEY;
      setNodeEnv(prev.node ?? "test");
      if (prev.vercel) process.env.VERCEL_ENV = prev.vercel;
      else delete process.env.VERCEL_ENV;
      if (prev.demo) process.env.TENCHECK_DEMO_STUB = prev.demo;
      else delete process.env.TENCHECK_DEMO_STUB;
      if (prev.prov) process.env.GRADING_PROVIDER = prev.prov;
      else delete process.env.GRADING_PROVIDER;
    }
  });

  it("skips centering on a confirmed borderless flag even when CV measured 80/20", async () => {
    const provider = new HybridGradingProvider({
      apiKey: "test-key",
      transport: transportWith(cleanPayload(EXPECTED_CROP_IDS, undefined, CLEAN_FLAGS, { value: true, confidence: 0.95 })),
    });
    const out = await provider.grade({
      front: syntheticCardPng({ ...LARGE, left: 80, right: 20, top: 50, bottom: 50 }),
      back: syntheticCardPng({ ...LARGE, face: "back", left: 80, right: 20, top: 50, bottom: 50 }),
      cardCategory: "sports",
      cardName: "Borderless 80/20",
      grader: "PSA",
    });
    expect(out.estimate.reshoot_required).toBe(false);
    expect(out.estimate.company_predictions?.PSA.engine_status).toBe("graded");
    expect(out.estimate.company_predictions?.PSA.point_grade).toBe(10);
    expect(out.estimate.company_predictions?.PSA.caps).not.toHaveProperty("centering");
    expect(out.estimate.centering_measurements?.measurable).toBe(false);
    expect(out.estimate.centering_measurements?.notes).toBe("centering not measurable");
  });

  it("retakes a borderless flag below 0.90", async () => {
    const provider = new HybridGradingProvider({
      apiKey: "test-key",
      transport: transportWith(cleanPayload(EXPECTED_CROP_IDS, undefined, CLEAN_FLAGS, { value: true, confidence: 0.85 })),
    });
    const out = await provider.grade({
      front: syntheticCardPng({ ...LARGE, left: 50, right: 50, top: 50, bottom: 50 }),
      back: syntheticCardPng({ ...LARGE, face: "back", left: 50, right: 50, top: 50, bottom: 50 }),
      cardCategory: "sports",
      cardName: "Uncertain borderless",
      grader: "PSA",
    });
    expect(out.estimate.reshoot_required).toBe(true);
    expect(out.estimate.grade_range).toBeUndefined();
    expect(out.estimate.company_predictions?.PSA.engine_status).toBe("retake");
    expect(out.estimate.retake_reasons?.join(" ")).toMatch(/centering_confidence/);
  });

  it("findingsFromVision does not default is_trading_card or precheck to passing", () => {
    const frontPng = syntheticCardPng({ ...LARGE, left: 50, right: 50 });
    const front = inspectCardImage(frontPng, "front");
    expect(front.ok).toBe(true);
    if (!front.ok) return;
    const findings = findingsFromVision(front, front, "sports");
    expect(findings.is_trading_card).toBeUndefined();
    expect(findings.precheck).toBeUndefined();
  });

  it("screen/screenshot Gemini finding gives not_a_card and no grade", async () => {
    const payload = cleanPayload(EXPECTED_CROP_IDS, undefined, CLEAN_FLAGS, { value: false, confidence: 0.95 }, {
      value: false,
      confidence: 0.99,
    });
    const provider = new HybridGradingProvider({
      apiKey: "test-key",
      transport: transportWith(payload),
    });
    const out = await provider.grade({
      front: syntheticCardPng({ ...LARGE, left: 50, right: 50, top: 50, bottom: 50 }),
      back: syntheticCardPng({ ...LARGE, face: "back", left: 50, right: 50, top: 50, bottom: 50 }),
      cardCategory: "sports",
      cardName: "Phone screenshot",
      grader: "PSA",
    });
    expect(out.estimate.reshoot_required).toBe(true);
    expect(out.estimate.retake_reasons).toEqual(["not_a_card"]);
    expect(out.estimate.grade_range).toBeUndefined();
    expect(out.estimate.subgrades).toBeUndefined();
    expect(out.estimate.photo_quality.summary).toBe(notACardUserMessage());
    expect(out.sampleGrade).toBe(false);
    expect(out.modelVersion).toBe(`${HYBRID_MODEL_VERSION}:${DEFAULT_GEMINI_MODEL}`);
  });

  it("holder or slab gives a retake", async () => {
    const holder = cleanPayload(
      EXPECTED_CROP_IDS,
      undefined,
      {
        holder_present: { value: true, confidence: 0.95 },
        multiple_cards_or_slab: { value: false, confidence: 0.93 },
        alteration_suspected: { value: false, confidence: 0.93 },
      },
      { value: false, confidence: 0.95 },
      { value: false, confidence: 0.95 },
    );
    const slab = cleanPayload(
      EXPECTED_CROP_IDS,
      undefined,
      {
        holder_present: { value: true, confidence: 0.95 },
        multiple_cards_or_slab: { value: true, confidence: 0.95 },
        alteration_suspected: { value: false, confidence: 0.93 },
      },
      { value: false, confidence: 0.95 },
      { value: false, confidence: 0.95 },
    );
    for (const payload of [holder, slab]) {
      const provider = new HybridGradingProvider({
        apiKey: "test-key",
        transport: transportWith(payload),
      });
      const out = await provider.grade({
        front: syntheticCardPng({ ...LARGE, left: 50, right: 50, top: 50, bottom: 50 }),
        back: syntheticCardPng({ ...LARGE, face: "back", left: 50, right: 50, top: 50, bottom: 50 }),
        cardCategory: "sports",
        cardName: "In a holder",
        grader: "PSA",
      });
      expect(out.estimate.reshoot_required).toBe(true);
      expect(out.estimate.grade_range).toBeUndefined();
      expect(out.estimate.retake_reasons).toEqual(["not_a_card"]);
    }
  });

  it("tight aspect still calls Gemini; photo-quality aspect retake is later", async () => {
    let called = 0;
    const provider = new HybridGradingProvider({
      apiKey: "test-key",
      transport: async (...args) => {
        called += 1;
        return transportWith(cleanPayload())(...args);
      },
    });
    const wrongAspect = syntheticCardPng({
      width: 1250 + 80 * 2,
      height: 1500 + 80 * 2,
      margin: 80,
      left: 55,
      right: 45,
      cornerRadiusMm: 3.175,
    });
    const out = await provider.grade({
      front: wrongAspect,
      back: wrongAspect,
      cardCategory: "sports",
      cardName: "Loose 2.5x3 card",
      grader: "PSA",
    });
    expect(called).toBe(1);
    expect(out.estimate.reshoot_required).toBe(true);
    expect(out.estimate.retake_reasons).toContain("aspect");
    expect(out.estimate.retake_reasons).not.toContain("precheck_not_card_like");
    expect(out.estimate.grade_range).toBeUndefined();
  });

  it("the stub on a non-card gives a labeled retake, never a sample grade", async () => {
    const prev = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const hybrid = new HybridGradingProvider();
      const stub = new StubGradingProvider();
      const input = {
        front: syntheticCardPng({ empty: true }),
        back: syntheticCardPng({ empty: true, face: "back" as const }),
        cardCategory: "sports",
        cardName: "Empty frame stub",
        grader: "PSA" as const,
      };
      const fromHybrid = await hybrid.grade(input);
      const fromStub = await stub.grade(input);
      for (const out of [fromHybrid, fromStub]) {
        expect(out.sampleGrade).toBe(false);
        expect(out.estimate.reshoot_required).toBe(true);
        expect(out.estimate.retake_reasons).toEqual(["precheck_not_card_like"]);
        expect(out.estimate.grade_range).toBeUndefined();
        expect(out.estimate.subgrades).toBeUndefined();
        expect(out.estimate.photo_quality.summary).toBe(retakeUserMessage(["precheck_not_card_like"]));
        expect(out.estimate.photo_quality.summary).not.toMatch(/PSA/i);
      }
    } finally {
      if (prev) process.env.GEMINI_API_KEY = prev;
    }
  });

  it("skips Gemini when a CV pre-check fails and never invents a grade", async () => {
    const screenFront = physicalCardPng({ variant: "reject_screen_grid" });
    const screenBack = physicalCardPng({ variant: "reject_screen_grid", face: "back" });
    const holderFront = physicalCardPng({ variant: "reject_holder" });
    const holderBack = physicalCardPng({ variant: "reject_holder", face: "back" });
    const blankFront = physicalCardPng({ variant: "reject_not_card_like" });
    const blankBack = physicalCardPng({ variant: "reject_not_card_like", face: "back" });
    const holoFront = physicalCardPng({ variant: "holo_foil" });

    const cases: Array<{ name: string; front: Buffer; back: Buffer; reason: string }> = [
      { name: "screen", front: screenFront, back: screenBack, reason: "precheck_screen" },
      { name: "holder", front: holderFront, back: holderBack, reason: "precheck_holder" },
      { name: "not_card_like", front: blankFront, back: blankBack, reason: "precheck_not_card_like" },
    ];
    for (const c of cases) {
      let called = 0;
      const provider = new HybridGradingProvider({
        apiKey: "test-key",
        transport: async () => {
          called += 1;
          throw new Error(`Gemini must not be called when ${c.reason} fires`);
        },
      });
      const out = await provider.grade({
        front: c.front,
        back: c.back,
        cardCategory: "sports",
        cardName: c.name,
        grader: "PSA",
      });
      expect(called, c.name).toBe(0);
      expect(out.sampleGrade).toBe(false);
      expect(out.estimate.reshoot_required).toBe(true);
      expect(out.estimate.retake_reasons, c.name).toEqual([c.reason]);
      expect(out.estimate.grade_range).toBeUndefined();
      expect(out.estimate.subgrades).toBeUndefined();
      expect(out.estimate.most_likely).toBeUndefined();
      expect(out.estimate.photo_quality.summary).toBe(retakeUserMessage([c.reason]));
      expect(out.estimate.photo_quality.summary).not.toMatch(/PSA/i);
    }

    let holoCalled = 0;
    const holoProvider = new HybridGradingProvider({
      apiKey: "test-key",
      transport: async (...args) => {
        holoCalled += 1;
        return transportWith(cleanPayload())(...args);
      },
    });
    const holo = await holoProvider.grade({
      front: holoFront,
      back: physicalCardPng({ variant: "holo_foil", face: "back" }),
      cardCategory: "sports",
      cardName: "Holo pass",
      grader: "PSA",
    });
    expect(holoCalled).toBe(1);
    expect(holo.estimate.reshoot_required).toBe(false);
    expect(holo.estimate.grade_range).toBeDefined();
    expect(cvPrechecks().skip_vision_call_on_fail).toBe(true);
  }, 180_000);

  it("JSON cv_prechecks do not skip Gemini on a real card", async () => {
    let called = 0;
    const provider = new HybridGradingProvider({
      apiKey: "test-key",
      transport: async (...args) => {
        called += 1;
        return transportWith(cleanPayload())(...args);
      },
    });
    const out = await provider.grade({
      front: LARGE_SQUARE_FRONT,
      back: LARGE_SQUARE_BACK,
      cardCategory: "sports",
      cardName: "Real card pass",
      grader: "PSA",
    });
    expect(called).toBe(1);
    expect(out.estimate.reshoot_required).toBe(false);
  });

  it("the stub retakes when a CV pre-check fires and never sample-grades", async () => {
    const stub = new StubGradingProvider();
    const out = await stub.grade({
      front: physicalCardPng({ variant: "reject_screen_grid" }),
      back: physicalCardPng({ variant: "reject_screen_grid", face: "back" }),
      cardCategory: "sports",
      cardName: "Stub screen",
      grader: "PSA",
    });
    expect(out.sampleGrade).toBe(false);
    expect(out.estimate.reshoot_required).toBe(true);
    expect(out.estimate.retake_reasons).toEqual(["precheck_screen"]);
    expect(out.estimate.grade_range).toBeUndefined();
  }, 180_000);

  it("warns when TENCHECK_DEMO_STUB=1 is set in production", () => {
    const logs: string[] = [];
    warnDemoStubInProduction(
      { TENCHECK_DEMO_STUB: "1", NODE_ENV: "production" },
      (msg) => logs.push(msg),
    );
    expect(logs.join(" ")).toMatch(/TENCHECK_DEMO_STUB=1 is set in production/);
    logs.length = 0;
    warnDemoStubInProduction({ TENCHECK_DEMO_STUB: "1", VERCEL_ENV: "preview" }, (msg) => logs.push(msg));
    expect(logs).toEqual([]);
  });
});
