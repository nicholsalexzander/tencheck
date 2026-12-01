import {
  CGC_PERFECT_10_RETIRED,
  CGC_SUBGRADES_OFFERED,
  DISCLAIMER,
  GRADER_IDS,
  GRADER_META,
  SAMPLE_PRICES_LABEL,
  SGC_SUBGRADES_OFFERED,
  compareGraders,
  companyGrade,
  computeVerdict,
  displayValuesFor,
  mapPredictedRange,
  validationFor,
  type CompanyGrade,
  type GraderComparison,
  type GraderId,
  type GradeEstimate,
  type SampleValues,
  type VerdictKind,
  type VerdictMath,
} from "@tencheck/shared";

export type ScanLike = {
  grader: GraderId;
  grade: { low: number | null; high: number | null; confidence: number };
  estimate: Pick<GradeEstimate, "grade_range" | "reshoot_required" | "confidence" | "subgrades" | "limiting_attribute">;
  card: SampleValues;
  verdict: VerdictMath;
  validation?: "validated" | "unvalidated";
  disclaimer?: string;
  sample_prices_label?: string;
};

export type GradeTone = "mint" | "violet" | "coral";

export function gradeTone(low: number | null, high: number | null): GradeTone {
  if (low == null || high == null) return "coral";
  const mid = (low + high) / 2;
  if (mid >= 9) return "mint";
  if (mid <= 7) return "coral";
  return "violet";
}

export function verdictTone(kind: VerdictKind): GradeTone {
  if (kind === "submit") return "mint";
  if (kind === "dont_submit" || kind === "reshoot") return "coral";
  return "violet";
}

export function showAttributeTiles(grader: GraderId): boolean {
  return grader === "PSA";
}

export function companySubgradesOffered(grader: GraderId): boolean {
  if (grader === "CGC") return CGC_SUBGRADES_OFFERED;
  if (grader === "SGC") return SGC_SUBGRADES_OFFERED;
  return GRADER_META[grader].subgradesOffered;
}

function stepLabel(grade: CompanyGrade): string {
  return String(grade.step);
}

export function rangeDisplay(low: CompanyGrade, high: CompanyGrade): string {
  const lo = stepLabel(low);
  const hi = stepLabel(high);
  return lo === hi ? lo : `${lo}–${hi}`;
}

export function scaleNotes(grader: GraderId): string[] {
  const notes: string[] = [];
  if (grader === "PSA") notes.push("PSA has no 9.5. A 10 is Gem Mint.");
  if (grader === "CGC") {
    notes.push("CGC does not publish subgrades.");
    if (CGC_PERFECT_10_RETIRED) notes.push("Perfect 10 is retired.");
    notes.push("10 is Pristine (50/50) or Gem Mint (~55/45).");
  }
  if (grader === "SGC") {
    notes.push("SGC does not publish subgrades.");
    notes.push("9.5 is a real step. 10 is Pristine or Gem.");
  }
  return notes;
}

export type ResultView = {
  grader: GraderId;
  displayName: string;
  range: string;
  rangeCaption: string;
  low: CompanyGrade;
  high: CompanyGrade;
  confidence: number;
  showAttributeTiles: boolean;
  scaleNotes: string[];
  unvalidated: boolean;
  validationLabel: string;
  displayValues: ReturnType<typeof displayValuesFor>;
  verdict: VerdictMath;
  feeLine: string;
  samplePricesLabel: string;
  disclaimer: string;
  pristine: boolean;
};

function feeLine(verdict: VerdictMath): string {
  const tier = verdict.fee.tier;
  if (verdict.feeStatus !== "ok" || !tier) {
    return `${verdict.grader} fees not yet verified`;
  }
  return `$${tier.feeUsd.toFixed(2)} ${verdict.grader} fee + ~$${Math.round(verdict.shipping.estimateUsd)} ship`;
}

export function viewForScan(scan: ScanLike, graderOverride?: GraderId): ResultView {
  const grader = graderOverride ?? scan.grader;
  const mapped = scan.estimate.grade_range
    ? mapPredictedRange(scan.estimate.grade_range, grader, scan.estimate.confidence)
    : null;
  const verdict =
    grader === scan.verdict.grader
      ? scan.verdict
      : computeVerdict({ estimate: scan.estimate, values: scan.card, grader });
  const validation = validationFor(grader);
  const unvalidated = scan.validation === "unvalidated" || validation.validation === "unvalidated";
  return {
    grader,
    displayName: GRADER_META[grader].displayName,
    range: mapped ? rangeDisplay(mapped.low, mapped.high) : "Retake — no grade",
    rangeCaption: mapped ? mapped.high.label : "No grade",
    low: mapped?.low ?? companyGrade(grader, 1),
    high: mapped?.high ?? companyGrade(grader, 1),
    confidence: scan.grade.confidence,
    showAttributeTiles: showAttributeTiles(grader),
    scaleNotes: scaleNotes(grader),
    unvalidated,
    validationLabel: unvalidated ? "unvalidated" : "validated",
    displayValues: displayValuesFor(scan.card, grader),
    verdict,
    feeLine: feeLine(verdict),
    samplePricesLabel: scan.sample_prices_label || SAMPLE_PRICES_LABEL,
    disclaimer: scan.disclaimer || DISCLAIMER,
    pristine: mapped ? mapped.high.tier === "pristine" || mapped.low.tier === "pristine" : false,
  };
}

export function compareView(scan: ScanLike): GraderComparison[] {
  return compareGraders(scan.card, scan.estimate);
}

export const ALL_GRADERS: GraderId[] = [...GRADER_IDS];
