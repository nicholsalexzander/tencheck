import { CANNOT_GRADE_USER_MESSAGE, RETAKE_USER_MESSAGE } from "./constants";
import { retakeMessageHintsFromPhotoQuality, retakeUserMessage } from "./grading/grade-rules";
import { DEFAULT_GRADER, disclaimerFor, type GraderId } from "./graders/ids";
import {
  feesUnverifiedCopy,
  pickFeeTier,
  shippingFor,
  type FeeTier,
  type ShippingConfig,
} from "./graders/fees";
import {
  mapInternalGrade,
  type CenteringEvidence,
  type CompanyGrade,
} from "./graders/scales";
import type { GradeEstimate } from "./grading-schema";
import { isUnidentifiedSample, type SampleValues } from "./sample-prices";

export type VerdictKind = "submit" | "dont_submit" | "borderline" | "reshoot" | "cannot_grade";

export type FeeStatus = "ok" | "unverified";

export type VerdictMath = {
  kind: VerdictKind;
  label: string;
  reason: string;
  /** User-facing net line. Never names a fee tier (no "Value"). */
  headline: string;
  /** Honest low/high outcome, e.g. "Could lose ~$58 at PSA 8 or gain ~$82 at PSA 9." */
  rangeNote: string;
  grader: GraderId;
  gradeLabels: { low: string; high: string };
  rawUsd: number;
  valueAtLowUsd: number | null;
  valueAtHighUsd: number | null;
  expectedGradedUsd: number | null;
  expectedUpliftUsd: number | null;
  feeStatus: FeeStatus;
  fee: {
    tier: FeeTier | null;
    exceedsPreviewCaps: boolean;
    declaredUsd: number | null;
    feeStatus: FeeStatus;
  };
  shipping: {
    estimateUsd: number;
    label: string;
  };
  totalCostUsd: number | null;
  netAtLowUsd: number | null;
  netAtHighUsd: number | null;
  expectedNetUsd: number | null;
  samplePrices: true;
  samplePricesLabel: string;
  disclaimer: string;
};

