import { describe, expect, it } from "vitest";
import { SAMPLE_PRICES_LABEL } from "./constants";
import { pickFeeTier } from "./fees";
import { computeVerdict, valueAtGrade, verdictHeadline, verdictRangeNote } from "./verdict";
import type { SampleValues } from "./sample-prices";

const griffin: SampleValues = {
  cardId: "griffey-1989-ud",
  cardName: "Ken Griffey Jr. Rookie",
  set: "Upper Deck",
  year: 1989,
  category: "sports",
  raw: 40,
  grade9: 85,
  grade10: 450,
  sample: true,
  label: SAMPLE_PRICES_LABEL,
};

function estimate(low: number, high: number, confidence: number, reshoot = false) {
  return {
    grade_range: { low, high },
    reshoot_required: reshoot,
    confidence,
  };
}

describe("valueAtGrade", () => {
  it("maps 10 to grade10, 9/8.5 to grade9, below 8.5 to raw", () => {
    expect(valueAtGrade(10, griffin)).toBe(450);
    expect(valueAtGrade(9, griffin)).toBe(85);
    expect(valueAtGrade(8.5, griffin)).toBe(85);
    expect(valueAtGrade(8, griffin)).toBe(40);
    expect(valueAtGrade(7, griffin)).toBe(40);
  });
});

describe("pickFeeTier", () => {
  it("picks Value at or under $500 declared", () => {
    expect(pickFeeTier(40).tier.id).toBe("value");
    expect(pickFeeTier(500).tier.id).toBe("value");
    expect(pickFeeTier(500).exceedsPreviewCaps).toBe(false);
  });

  it("steps to Standard then Priority as declared value rises", () => {
    expect(pickFeeTier(501).tier.id).toBe("standard");
    expect(pickFeeTier(1000).tier.feeUsd).toBe(59.99);
    expect(pickFeeTier(1001).tier.id).toBe("priority");
    expect(pickFeeTier(1500).tier.feeUsd).toBe(79.99);
  });

  it("flags values above the $1,500 preview cap", () => {
    const result = pickFeeTier(250000);
    expect(result.tier.id).toBe("priority");
    expect(result.exceedsPreviewCaps).toBe(true);
  });
});

describe("computeVerdict", () => {
  it("returns reshoot and does not recommend submit when photos fail", () => {
    const v = computeVerdict({ estimate: estimate(9, 10, 0.4, true), values: griffin });
    expect(v.kind).toBe("reshoot");
    expect(v.label).toBe("Reshoot");
    expect(v.shipping.label).toMatch(/estimate, not verified/i);
    expect(v.samplePrices).toBe(true);
  });

  it("says Don't submit when even the high end cannot cover fees", () => {
    const cheap: SampleValues = { ...griffin, raw: 40, grade9: 45, grade10: 50 };
    const v = computeVerdict({ estimate: estimate(8, 9, 0.8), values: cheap });
    expect(v.kind).toBe("dont_submit");
    expect(v.netAtHighUsd).toBeLessThanOrEqual(0);
    expect(v.fee.tier.feeUsd).toBe(39.99);
  });

  it("says Submit when the whole range covers the $39.99 PSA fee", () => {
    const jumbo: SampleValues = { ...griffin, raw: 40, grade9: 200, grade10: 400 };
    const v = computeVerdict({ estimate: estimate(9, 10, 0.85), values: jumbo });
    expect(v.kind).toBe("submit");
    expect(v.expectedNetUsd).toBeGreaterThan(15);
    expect(v.netAtLowUsd).toBeGreaterThanOrEqual(0);
    expect(v.headline).toMatch(/profit after the \$39\.99 PSA fee/i);
    expect(v.reason).not.toMatch(/\bValue\b/);
  });

  it("says Borderline when the range spans a loss and a profit", () => {
    const mixed: SampleValues = { ...griffin, raw: 100, grade9: 120, grade10: 400 };
    const v = computeVerdict({ estimate: estimate(8, 10, 0.6), values: mixed });
    expect(v.kind).toBe("borderline");
    expect(v.netAtLowUsd).toBeLessThan(0);
    expect(v.netAtHighUsd).toBeGreaterThan(0);
    expect(v.reason).toMatch(/Could lose/i);
    expect(v.reason).toMatch(/gain/i);
    expect(v.reason).not.toMatch(/Do not hide the downside/i);
    expect(v.reason).not.toMatch(/\bValue\b/);
  });

  it("uses break-even copy and honest 8/9 range wording for a near-zero expected net", () => {
    const v = computeVerdict({
      estimate: estimate(8, 9, 0.82),
      values: { ...griffin, raw: 280, grade9: 420, grade10: 3200 },
    });
    expect(v.kind).toBe("borderline");
    expect(v.headline).toBe("About break-even after the $39.99 PSA fee + ~$18 shipping");
    expect(v.rangeNote).toBe("Could lose ~$58 at PSA 8 or gain ~$82 at PSA 9.");
    expect(v.reason).not.toMatch(/\bValue\b/);
  });

  it("uses expected value from the range and confidence, not a single grade", () => {
    const v = computeVerdict({ estimate: estimate(9, 10, 0.5), values: griffin });
    const mid = (85 + 450) / 2;
    const expected = 0.5 * mid + 0.5 * 40;
    expect(v.expectedGradedUsd).toBeCloseTo(expected, 1);
    expect(v.shipping.label).toBe("Shipping & insurance (estimate, not verified)");
    expect(v.samplePricesLabel).toBe(SAMPLE_PRICES_LABEL);
  });

  it("never names a PSA fee tier in user-facing copy", () => {
    const v = computeVerdict({ estimate: estimate(8, 9, 0.82), values: griffin });
    for (const text of [v.reason, v.headline, v.rangeNote]) {
      expect(text).not.toMatch(/\bValue\b/);
      expect(text).not.toMatch(/\bStandard\b/);
      expect(text).not.toMatch(/\bPriority\b/);
      expect(text).not.toMatch(/Do not hide the downside/i);
    }
  });

  it("phrases a clear profit after the dollar PSA fee", () => {
    expect(verdictHeadline(82, 39.99, 18)).toBe(
      "About $82 profit after the $39.99 PSA fee + ~$18 shipping",
    );
    expect(verdictRangeNote(8, 9, -57.99, 82.01)).toBe(
      "Could lose ~$58 at PSA 8 or gain ~$82 at PSA 9.",
    );
  });

  it("steps the fee tier when the high-end sample value exceeds $500", () => {
    const v = computeVerdict({
      estimate: estimate(9, 10, 0.8),
      values: { ...griffin, raw: 280, grade9: 420, grade10: 3200 },
    });
    expect(v.fee.exceedsPreviewCaps).toBe(true);
    expect(v.fee.tier.id).toBe("priority");
  });
});
