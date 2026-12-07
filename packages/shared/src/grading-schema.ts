import { z } from "zod";
import {
  GRADE_SCHEMA_VERSION,
  LEGAL_GRADE_STEPS,
  RUBRIC_DISCLAIMER,
  type LegalGradeStep,
} from "./constants";
import { type GraderId } from "./graders/ids";

export const legalGradeStepSchema = z
  .number()
  .refine((n) => (LEGAL_GRADE_STEPS as readonly number[]).includes(n), {
    message: "Grade must be a legal 1–10 step (no 9.5)",
  });

/** Company-scale steps including CGC/SGC 9.5. PSA still never emits 9.5 from its own engine. */
export const companyGradeStepSchema = z
  .number()
  .refine((n) => n >= 1 && n <= 10 && Math.abs(n * 2 - Math.round(n * 2)) < 1e-9, {
    message: "Grade must be a 0.5 step from 1 to 10",
  });

export type { LegalGradeStep };

export const photoQualityFlagSchema = z.enum([
  "glare",
  "blur",
  "angle",
  "sleeve",
  "missing_back",
]);
export type PhotoQualityFlag = z.infer<typeof photoQualityFlagSchema>;

export const limitingAttributeSchema = z.enum([
  "centering",
  "corners",
  "edges",
  "surface",
  "photo_quality",
  "multiple",
  "unknown",
]);
export type LimitingAttribute = z.infer<typeof limitingAttributeSchema>;

/** Product alias for limiting_attribute. */
export type LimitingFactor = LimitingAttribute;

export const subgradeSchema = z.object({
  score: companyGradeStepSchema,
  low: companyGradeStepSchema,
  high: companyGradeStepSchema,
  confidence: z.number().min(0).max(0.99),
  evidence: z.string(),
});
export type Subgrade = z.infer<typeof subgradeSchema>;

export const subgradesSchema = z.object({
  centering: subgradeSchema,
  corners: subgradeSchema,
  edges: subgradeSchema,
  surface: subgradeSchema,
});
export type Subgrades = z.infer<typeof subgradesSchema>;

export const photoQualityCheckNameSchema = z.enum([
  "blur",
  "glare",
  "angle",
  "crop",
  "occlusion",
  "holder",
  "missing_back",
  "resolution",
  "lighting",
  "multiple_or_slab",
  "alteration_risk",
]);

export const photoQualityCheckSchema = z.object({
  name: photoQualityCheckNameSchema,
  status: z.enum(["pass", "degrade_confidence", "reshoot_required"]),
  reason: z.string().optional(),
});

export const photoQualitySchema = z.object({
  checks: z.array(photoQualityCheckSchema),
  summary: z.string(),
  holder_present: z.boolean().optional(),
  missing_back: z.boolean().optional(),
  capture_guidance: z.array(z.string()).optional(),
  /** Message hints only. Copied from CV; never used as a decision input. */
  holder_signal_count: z.number().optional(),
  quad_fit_residual_px: z.number().optional(),
  max_side_residual_px: z.number().optional(),
});

/**
 * Exact TenCheckGradeEstimateV0 object from docs/grading/rubric-v0.md §8.
 * additionalProperties is false in the JSON Schema; extra product fields
 * (model_version, cost_usd) belong on the scan envelope, not here.
 */
