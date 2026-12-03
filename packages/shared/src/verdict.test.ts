import { describe, expect, it } from "vitest";
import { DISCLAIMER, SAMPLE_PRICES_LABEL } from "./constants";
import { pickFeeTier } from "./fees";
import {
  computeVerdict,
  valueAtCompanyGrade,
  valueAtGrade,
  verdictHeadline,
  verdictRangeNote,
} from "./verdict";
import { mapInternalGrade } from "./graders/scales";
import { unidentifiedSampleValues, type SampleValues } from "./sample-prices";

const griffin: SampleValues = {
  cardId: "griffey-1989-ud",
  cardName: "Ken Griffey Jr. Rookie",
  set: "Upper Deck",
  year: 1989,
  category: "sports",
  raw: 40,
  grade9: 85,
  grade10: 450,
  psa9: 85,
  psa10: 450,
  cgc9: 70,
  cgc10: 300,
  cgcPristine10: 400,
  sgc9: 55,
  sgc10: 220,
  sgcPristine10: 300,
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

describe("valueAtCompanyGrade", () => {
  it("uses CGC/SGC 9 and 10 columns, and pristine only for the pristine tier", () => {
    expect(valueAtCompanyGrade(mapInternalGrade(9, "CGC"), griffin)).toBe(70);
    expect(valueAtCompanyGrade(mapInternalGrade(10, "CGC", 0.5), griffin)).toBe(300);
    expect(valueAtCompanyGrade(mapInternalGrade(10, "CGC", 0.9, { worseSidePercent: 50 }), griffin)).toBe(
      400,
    );
    expect(valueAtCompanyGrade(mapInternalGrade(9.5, "CGC"), griffin)).toBe(70);
    expect(valueAtCompanyGrade(mapInternalGrade(10, "SGC", 0.9), griffin)).toBe(220);
    expect(
      valueAtCompanyGrade(mapInternalGrade(10, "SGC", 0.9, { worseSidePercent: 50 }), griffin),
    ).toBe(300);
    expect(valueAtCompanyGrade(mapInternalGrade(8, "SGC"), griffin)).toBe(40);
  });
});

describe("pickFeeTier", () => {
  it("picks Value at or under $500 declared", () => {
    expect(pickFeeTier(40).tier?.id).toBe("value");
    expect(pickFeeTier(500).tier?.id).toBe("value");
    expect(pickFeeTier(500).exceedsPreviewCaps).toBe(false);
  });

  it("steps to Standard then Priority as declared value rises", () => {
    expect(pickFeeTier(501).tier?.id).toBe("standard");
    expect(pickFeeTier(1000).tier?.feeUsd).toBe(59.99);
    expect(pickFeeTier(1001).tier?.id).toBe("priority");
    expect(pickFeeTier(1500).tier?.feeUsd).toBe(79.99);
  });

  it("does not invent a fee above the verified $1,500 PSA cap", () => {
    const result = pickFeeTier(250000);
    expect(result.tier).toBeNull();
    expect(result.feeStatus).toBe("unverified");
    expect(result.exceedsPreviewCaps).toBe(true);
  });
});

describe("computeVerdict", () => {
  it("returns reshoot and does not recommend submit when photos fail", () => {
    const v = computeVerdict({ estimate: estimate(9, 10, 0.4, true), values: griffin });
    expect(v.kind).toBe("reshoot");
    expect(v.label).toBe("Reshoot");
    expect(v.grader).toBe("PSA");
    expect(v.shipping.label).toMatch(/estimate, not verified/i);
    expect(v.samplePrices).toBe(true);
    expect(v.valueAtLowUsd).toBeNull();
    expect(v.valueAtHighUsd).toBeNull();
    expect(v.expectedNetUsd).toBeNull();
    expect(v.fee.declaredUsd).toBeNull();
    expect(v.reason).toMatch(/Photo quality/i);
    expect(v.reason).not.toMatch(/alteration/i);
  });

  it("uses the JSON not_a_card user_message, not hardcoded photo-quality copy", () => {
    const v = computeVerdict({
      estimate: {
        reshoot_required: true,
        retake_reasons: ["not_a_card"],
      },
      values: griffin,
    });
    expect(v.kind).toBe("reshoot");
    expect(v.reason).toBe(
      "This doesn't look like a loose trading card. Please photograph one real card, out of any sleeve, toploader or slab, and not a screen or a printout.",
    );
    expect(v.reason).not.toMatch(/Photo quality/i);
    expect(v.reason).not.toMatch(/PSA/i);
  });

  it("uses distinct cannot_grade copy and no dollar figures", () => {
    const v = computeVerdict({
      estimate: {
        reshoot_required: false,
        ungradable_risk: { flagged: true, suspected: ["unknown"], evidence: "alteration" },
      },
      values: griffin,
    });
    expect(v.kind).toBe("cannot_grade");
    expect(v.label).toBe("Cannot grade");
    expect(v.reason).toMatch(/suspected alteration/i);
    expect(v.reason).not.toMatch(/Recapture using the on-screen guides/i);
    expect(v.valueAtLowUsd).toBeNull();
    expect(v.expectedGradedUsd).toBeNull();
    expect(v.netAtLowUsd).toBeNull();
    expect(v.gradeLabels).toEqual({ low: "—", high: "—" });
  });

  it("says Don't submit when even the high end cannot cover fees", () => {
    const cheap: SampleValues = { ...griffin, raw: 40, grade9: 45, grade10: 50 };
    const v = computeVerdict({ estimate: estimate(8, 9, 0.8), values: cheap });
    expect(v.kind).toBe("dont_submit");
    expect(v.netAtHighUsd).toBeLessThanOrEqual(0);
    expect(v.fee.tier?.feeUsd).toBe(39.99);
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

  it("does not invent an unverified PSA tier when expected value exceeds verified caps", () => {
    const v = computeVerdict({
      estimate: estimate(9, 10, 0.8),
      values: { ...griffin, raw: 280, grade9: 420, grade10: 3200 },
    });
    expect(v.feeStatus).toBe("unverified");
    expect(v.fee.tier).toBeNull();
    expect(v.fee.exceedsPreviewCaps).toBe(true);
    expect(v.headline).toBe("PSA fees not yet verified");
    expect(v.kind).toBe("borderline");
  });
});

describe("computeVerdict per company", () => {
  it("uses CGC fees, shipping, labels, and values with fixed fixtures", () => {
    const v = computeVerdict({
      estimate: estimate(9, 10, 0.85),
      values: griffin,
      grader: "CGC",
    });
    const mid = (70 + 300) / 2;
    const expected = 0.85 * mid + 0.15 * 40;
    expect(v.grader).toBe("CGC");
    expect(v.expectedGradedUsd).toBeCloseTo(expected, 1);
    expect(v.fee.tier?.feeUsd).toBe(20);
    expect(v.shipping.estimateUsd).toBe(16);
    expect(v.totalCostUsd).toBe(36);
    expect(v.headline).toMatch(/after the \$20\.00 CGC fee \+ ~\$16 shipping/);
    expect(v.rangeNote).toMatch(/at CGC 9/);
    expect(v.rangeNote).toMatch(/at CGC 10/);
    expect(v.gradeLabels.low).toBe("CGC 9 Mint");
    expect(v.gradeLabels.high).toBe("CGC 10 Gem Mint");
    expect(v.reason).not.toMatch(/\bValue\b/);
    expect(v.reason).not.toMatch(/\bPSA\b/);
    expect(v.reason).not.toMatch(/\bEconomy\b/);
  });

  it("uses SGC fees, shipping, and labels now that fees are verified", () => {
    const v = computeVerdict({
      estimate: estimate(8, 9, 0.8),
      values: griffin,
      grader: "SGC",
    });
    expect(v.grader).toBe("SGC");
    expect(v.valueAtLowUsd).toBe(40);
    expect(v.valueAtHighUsd).toBe(55);
    expect(v.feeStatus).toBe("ok");
    expect(v.fee.tier?.feeUsd).toBe(50);
    expect(v.fee.tier?.name).toBe("Standard Size Standard (max $1,500)");
    expect(v.shipping.estimateUsd).toBe(16);
    expect(v.totalCostUsd).toBe(66);
    expect(v.headline).toMatch(/after the \$50\.00 SGC fee \+ ~\$16 shipping/);
    expect(v.rangeNote).toMatch(/at SGC 8/);
    expect(v.rangeNote).toMatch(/at SGC 9/);
    expect(v.headline).not.toMatch(/Gold Label/i);
    expect(v.reason).not.toMatch(/Gold Label/i);
    expect(v.disclaimer).toBe(DISCLAIMER);
  });

  it("uses CGC Pristine 10 value when confidence and 50/50 centering both clear", () => {
    const v = computeVerdict({
      estimate: estimate(10, 10, 0.92),
      values: griffin,
      grader: "CGC",
      centering: { worseSidePercent: 50 },
    });
    expect(v.valueAtHighUsd).toBe(400);
    expect(v.gradeLabels.high).toBe("CGC 10 Pristine");
    expect(v.rangeNote).toMatch(/CGC 10 Pristine/);
  });

  it("never maps CGC to Pristine 10 when centering is worse than 50/50", () => {
    const v = computeVerdict({
      estimate: estimate(10, 10, 0.99),
      values: griffin,
      grader: "CGC",
      centering: { worseSidePercent: 55 },
    });
    expect(v.valueAtHighUsd).toBe(300);
    expect(v.gradeLabels.high).toBe("CGC 10 Gem Mint");
  });

  it("defaults to PSA when grader is omitted", () => {
    const v = computeVerdict({ estimate: estimate(9, 10, 0.5), values: griffin });
    expect(v.grader).toBe("PSA");
    expect(v.headline).toMatch(/PSA fee/);
    expect(v.gradeLabels.high).toBe("PSA 10 GEM-MT");
    expect(v.disclaimer).toBe(DISCLAIMER);
  });

  it("skips catalog prices when the card is unidentified", () => {
    const v = computeVerdict({ estimate: estimate(8, 9, 0.7), values: unidentifiedSampleValues() });
    expect(v.label).toBe("Unidentified card");
    expect(v.rawUsd).toBe(0);
    expect(v.valueAtLowUsd).toBeNull();
    expect(v.valueAtHighUsd).toBeNull();
    expect(v.expectedNetUsd).toBeNull();
    expect(v.headline).not.toMatch(/Charizard/i);
    expect(v.reason).not.toMatch(/Charizard/i);
  });
});
