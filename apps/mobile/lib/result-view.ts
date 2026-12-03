import {
  BACKUP_MODEL_NOTE,
  CGC_PERFECT_10_RETIRED,
  CGC_SUBGRADES_OFFERED,
  DISCLAIMER,
  GRADER_IDS,
  GRADER_META,
  HYBRID_PRECHECK_MODEL,
  SAMPLE_PRICES_LABEL,
  SGC_SUBGRADES_OFFERED,
  UNIDENTIFIED_CARD_NAME,
  gradingModelLabel,
  hasSamplePrices,
  unidentifiedSampleValues,
  backCenteringDisplayLabel,
  compareGraders,
  computeVerdict,
  retakeUserMessage,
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

type ScanEstimateFields = Pick<
  GradeEstimate,
  | "grade_range"
  | "reshoot_required"
  | "confidence"
  | "subgrades"
  | "limiting_attribute"
  | "ungradable_risk"
  | "retake_reasons"
>;

export type ScanLike = {
  grader: GraderId;
  grade?: { low: number | null; high: number | null; confidence: number | null } | null;
  estimate?: Partial<ScanEstimateFields> | null;
  card?: SampleValues | null;
  verdict?: VerdictMath | null;
  validation?: "validated" | "unvalidated";
  disclaimer?: string;
  sample_prices_label?: string;
  model_version?: string;
  grading_model?: string | null;
  graded_by_backup?: boolean;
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
  if (kind === "dont_submit" || kind === "reshoot" || kind === "cannot_grade") return "coral";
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
  const backLabel = backCenteringDisplayLabel(grader);
  if (backLabel) notes.push(backLabel);
  return notes;
}

export type ResultView = {
  grader: GraderId;
  displayName: string;
  range: string;
  rangeCaption: string;
  low: CompanyGrade | null;
  high: CompanyGrade | null;
  confidence: number | null;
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
  hasSamplePrices: boolean;
  cardName: string;
  gradingModel: string | null;
  gradedByBackup: boolean;
  backupModelNote: string | null;
};

function feeLine(verdict: VerdictMath): string {
  if (verdict.kind === "reshoot" || verdict.kind === "cannot_grade") return "";
  const tier = verdict.fee.tier;
  if (verdict.feeStatus !== "ok" || !tier) {
    return `${verdict.grader} fees not yet verified`;
  }
  return `$${tier.feeUsd.toFixed(2)} ${verdict.grader} fee + ~$${Math.round(verdict.shipping.estimateUsd)} ship`;
}

function emptyCard(): SampleValues {
  return unidentifiedSampleValues();
}

function rangeOrNull(estimate: ScanLike["estimate"]): { low: number; high: number } | null {
  const range = estimate?.grade_range;
  if (!range) return null;
  if (typeof range.low !== "number" || typeof range.high !== "number") return null;
  if (!Number.isFinite(range.low) || !Number.isFinite(range.high)) return null;
  return { low: range.low, high: range.high };
}

function safeEstimate(
  scan: ScanLike,
): Pick<GradeEstimate, "grade_range" | "reshoot_required" | "confidence" | "ungradable_risk" | "retake_reasons"> {
  const estimate = scan.estimate ?? { reshoot_required: true };
  const range = rangeOrNull(estimate);
  const confidence =
    typeof estimate.confidence === "number" && Number.isFinite(estimate.confidence)
      ? estimate.confidence
      : undefined;
  return {
    grade_range: range ?? undefined,
    confidence,
    ungradable_risk: estimate.ungradable_risk,
    retake_reasons: estimate.retake_reasons,
    reshoot_required:
      estimate.reshoot_required === true || (!range && estimate.ungradable_risk?.flagged !== true),
  };
}

export function viewForScan(scan: ScanLike, graderOverride?: GraderId): ResultView {
  const grader = graderOverride ?? scan.grader ?? "PSA";
  const estimate = safeEstimate(scan);
  const card = scan.card ?? emptyCard();
  const cannotGrade =
    scan.verdict?.kind === "cannot_grade" || estimate.ungradable_risk?.flagged === true;
  const range = rangeOrNull(estimate);
  const mapped =
    range && !estimate.reshoot_required && !cannotGrade
      ? mapPredictedRange(range, grader, estimate.confidence ?? 0)
      : null;
  const verdict =
    scan.verdict && typeof scan.verdict.kind === "string" && grader === scan.verdict.grader
      ? scan.verdict
      : computeVerdict({ estimate, values: card, grader });
  const validation = validationFor(grader);
  const unvalidated = scan.validation === "unvalidated" || validation.validation === "unvalidated";
  const priced = hasSamplePrices(card.cardId);
  const derived = gradingModelLabel(scan.model_version);
  const explicitModel =
    typeof scan.grading_model === "string" && scan.grading_model.trim()
      ? scan.grading_model.trim()
      : derived.modelId;
  const hideModel = !explicitModel || explicitModel === HYBRID_PRECHECK_MODEL;
  const gradedByBackup = hideModel ? false : scan.graded_by_backup === true || derived.backup;
  return {
    grader,
    displayName: GRADER_META[grader].displayName,
    range: mapped
      ? rangeDisplay(mapped.low, mapped.high)
      : cannotGrade
        ? "Cannot grade"
        : "Retake — no grade",
    rangeCaption: mapped
      ? mapped.high.label
      : cannotGrade
        ? "Cannot grade — suspected alteration"
        : retakeUserMessage(estimate.retake_reasons, undefined, "No grade"),
    low: mapped?.low ?? null,
    high: mapped?.high ?? null,
    confidence: mapped ? (scan.grade?.confidence ?? null) : null,
    showAttributeTiles: showAttributeTiles(grader),
    scaleNotes: scaleNotes(grader),
    unvalidated,
    validationLabel: unvalidated ? "unvalidated" : "validated",
    displayValues: displayValuesFor(card, grader),
    verdict,
    feeLine: priced ? feeLine(verdict) : "",
    samplePricesLabel: priced ? scan.sample_prices_label || SAMPLE_PRICES_LABEL : card.label,
    disclaimer: scan.disclaimer || DISCLAIMER,
    pristine: mapped ? mapped.high.tier === "pristine" || mapped.low.tier === "pristine" : false,
    hasSamplePrices: priced,
    cardName: card.cardName || UNIDENTIFIED_CARD_NAME,
    gradingModel: hideModel ? null : explicitModel,
    gradedByBackup,
    backupModelNote: gradedByBackup ? BACKUP_MODEL_NOTE : null,
  };
}

export function shareResultMessage(
  view: Pick<ResultView, "range" | "grader" | "samplePricesLabel" | "disclaimer">,
  cardName: string,
): string {
  const base = `TenCheck predicted ${view.range} (${view.grader}) for ${cardName}. ${view.samplePricesLabel}. ${view.disclaimer}`;
  const note = backCenteringDisplayLabel(view.grader);
  return note ? `${base} ${note}` : base;
}

export function compareView(scan: ScanLike): GraderComparison[] {
  const card = scan.card ?? emptyCard();
  return compareGraders(card, safeEstimate(scan));
}

export const ALL_GRADERS: GraderId[] = [...GRADER_IDS];
