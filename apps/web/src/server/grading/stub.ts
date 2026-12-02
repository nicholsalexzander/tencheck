import {
  GRADE_RULES,
  STUB_MODEL_VERSION,
  cvPrechecks,
  estimateFromEngine,
  evaluateFindings,
  gradeWithStub,
  type CvPrechecks,
  type GradeFindings,
  type PhotoQualityImage,
} from "@tencheck/shared";
import { inspectCardImageSafe, visionCvPrecheckReasons, visionShapeFailed } from "./cv/card-vision";
import type { GradeInput, GradeOutput, GradingProvider } from "./provider";
import { emptyVisionFindings, findingsFromVision } from "./vision-findings";

export type StubGradingOptions = {
  cvPrechecks?: CvPrechecks;
};

/**
 * Preview stub. Runs the same CV shape gates and cv_prechecks as hybrid first
 * so a non-card never receives a sample grade.
 */
export class StubGradingProvider implements GradingProvider {
  readonly id = "stub" as const;

  constructor(private readonly opts: StubGradingOptions = {}) {}

  async grade(input: GradeInput): Promise<GradeOutput> {
    const front = inspectCardImageSafe(input.front, "front");
    const back = input.back ? inspectCardImageSafe(input.back, "back") : null;
    const photos: PhotoQualityImage[] = [front.photo];
    if (back) photos.push(back.photo);

    const precheckCfg = this.opts.cvPrechecks ?? cvPrechecks();
    const precheckReasons = visionShapeFailed(front) || (back != null && visionShapeFailed(back))
      ? []
      : visionCvPrecheckReasons(front, back, precheckCfg);

    if (visionShapeFailed(front) || (back != null && visionShapeFailed(back)) || precheckReasons.length) {
      const findings: GradeFindings = front.ok
        ? { ...findingsFromVision(front, back?.ok ? back : null, input.cardCategory), photo_quality: photos }
        : emptyVisionFindings(photos, input.cardCategory);
      const grader = input.grader ?? "PSA";
      const result = evaluateFindings(findings, GRADE_RULES, precheckReasons, grader);
      const estimate = estimateFromEngine({
        findings,
        result,
        grader,
        cardName: input.cardName,
        cardCategory: input.cardCategory,
      });
      return {
        estimate,
        modelVersion: STUB_MODEL_VERSION,
        costUsd: 0,
        sampleGrade: false,
      };
    }

    return gradeWithStub({
      front: input.front,
      back: input.back,
      cardCategory: input.cardCategory,
      cardName: input.cardName,
      grader: input.grader,
    });
  }
}
