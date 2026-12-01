import type { GraderId } from "./ids";

/** Official-grade labeled samples scored for this grader. CGC/SGC default to 0. */
export const OFFICIAL_GRADED_SAMPLE_COUNT: Record<GraderId, number> = {
  PSA: 0,
  CGC: 0,
  SGC: 0,
};

/** Existing internal smoke floor before any accuracy rate may be shown. */
export const VALIDATION_MIN_N = 30;

export type GraderValidation = "validated" | "unvalidated";

export type GraderValidationMeta = {
  grader: GraderId;
  officialGradedSampleCount: number;
  minN: number;
  validation: GraderValidation;
};

export function validationFor(grader: GraderId): GraderValidationMeta {
  const officialGradedSampleCount = OFFICIAL_GRADED_SAMPLE_COUNT[grader];
  return {
    grader,
    officialGradedSampleCount,
    minN: VALIDATION_MIN_N,
    validation: officialGradedSampleCount >= VALIDATION_MIN_N ? "validated" : "unvalidated",
  };
}
