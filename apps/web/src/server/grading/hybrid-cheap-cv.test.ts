import { describe, expect, it, vi } from "vitest";
import { HybridGradingProvider } from "./hybrid";
import { syntheticCardPng } from "./cv/synthetic";
import { EXPECTED_CROP_IDS, type GeminiTransport } from "./gemini";
import { logScanRequest, withScanLogContext } from "../scan-request-log";

process.env.TENCHECK_SLEEVE_BAND = "0";

const CARD_MM = { w: 63.5, h: 88.9 };
const CARD_H = 1760;
const CARD_W = Math.round((CARD_H * CARD_MM.w) / CARD_MM.h);
const MARGIN = 80;
const LARGE = { width: CARD_W + MARGIN * 2, height: CARD_H + MARGIN * 2, margin: MARGIN };
const SMALL_H = 1000;
const SMALL_W = Math.round((SMALL_H * CARD_MM.w) / CARD_MM.h);
const SMALL = { width: SMALL_W + MARGIN * 2, height: SMALL_H + MARGIN * 2, margin: MARGIN };

const CLEAN_FLAGS = {
  holder_present: { value: false, confidence: 0.93 },
  multiple_cards_or_slab: { value: false, confidence: 0.93 },
  alteration_suspected: { value: false, confidence: 0.93 },
};

function defectsFor(ids: readonly string[]) {
  return ids.map((id) => ({
    region: id,
    type: "none",
    severity: "none",
    location: id,
    evidence_crop_id: id,
    confidence: 0.93,
  }));
}

function cleanPayload() {
  return {
    defects: defectsFor(EXPECTED_CROP_IDS),
    flags: CLEAN_FLAGS,
    cut: { diamond_cut: "none" as const, confidence: 0.93 },
    design_borderless: { value: false, confidence: 0.95 },
    is_trading_card: { value: true, confidence: 0.95 },
  };
}

function transportWith(payload: unknown): GeminiTransport {
  return async () => ({
    ok: true,
    json: {
      candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
      usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20 },
    },
  });
}

function locatableCard(opts: {
  size: typeof LARGE | typeof SMALL;
  face?: "front" | "back";
  occlude?: { edge: "left" | "right" | "top" | "bottom"; depthPx: number; spanFrac?: number };
}) {
  return syntheticCardPng({
    ...opts.size,
    face: opts.face,
    left: 55,
    right: 45,
    cornerRadiusMm: 3.175,
    occlude: opts.occlude,
  });
}

describe("cheap CV rejects run before Gemini", () => {
  it("still calls Gemini when the photo is large enough and not occluded", async () => {
    let called = 0;
    const provider = new HybridGradingProvider({
      apiKey: "test-key",
      transport: async (...args) => {
        called += 1;
        return transportWith(cleanPayload())(...args);
      },
    });
    const out = await provider.grade({
      front: locatableCard({ size: LARGE }),
      back: locatableCard({ size: LARGE, face: "back" }),
      cardCategory: "sports",
      cardName: "Large card",
      grader: "PSA",
    });
    expect(called).toBe(1);
    expect(out.estimate.retake_reasons ?? []).not.toEqual(
      expect.arrayContaining(["resolution", "native_density", "occlusion"]),
    );
  });

  it("skips Gemini when resolution/native_density fail and returns the same retake copy", async () => {
    let called = 0;
    const provider = new HybridGradingProvider({
      apiKey: "test-key",
      transport: async (...args) => {
        called += 1;
        return transportWith(cleanPayload())(...args);
      },
    });
    const out = await provider.grade({
      front: locatableCard({ size: SMALL }),
      back: locatableCard({ size: SMALL, face: "back" }),
      cardCategory: "sports",
      cardName: "Small card",
      grader: "PSA",
    });
    expect(called).toBe(0);
    expect(out.costUsd).toBe(0);
    expect(out.estimate.reshoot_required).toBe(true);
    expect(out.estimate.retake_reasons).toEqual(expect.arrayContaining(["resolution", "native_density"]));
    expect(out.estimate.photo_quality.summary).toMatch(/Move closer so the card fills most of the frame/);
  });

  it("skips Gemini when outline fit-error occlusion fires", async () => {
    const occlude = { edge: "right" as const, depthPx: 36, spanFrac: 0.4 };
    let called = 0;
    const provider = new HybridGradingProvider({
      apiKey: "test-key",
      transport: async () => {
        called += 1;
        throw new Error("Gemini must not be called when occlusion already fires");
      },
    });
    const out = await provider.grade({
      front: locatableCard({ size: LARGE, occlude }),
      back: locatableCard({ size: LARGE, face: "back", occlude }),
      cardCategory: "sports",
      cardName: "Occluded",
      grader: "PSA",
    });
    expect(called).toBe(0);
    expect(out.costUsd).toBe(0);
    expect(out.estimate.reshoot_required).toBe(true);
    expect(out.estimate.retake_reasons).toContain("occlusion");
    expect(out.estimate.photo_quality.summary).toMatch(/covering part of the card/i);
  });

  it("logs skipped_vision, per-side residual, and the user-facing retake reasons", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      await withScanLogContext(async () => {
        const provider = new HybridGradingProvider({
          apiKey: "test-key",
          transport: async () => {
            throw new Error("Gemini must not be called");
          },
        });
        const logSize = { width: SMALL.width + 6, height: SMALL.height + 8, margin: MARGIN };
        await provider.grade({
          front: locatableCard({ size: logSize }),
          back: locatableCard({ size: logSize, face: "back" }),
          cardCategory: "sports",
          cardName: "Small log",
          grader: "PSA",
        });
        logScanRequest(new Request("http://localhost/api/scans"), 200, Date.now());
      });
      const logged = JSON.parse(String(info.mock.calls.at(-1)?.[0])) as {
        precheck?: {
          skipped_vision?: boolean;
          faces?: Array<{ outline_fit_residual_px?: unknown; quad_fit_residual_px?: number }>;
        };
        retake_reasons?: string[];
        timings_ms?: {
          inspect_front?: number;
          inspect_back?: number;
          gemini?: number;
          front?: { decode?: number; outline?: number };
          back?: { decode?: number; outline?: number };
        };
      };
      expect(logged.precheck?.skipped_vision).toBe(true);
      expect(typeof logged.timings_ms?.inspect_front).toBe("number");
      expect(typeof logged.timings_ms?.inspect_back).toBe("number");
      expect(logged.timings_ms?.gemini).toBeUndefined();
      expect(typeof logged.timings_ms?.front?.decode).toBe("number");
      expect(typeof logged.timings_ms?.front?.outline).toBe("number");
      expect(typeof logged.timings_ms?.back?.decode).toBe("number");
      expect(logged.retake_reasons).toEqual(expect.arrayContaining(["resolution", "native_density"]));
      expect(logged.precheck?.faces?.[0]?.outline_fit_residual_px).toMatchObject({
        top: expect.any(Number),
        right: expect.any(Number),
        bottom: expect.any(Number),
        left: expect.any(Number),
      });
      expect(typeof logged.precheck?.faces?.[0]?.quad_fit_residual_px).toBe("number");
    } finally {
      info.mockRestore();
    }
  });
});