export const gradeEstimateSchema = z
  .object({
    schema_version: z.literal(GRADE_SCHEMA_VERSION),
    disclaimer: z.literal(RUBRIC_DISCLAIMER),
    card_identification: z
      .object({
        category: z.string().nullable(),
        notes: z.string(),
      })
      .optional(),
    photo_quality: photoQualitySchema,
    centering_measurements: z
      .object({
        front_lr: z.string().nullable(),
        front_tb: z.string().nullable(),
        front_worse: z.string().nullable(),
        back_lr: z.string().nullable(),
        back_tb: z.string().nullable(),
        back_worse: z.string().nullable(),
        measurable: z.boolean(),
        notes: z.string(),
      })
      .optional(),
    subgrades: subgradesSchema.optional(),
    limiting_attribute: limitingAttributeSchema,
    grade_range: z
      .object({
        low: companyGradeStepSchema,
        high: companyGradeStepSchema,
      })
      .optional(),
    most_likely: companyGradeStepSchema.optional(),
    confidence: z.number().min(0).max(0.99).optional(),
    possible_qualifiers: z
      .array(
        z.object({
          code: z.enum(["MK", "MC", "OC", "ST", "PD", "OF"]),
          likelihood: z.enum(["possible", "likely"]),
          evidence: z.string(),
        }),
      )
      .optional(),
    ungradable_risk: z
      .object({
        flagged: z.boolean(),
        suspected: z.array(
          z.enum(["N1", "N2", "N3", "N4", "N5", "N6", "N7", "N8", "N9", "unknown"]),
        ),
        evidence: z.string(),
      })
      .optional(),
    reshoot_required: z.boolean(),
    evidence_summary: z.string().optional(),
    retake_reasons: z.array(z.string()).optional(),
    limiting_factors: z.array(z.string()).optional(),
    company_predictions: z
      .record(
        z.string(),
        z.object({
          grader: z.enum(["PSA", "CGC", "SGC"]),
          engine_status: z.enum(["graded", "retake", "cannot_grade", "stub"]),
          low: z.number().optional(),
          high: z.number().optional(),
          confidence: z.number().min(0).max(0.99).optional(),
          confidence_label: z.enum(["high", "medium", "low"]).optional(),
          label: z.string().optional(),
          label_low: z.string().optional(),
          label_high: z.string().optional(),
          point_grade: z.number().optional(),
          tier_low: z.enum(["standard", "pristine"]).optional(),
          tier_high: z.enum(["standard", "pristine"]).optional(),
          limiting_attribute: limitingAttributeSchema,
          limiting_factors: z.array(z.string()),
          status: z.enum(["published", "assumption", "mixed"]),
          reasons: z.array(z.string()).optional(),
          qualifiers: z.array(z.string()).optional(),
          caps: z.record(z.string(), z.number()).optional(),
          binding: z.array(z.string()).optional(),
          validated: z.boolean().optional(),
        }),
      )
      .optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.grade_range && value.grade_range.low > value.grade_range.high) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "grade_range.low must be <= grade_range.high",
        path: ["grade_range", "low"],
      });
    }
    const missingBack =
      value.photo_quality.missing_back === true ||
      value.photo_quality.checks.some(
        (c) => c.name === "missing_back" && c.status !== "pass",
      );
    if (
      missingBack &&
      value.grade_range &&
      (value.grade_range.high >= 10 || value.grade_range.low >= 10)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "A 10 is never predicted without a back photo",
        path: ["grade_range"],
      });
    }
  });

export type GradeEstimate = z.infer<typeof gradeEstimateSchema>;

export function parseGradeEstimate(input: unknown): GradeEstimate {
  return gradeEstimateSchema.parse(input);
}

export function isLegalGradeStep(n: number): boolean {
  return (LEGAL_GRADE_STEPS as readonly number[]).includes(n);
}

export function snapToLegalStep(n: number): number {
  let best: number = LEGAL_GRADE_STEPS[0];
  let dist = Math.abs(n - best);
  for (const step of LEGAL_GRADE_STEPS) {
    const d = Math.abs(n - step);
    if (d < dist) {
      best = step;
      dist = d;
    }
  }
  return best;
}

export function floorToWhole(step: number): number {
  if (step >= 10) return 10;
  if (step >= 9) return 9;
  return Math.floor(step);
}

const CHECK_TO_FLAG: Record<string, PhotoQualityFlag | undefined> = {
  glare: "glare",
  blur: "blur",
  angle: "angle",
  holder: "sleeve",
  missing_back: "missing_back",
};

/** Product UI flag list derived from rubric photo_quality.checks. */
export function photoQualityFlags(estimate: GradeEstimate): PhotoQualityFlag[] {
  const flags: PhotoQualityFlag[] = [];
  for (const check of estimate.photo_quality.checks) {
    if (check.status === "pass") continue;
    const flag = CHECK_TO_FLAG[check.name];
    if (flag && !flags.includes(flag)) flags.push(flag);
  }
  return flags;
}

/**
 * Old scans stored predictions for PSA, CGC and SGC. New scans store one.
 * Keep only the chosen company's row so clients never render three scores.
 */
export function companyPredictionsFor(
  preds: GradeEstimate["company_predictions"] | undefined,
  grader: GraderId,
): GradeEstimate["company_predictions"] | undefined {
  if (!preds) return undefined;
  const selected = preds[grader];
  return selected ? { [grader]: selected } : undefined;
}

export type UiGrade = {
  low: number | null;
  high: number | null;
  confidence: number | null;
  /** True when the selected company's prediction is missing — not a retake. */
  unavailable?: boolean;
  /** True when the score came from the stub/preview path, never a real engine grade. */
  preview?: boolean;
};

/** Product UI grade from the selected company's prediction. Never the generic range. */
export function uiGrade(estimate: GradeEstimate, grader: GraderId): UiGrade {
  if (estimate.reshoot_required || estimate.ungradable_risk?.flagged) {
    return { low: null, high: null, confidence: null };
  }
  const pred = estimate.company_predictions?.[grader];
  if (!pred) {
    return { low: null, high: null, confidence: null, unavailable: true };
  }
  if (pred.engine_status === "stub") {
    if (pred.low == null || pred.high == null) {
      return { low: null, high: null, confidence: null, preview: true };
    }
    return {
      low: pred.low,
      high: pred.high,
      confidence: pred.confidence ?? null,
      preview: true,
    };
  }
  if (pred.engine_status === "graded" && pred.low != null && pred.high != null) {
    return { low: pred.low, high: pred.high, confidence: pred.confidence ?? null };
  }
  return { low: null, high: null, confidence: null };
}

export function subgradeNote(sub: Subgrade): string {
  return sub.evidence;
}
