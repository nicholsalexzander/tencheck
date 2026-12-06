import { describe, expect, it } from "vitest";
import { cvPrechecks, retakeUserMessage } from "@tencheck/shared";
import { HybridGradingProvider } from "./hybrid";
import { physicalCardPng, syntheticCardPng } from "./cv/synthetic";
import { EXPECTED_CROP_IDS, type GeminiTransport } from "./gemini";

/**
 * Kept in its own file so hybrid.test.ts stays under Vitest's 60s worker RPC
 * timeout (`Timeout calling "onTaskUpdate"`), which failed the node job on
 * ba82ea67 after these two inspect-heavy tests (21s + 15s on CI) ran in the
 * same file. Assertions are unchanged.
 */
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

function transportWith(payload: unknown, prompt = 4200, completion = 900): GeminiTransport {
  return async () => ({
    ok: true,
    json: {
      candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
      usageMetadata: { promptTokenCount: prompt, candidatesTokenCount: completion },
    },
  });
}

describe("HybridGradingProvider pre-check and tight-aspect inspect paths", () => {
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
});
