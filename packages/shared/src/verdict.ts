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
  /** User-facing net line. Never names a PSA fee tier (no "Value"). */
  headline: string;
  /** Honest low/high outcome, e.g. "Could lose ~$58 at PSA 8 or gain ~$82 at PSA 9." */
  rangeNote: string;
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

function dollarsApprox(n: number): string {
  return `$${Math.round(Math.abs(n))}`;
}

/** "$39.99 PSA fee + ~$18 shipping" — dollar amounts only, no tier nickname. */
export function psaFeeShippingCopy(feeUsd: number, shippingUsd: number): string {
  return `the $${feeUsd.toFixed(2)} PSA fee + ~$${Math.round(shippingUsd)} shipping`;
}

export function verdictHeadline(
  expectedNetUsd: number,
  feeUsd: number,
  shippingUsd: number,
): string {
  const after = psaFeeShippingCopy(feeUsd, shippingUsd);
  if (Math.abs(expectedNetUsd) < 5) return `About break-even after ${after}`;
  if (expectedNetUsd > 0) return `About ${dollarsApprox(expectedNetUsd)} profit after ${after}`;
  return `About ${dollarsApprox(expectedNetUsd)} loss after ${after}`;
}

function outcomeAtGrade(grade: number, netUsd: number): string {
  if (Math.abs(netUsd) < 5) return `about break-even at PSA ${grade}`;
  if (netUsd > 0) return `gain ~${dollarsApprox(netUsd)} at PSA ${grade}`;
  return `lose ~${dollarsApprox(netUsd)} at PSA ${grade}`;
}

export function verdictRangeNote(
  low: number,
  high: number,
  netAtLowUsd: number,
  netAtHighUsd: number,
): string {
  if (low === high) {
    const one = outcomeAtGrade(low, netAtLowUsd);
    return one.startsWith("about") ? `About break-even at PSA ${low}.` : `Could ${one}.`;
  }
  return `Could ${outcomeAtGrade(low, netAtLowUsd)} or ${outcomeAtGrade(high, netAtHighUsd)}.`;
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

  const headline = verdictHeadline(expectedNetUsd, tier.feeUsd, shipping.estimateUsd);
  const rangeNote = verdictRangeNote(low, high, netAtLowUsd, netAtHighUsd);

  if (input.estimate.reshoot_required) {
    return {
      kind: "reshoot",
      label: "Reshoot",
      reason:
        "Photo quality is not good enough for a submit-or-don't call. Recapture using the on-screen guides, then run the verdict again.",
      headline: "Reshoot the photos",
      rangeNote: "",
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

  const mixedSign = netAtLowUsd < 0 && netAtHighUsd > 0;
  const bothNegative = netAtHighUsd <= 0;
  const comfortablyPositive = expectedNetUsd >= 15 && netAtLowUsd >= 0;

  if (bothNegative) {
    kind = "dont_submit";
    label = "Don't submit";
  } else if (comfortablyPositive && !mixedSign) {
    kind = "submit";
    label = "Submit";
  } else {
    kind = "borderline";
    label = "Borderline";
  }

  return {
    kind,
    label,
    reason: `${headline}. ${rangeNote}`,
    headline,
    rangeNote,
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
