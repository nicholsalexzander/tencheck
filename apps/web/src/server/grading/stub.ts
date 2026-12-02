import {
  GRADE_RULES,
  STUB_MODEL_VERSION,
  estimateFromEngine,
  evaluateFindings,
  gradeWithStub,
  type GradeFindings,
  type PhotoQualityImage,
} from "@tencheck/shared";
import { inspectCardImageSafe, visionShapeFailed } from "./cv/card-vision";
import type { GradeInput, GradeOutput, GradingProvider } from "./provider";
import { emptyVisionFindings, findingsFromVision } from "./vision-findings";

/**
 * Preview stub. Runs the same CV shape gates as hybrid first so a non-card
 * never receives a sample grade.
 */
export class StubGradingProvider implements GradingProvider {
  readonly id = "stub" as const;

  async grade(input: GradeInput): Promise<GradeOutput> {
    const front = inspectCardImageSafe(input.front, "front");
    const back = input.back ? inspectCardImageSafe(input.back, "back") : null;
    const photos: PhotoQualityImage[] = [front.photo];
    if (back) photos.push(back.photo);

    if (visionShapeFailed(front) || (back != null && visionShapeFailed(back))) {
      const findings: GradeFindings = front.ok
        ? { ...findingsFromVision(front, back?.ok ? back : null, input.cardCategory), photo_quality: photos }
        : emptyVisionFindings(photos, input.cardCategory);
      const grader = input.grader ?? "PSA";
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
