import type { GradeEstimate } from "../grading-schema";
import type { SampleValues } from "../sample-prices";
import { computeVerdict, type VerdictKind, type VerdictMath } from "../verdict";
import { autoSelectableTiers } from "./fees";
import { GRADER_IDS, GRADER_META, type GraderId } from "./ids";

export type GraderComparison = {
  grader: GraderId;
  displayName: string;
  expectedNetUsd: number | null;
  kind: VerdictKind;
  headline: string;
  verdict: VerdictMath;
};

/**
 * Per-company net outcome for a future "which grader is worth it" panel.
 * Companies with no verified auto-pickable fee are excluded entirely.
 * Sorted best-first by expected net vs raw. Ties keep PSA → CGC → SGC order.
 */
export function compareGraders(
  card: SampleValues,
  prediction: Pick<GradeEstimate, "grade_range" | "reshoot_required" | "confidence" | "ungradable_risk">,
): GraderComparison[] {
  const eligible = GRADER_IDS.filter((grader) => autoSelectableTiers(grader).length > 0);
  const rows: GraderComparison[] = eligible.map((grader) => {
    const verdict = computeVerdict({ estimate: prediction, values: card, grader });
    return {
      grader,
      displayName: GRADER_META[grader].displayName,
      expectedNetUsd: verdict.expectedNetUsd,
      kind: verdict.kind,
      headline: verdict.headline,
      verdict,
    };
  });
  return rows.sort((a, b) => {
    const bn = b.expectedNetUsd ?? Number.NEGATIVE_INFINITY;
    const an = a.expectedNetUsd ?? Number.NEGATIVE_INFINITY;
    if (bn !== an) return bn - an;
    return GRADER_IDS.indexOf(a.grader) - GRADER_IDS.indexOf(b.grader);
  });
}
