import { DISCLAIMER } from "./constants";
import {
  DEFAULT_SHIPPING,
  pickFeeTier,
  type FeeTier,
  type ShippingConfig,
} from "./fees";
import type { GradeEstimate } from "./grading-schema";
import type { SampleValues } from "./sample-prices";

export type VerdictKind = "submit" | "dont_submit" | "borderline" | "reshoot";

export type VerdictMath = {
  kind: VerdictKind;
  label: string;
  reason: string;
  rawUsd: number;
  valueAtLowUsd: number;
  valueAtHighUsd: number;
  expectedGradedUsd: number;
  expectedUpliftUsd: number;
  fee: {
    tier: FeeTier;
    exceedsPreviewCaps: boolean;
    declaredUsd: number;
  };
  shipping: {
    estimateUsd: number;
    label: string;
  };
  totalCostUsd: number;
  netAtLowUsd: number;
  netAtHighUsd: number;
  expectedNetUsd: number;
  samplePrices: true;
  samplePricesLabel: string;
  disclaimer: string;
};

/**
 * Map a predicted overall grade onto sample values.
 * 10 → grade10, 9 (and 8.5) → grade9, below 8.5 → raw.
 * This is a preview heuristic, not a live price curve.
 */
export function valueAtGrade(
  grade: number,
  values: Pick<SampleValues, "raw" | "grade9" | "grade10">,
): number {
  if (grade >= 10) return values.grade10;
  if (grade >= 8.5) return values.grade9;
  return values.raw;
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeVerdict(input: {
  estimate: Pick<GradeEstimate, "grade_range" | "reshoot_required" | "confidence">;
  values: SampleValues;
  shipping?: ShippingConfig;
}): VerdictMath {
  const shipping = input.shipping ?? DEFAULT_SHIPPING;
  const { low, high } = input.estimate.grade_range;
  const confidence = input.estimate.confidence;
  const rawUsd = input.values.raw;
  const valueAtLowUsd = valueAtGrade(low, input.values);
  const valueAtHighUsd = valueAtGrade(high, input.values);
  const midUsd = (valueAtLowUsd + valueAtHighUsd) / 2;
  const expectedGradedUsd = roundMoney(confidence * midUsd + (1 - confidence) * rawUsd);
  const declaredUsd = Math.max(valueAtHighUsd, expectedGradedUsd);
  const { tier, exceedsPreviewCaps } = pickFeeTier(declaredUsd);
  const totalCostUsd = roundMoney(tier.feeUsd + shipping.estimateUsd);
  const expectedUpliftUsd = roundMoney(expectedGradedUsd - rawUsd);
  const netAtLowUsd = roundMoney(valueAtLowUsd - rawUsd - totalCostUsd);
  const netAtHighUsd = roundMoney(valueAtHighUsd - rawUsd - totalCostUsd);
  const expectedNetUsd = roundMoney(expectedGradedUsd - rawUsd - totalCostUsd);

  if (input.estimate.reshoot_required) {
    return {
      kind: "reshoot",
      label: "Reshoot",
      reason:
        "Photo quality is not good enough for a submit-or-don't call. Recapture using the on-screen guides, then run the verdict again.",
      rawUsd,
      valueAtLowUsd,
      valueAtHighUsd,
      expectedGradedUsd,
      expectedUpliftUsd,
      fee: { tier, exceedsPreviewCaps, declaredUsd },
      shipping: { estimateUsd: shipping.estimateUsd, label: shipping.label },
      totalCostUsd,
      netAtLowUsd,
      netAtHighUsd,
      expectedNetUsd,
      samplePrices: true,
      samplePricesLabel: input.values.label,
      disclaimer: DISCLAIMER,
    };
  }

  let kind: VerdictKind;
  let label: string;
  let reason: string;

  const mixedSign = netAtLowUsd < 0 && netAtHighUsd > 0;
  const bothNegative = netAtHighUsd <= 0;
  const comfortablyPositive = expectedNetUsd >= 15 && netAtLowUsd >= 0;

  if (bothNegative) {
    kind = "dont_submit";
    label = "Don't submit";
    reason = `Expected net after the ${tier.name} fee ($${tier.feeUsd.toFixed(2)}) and ${shipping.label.toLowerCase()} is $${expectedNetUsd.toFixed(2)}. Even the top of the predicted range does not cover costs versus raw.`;
  } else if (comfortablyPositive && !mixedSign) {
    kind = "submit";
    label = "Submit";
    reason = `Expected net is $${expectedNetUsd.toFixed(2)} after the ${tier.name} fee. The low end of the range still covers fees versus raw.`;
  } else {
    kind = "borderline";
    label = "Borderline";
    reason = mixedSign
      ? `The predicted range spans a losing low ($${netAtLowUsd.toFixed(2)}) and a profitable high ($${netAtHighUsd.toFixed(2)}). Do not hide the downside: this is not a clear submit.`
      : `Expected net is $${expectedNetUsd.toFixed(2)}, too close to fees to call a clear submit.`;
  }

  return {
    kind,
    label,
    reason,
    rawUsd,
    valueAtLowUsd,
    valueAtHighUsd,
    expectedGradedUsd,
    expectedUpliftUsd,
    fee: { tier, exceedsPreviewCaps, declaredUsd },
    shipping: { estimateUsd: shipping.estimateUsd, label: shipping.label },
    totalCostUsd,
    netAtLowUsd,
    netAtHighUsd,
    expectedNetUsd,
    samplePrices: true,
    samplePricesLabel: input.values.label,
    disclaimer: DISCLAIMER,
  };
}