/**
 * Map a predicted overall grade onto sample values (PSA 9/10 aliases).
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

/** Company-aware graded value. 9.5 uses the 9 sample (no 9.5 price column). */
export function valueAtCompanyGrade(grade: CompanyGrade, values: SampleValues): number {
  if (grade.grader === "CGC") {
    if (grade.tier === "pristine") return values.cgcPristine10;
    if (grade.step >= 10) return values.cgc10;
    if (grade.step >= 8.5) return values.cgc9;
    return values.raw;
  }
  if (grade.grader === "SGC") {
    if (grade.tier === "pristine") return values.sgcPristine10;
    if (grade.step >= 10) return values.sgc10;
    if (grade.step >= 8.5) return values.sgc9;
    return values.raw;
  }
  if (grade.step >= 10) return values.grade10;
  if (grade.step >= 8.5) return values.grade9;
  return values.raw;
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

function dollarsApprox(n: number): string {
  return `$${Math.round(Math.abs(n))}`;
}

/** "$39.99 PSA fee + ~$18 shipping" — dollar amounts only, no tier nickname. */
export function feeShippingCopy(grader: GraderId, feeUsd: number, shippingUsd: number): string {
  return `the $${feeUsd.toFixed(2)} ${grader} fee + ~$${Math.round(shippingUsd)} shipping`;
}

/** @deprecated Use feeShippingCopy("PSA", ...). Kept so existing PSA tests keep working. */
export function psaFeeShippingCopy(feeUsd: number, shippingUsd: number): string {
  return feeShippingCopy("PSA", feeUsd, shippingUsd);
}

export function verdictHeadline(
  expectedNetUsd: number,
  feeUsd: number,
  shippingUsd: number,
  grader: GraderId = DEFAULT_GRADER,
): string {
  const after = feeShippingCopy(grader, feeUsd, shippingUsd);
  if (Math.abs(expectedNetUsd) < 5) return `About break-even after ${after}`;
  if (expectedNetUsd > 0) return `About ${dollarsApprox(expectedNetUsd)} profit after ${after}`;
  return `About ${dollarsApprox(expectedNetUsd)} loss after ${after}`;
}

function outcomeAtLabel(label: string, netUsd: number): string {
  if (Math.abs(netUsd) < 5) return `about break-even at ${label}`;
  if (netUsd > 0) return `gain ~${dollarsApprox(netUsd)} at ${label}`;
  return `lose ~${dollarsApprox(netUsd)} at ${label}`;
}

export function verdictRangeNote(
  low: number,
  high: number,
  netAtLowUsd: number,
  netAtHighUsd: number,
  grader: GraderId = DEFAULT_GRADER,
): string {
  const lowLabel = mapInternalGrade(low, grader, 0).shortLabel;
  const highLabel = mapInternalGrade(high, grader, 0).shortLabel;
  return verdictRangeNoteFromLabels(lowLabel, highLabel, netAtLowUsd, netAtHighUsd);
}

export function verdictRangeNoteFromLabels(
  lowLabel: string,
  highLabel: string,
  netAtLowUsd: number,
  netAtHighUsd: number,
): string {
  if (lowLabel === highLabel) {
    const one = outcomeAtLabel(lowLabel, netAtLowUsd);
    return one.startsWith("about") ? `About break-even at ${lowLabel}.` : `Could ${one}.`;
  }
  return `Could ${outcomeAtLabel(lowLabel, netAtLowUsd)} or ${outcomeAtLabel(highLabel, netAtHighUsd)}.`;
}

/**
 * Expected graded value is the sum over the predicted two-point distribution:
 *   P(low) = P(high) = confidence / 2
 *   P(raw) = 1 - confidence
 * so EV = confidence * (vLow + vHigh) / 2 + (1 - confidence) * raw.
 * PSA behaviour matches the previous preview formula.
 */
export function expectedGradedValue(input: {
  valueAtLowUsd: number;
  valueAtHighUsd: number;
  rawUsd: number;
  confidence: number;
}): number {
  const midUsd = (input.valueAtLowUsd + input.valueAtHighUsd) / 2;
  return roundMoney(input.confidence * midUsd + (1 - input.confidence) * input.rawUsd);
}

function withheldMoney(
  grader: GraderId,
  values: SampleValues,
  shipping: ShippingConfig,
): Pick<
  VerdictMath,
  | "grader"
  | "gradeLabels"
  | "rawUsd"
  | "valueAtLowUsd"
  | "valueAtHighUsd"
  | "expectedGradedUsd"
  | "expectedUpliftUsd"
  | "feeStatus"
  | "fee"
  | "shipping"
  | "totalCostUsd"
  | "netAtLowUsd"
  | "netAtHighUsd"
  | "expectedNetUsd"
  | "samplePrices"
  | "samplePricesLabel"
  | "disclaimer"
> {
  return {
    grader,
    gradeLabels: { low: "—", high: "—" },
    rawUsd: isUnidentifiedSample(values) ? 0 : values.raw,
    valueAtLowUsd: null,
    valueAtHighUsd: null,
    expectedGradedUsd: null,
    expectedUpliftUsd: null,
    feeStatus: "unverified",
    fee: {
      tier: null,
      exceedsPreviewCaps: false,
      declaredUsd: null,
      feeStatus: "unverified",
    },
    shipping: { estimateUsd: shipping.estimateUsd, label: shipping.label },
    totalCostUsd: null,
    netAtLowUsd: null,
    netAtHighUsd: null,
    expectedNetUsd: null,
    samplePrices: true,
    samplePricesLabel: values.label,
    disclaimer: disclaimerFor(grader),
  };
}

function unidentifiedVerdict(
  grader: GraderId,
  values: SampleValues,
  shipping: ShippingConfig,
  estimate: Pick<GradeEstimate, "grade_range" | "confidence">,
  centering?: CenteringEvidence | null,
): VerdictMath {
  const withheld = withheldMoney(grader, values, shipping);
  const range = estimate.grade_range;
  const gradeLabels =
    range && estimate.confidence != null
      ? {
          low: mapInternalGrade(range.low, grader, estimate.confidence, centering).label,
          high: mapInternalGrade(range.high, grader, estimate.confidence, centering).label,
        }
      : withheld.gradeLabels;
  return {
    kind: "borderline",
    label: "Unidentified card",
    reason: values.label,
    headline: values.label,
    rangeNote: "",
    ...withheld,
    gradeLabels,
    rawUsd: 0,
  };
}

export function computeVerdict(input: {
  estimate: Pick<
    GradeEstimate,
    "grade_range" | "reshoot_required" | "confidence" | "ungradable_risk" | "retake_reasons"
  > & { photo_quality?: GradeEstimate["photo_quality"] };
  values: SampleValues;
  shipping?: ShippingConfig;
  grader?: GraderId;
  centering?: CenteringEvidence | null;
  cardCount?: number;
}): VerdictMath {
  const grader = input.grader ?? DEFAULT_GRADER;
  const shipping = input.shipping ?? shippingFor(grader);
  const range = input.estimate.grade_range;
  const cannotGrade = input.estimate.ungradable_risk?.flagged === true;
  const priced = !isUnidentifiedSample(input.values);
  if (cannotGrade || input.estimate.reshoot_required || !range || input.estimate.confidence == null) {
    const withheld = withheldMoney(grader, input.values, shipping);
    if (cannotGrade) {
      return {
        kind: "cannot_grade",
        label: "Cannot grade",
        reason: CANNOT_GRADE_USER_MESSAGE,
        headline: "Cannot grade",
        rangeNote: "",
        ...withheld,
      };
    }
    return {
      kind: "reshoot",
      label: "Reshoot",
      reason: retakeUserMessage(
        input.estimate.retake_reasons,
        undefined,
        RETAKE_USER_MESSAGE,
        retakeMessageHintsFromPhotoQuality(input.estimate.photo_quality),
      ),
      headline: "Reshoot the photos",
      rangeNote: "",
      ...withheld,
    };
  }
  if (!priced) {
    return unidentifiedVerdict(grader, input.values, shipping, input.estimate, input.centering);
  }
  const low = range.low;
  const high = range.high;
  const confidence = input.estimate.confidence;
  const mappedLow = mapInternalGrade(low, grader, confidence, input.centering);
  const mappedHigh = mapInternalGrade(high, grader, confidence, input.centering);
  const rawUsd = input.values.raw;
  const valueAtLowUsd = valueAtCompanyGrade(mappedLow, input.values);
  const valueAtHighUsd = valueAtCompanyGrade(mappedHigh, input.values);
  const expectedGradedUsd = expectedGradedValue({
    valueAtLowUsd,
    valueAtHighUsd,
    rawUsd,
    confidence,
  });
  const declaredUsd = Math.max(valueAtHighUsd, expectedGradedUsd);
  const picked = pickFeeTier(declaredUsd, grader, { cardCount: input.cardCount });
  const feeStatus = picked.feeStatus;
  const tier = picked.tier;
  const feeUsd = tier?.feeUsd ?? 0;
  const totalCostUsd = feeStatus === "ok" ? roundMoney(feeUsd + shipping.estimateUsd) : 0;
  const expectedUpliftUsd = roundMoney(expectedGradedUsd - rawUsd);
  const netAtLowUsd = roundMoney(valueAtLowUsd - rawUsd - totalCostUsd);
  const netAtHighUsd = roundMoney(valueAtHighUsd - rawUsd - totalCostUsd);
  const expectedNetUsd = roundMoney(expectedGradedUsd - rawUsd - totalCostUsd);

  const headline =
    feeStatus === "ok"
      ? verdictHeadline(expectedNetUsd, feeUsd, shipping.estimateUsd, grader)
      : feesUnverifiedCopy(grader);
  const rangeNote = verdictRangeNoteFromLabels(
    mappedLow.shortLabel,
    mappedHigh.shortLabel,
    netAtLowUsd,
    netAtHighUsd,
  );
  const gradeLabels = { low: mappedLow.label, high: mappedHigh.label };

  const base = {
    grader,
    gradeLabels,
    rawUsd,
    valueAtLowUsd,
    valueAtHighUsd,
    expectedGradedUsd,
    expectedUpliftUsd,
    feeStatus,
    fee: {
      tier,
      exceedsPreviewCaps: picked.exceedsPreviewCaps,
      declaredUsd,
      feeStatus,
    },
    shipping: { estimateUsd: shipping.estimateUsd, label: shipping.label },
    totalCostUsd,
    netAtLowUsd,
    netAtHighUsd,
    expectedNetUsd,
    samplePrices: true as const,
    samplePricesLabel: input.values.label,
    disclaimer: disclaimerFor(grader),
  };

  if (feeStatus !== "ok") {
    return {
      kind: "borderline",
      label: "Borderline",
      reason: feesUnverifiedCopy(grader),
      headline,
      rangeNote,
      ...base,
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
    ...base,
  };
}
