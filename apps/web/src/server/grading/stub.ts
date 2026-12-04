import {
  GRADE_RULES,
  STUB_MODEL_VERSION,
  cvPrechecks,
  estimateFromEngine,
  evaluateFindings,
  firstFailingReason,
  gradeWithStub,
  requireGrader,
  type GradeFindings,
  type PhotoQualityImage,
} from "@tencheck/shared";
import { inspectCardImageSafe, visionPrecheckBlock } from "./cv/card-vision";
import type { GradeInput, GradeOutput, GradingProvider } from "./provider";
import { emptyVisionFindings, findingsFromVision } from "./vision-findings";

/**
 * Preview stub. Same flow as hybrid: CV pre-checks first, then the stub
 * stand-in for Gemini, then identity and photo-quality.
 */
export class StubGradingProvider implements GradingProvider {
  readonly id = "stub" as const;

  async grade(input: GradeInput): Promise<GradeOutput> {
    const front = inspectCardImageSafe(input.front, "front");
    const back = input.back ? inspectCardImageSafe(input.back, "back") : null;
    const photos: PhotoQualityImage[] = [front.photo];
    if (back) photos.push(back.photo);

    const precheck = visionPrecheckBlock(front, back);
    const preReason = firstFailingReason(precheck, { cv_prechecks: cvPrechecks() });
    if (preReason) {
      const findings: GradeFindings = front.ok
        ? { ...findingsFromVision(front, back?.ok ? back : null, input.cardCategory, precheck), photo_quality: photos }
        : emptyVisionFindings(photos, input.cardCategory, precheck);
      const grader = requireGrader(input.grader, "StubGradingProvider");
      const result = evaluateFindings(findings, GRADE_RULES, [], grader);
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
