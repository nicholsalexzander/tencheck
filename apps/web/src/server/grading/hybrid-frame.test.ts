import { describe, expect, it } from "vitest";
import { STUB_MODEL_VERSION, retakeUserMessage } from "@tencheck/shared";
import { HybridGradingProvider } from "./hybrid";
import { inspectCardImage } from "./cv/card-vision";
import { syntheticCardPng } from "./cv/synthetic";

/**
 * Kept in its own file so hybrid.test.ts stays under Vitest's 60s worker RPC
 * timeout (`Timeout calling "onTaskUpdate"`), which failed the node job on
 * f7c083aa after this test was added there.
 */
describe("HybridGradingProvider frame outlines", () => {
  it("never grades a whole-photo (frame) outline: no Gemini call, no stub, no numbers", async () => {
    // Card fills the photo edge to edge: its sides are the photo's sides, which no edge check can verify.
    // Same size as the other hybrid fixtures: a small 2.5×3.5 rectangle can have a located
    // print window, which this test is not about.
    const CARD_MM = { w: 63.5, h: 88.9 };
    const CARD_H = 1760;
    const CARD_W = Math.round((CARD_H * CARD_MM.w) / CARD_MM.h);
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
    // Retake from CV findings only: "couldn't find the card edges", never framing or not_a_card.
    expect(out.estimate.retake_reasons).toEqual(["precheck_card_not_found"]);
    expect(out.estimate.photo_quality.summary).toBe(retakeUserMessage(["precheck_card_not_found"]));
    expect(out.estimate.photo_quality.summary).toMatch(/couldn't find all four edges/);
    expect(out.estimate.subgrades).toBeUndefined();

    // Without a key the demo stub must not grade it either.
    const prev = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const noKey = await new HybridGradingProvider().grade({
        front,
        back,
        cardCategory: "sports",
        cardName: "Frame",
        grader: "PSA",
      });
      expect(noKey.modelVersion).not.toBe(STUB_MODEL_VERSION);
      expect(noKey.estimate.reshoot_required).toBe(true);
      expect(noKey.estimate.grade_range).toBeUndefined();
      expect(noKey.estimate.retake_reasons).toEqual(["precheck_card_not_found"]);
    } finally {
      if (prev) process.env.GEMINI_API_KEY = prev;
    }
  });
});
