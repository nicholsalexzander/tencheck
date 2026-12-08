export const APP_NAME = "TenCheck";
export const APP_VERSION = "0.1.0";

/** Preview free-to-paid window: first scan_started → sandbox_purchase_completed. */
export const FREE_TO_PAID_WINDOW_DAYS = 35;

/** User-facing disclaimer. Required on results and share cards. */
export const DISCLAIMER =
  "Not a PSA, CGC or SGC grade. Not affiliated with PSA/Collectors, CGC or SGC.";

/** Rubric-v0 disclaimer string, stored on the estimate for schema alignment. */
export const RUBRIC_DISCLAIMER =
  "Estimate only. Not a PSA grade and not affiliated with PSA. Output is a range with a confidence, never a guaranteed grade.";

export const SAMPLE_PRICES_LABEL = "Sample prices, not live market data";

export const MOCK_PAYMENTS_LABEL = "Preview mode, no real charge";

/** Shown whenever the on-device stub grader runs instead of a live API. */
export const PREVIEW_GRADE_LABEL = "Preview mode: sample grade, not a real AI grade";

/** Honest empty state when the selected company's prediction is missing. */
export const GRADE_UNAVAILABLE_LABEL = "Grade unavailable";

/** Photo-quality retake — not a grade. Distinct from cannot_grade copy. */
export const RETAKE_USER_MESSAGE =
  "Photo quality is not good enough for a grade. Recapture using the on-screen guides, then run it again.";

/** Suspected alteration — not a photo-quality retake, and not a grade. */
export const CANNOT_GRADE_USER_MESSAGE =
  "Cannot grade: suspected alteration. This is not a photo-quality issue — no grade will be issued.";

/** Production fail-closed when GEMINI_API_KEY is unset. */
export const GRADING_UNAVAILABLE_MESSAGE = "Grading unavailable: GEMINI_API_KEY is not set.";

export const FREE_SCAN_LIMIT = 3;

export const PLANS = {
  monthly: { id: "monthly" as const, priceUsd: 9.99, label: "$9.99/month" },
  annual: { id: "annual" as const, priceUsd: 79, label: "$79/year" },
};

export const ANNUAL_SAVINGS_USD = Math.round((PLANS.monthly.priceUsd * 12 - PLANS.annual.priceUsd) * 100) / 100;
export const ANNUAL_SAVINGS_PERCENT = Math.round(
  (1 - PLANS.annual.priceUsd / (PLANS.monthly.priceUsd * 12)) * 100,
);

export const STUB_MODEL_VERSION = "tencheck-stub-v0";

/** True when the grade came from the tencheck-stub-v0 provider, not a live model. */
export function isSampleGrade(input: {
  providerId?: string | null;
  modelVersion?: string | null;
  sampleGrade?: boolean | null;
}): boolean {
  if (input.sampleGrade === true) return true;
  if (input.providerId === "stub") return true;
  const version = input.modelVersion ?? "";
  return version === STUB_MODEL_VERSION || version.startsWith(`${STUB_MODEL_VERSION}:`);
}
export const VISION_MODEL_VERSION = "tencheck-vision-v0";
export const HYBRID_MODEL_VERSION = "tencheck-hybrid-v1";
/**
 * `model_version` suffix when hybrid never called Gemini (CV precheck retake,
 * missing face, etc.). Never a Gemini model id.
 */
export const HYBRID_PRECHECK_MODEL = "precheck";
export const BACKUP_MODEL_NOTE = "Graded by backup model";
/** Verified 2026-12-03 from https://ai.google.dev/gemini-api/docs/models — Gemini 3.6 Flash. Override with GEMINI_MODEL. */
export const DEFAULT_GEMINI_MODEL = "gemini-3.6-flash";
/**
 * Same-family Flash sibling of {@link DEFAULT_GEMINI_MODEL}, used once if the
 * primary is overloaded. Same Gemini API `generativelanguage` v1beta
 * `generateContent` endpoint, image inputs, and structured output. Free-tier
 * Standard pricing. Verified 2026-12-01 from
 * https://ai.google.dev/gemini-api/docs/models and
 * https://ai.google.dev/gemini-api/docs/pricing.
 * Override with GEMINI_FALLBACK_MODEL; an empty value skips the fallback.
 */
export const DEFAULT_GEMINI_FALLBACK_MODEL = "gemini-3.8-flash";
export const GRADE_SCHEMA_VERSION = "tencheck-grade-v0" as const;

export function hybridModelId(modelVersion: string | null | undefined): string | null {
  const version = (modelVersion ?? "").trim();
  const prefix = `${HYBRID_MODEL_VERSION}:`;
  if (!version.startsWith(prefix)) return null;
  const id = version.slice(prefix.length).trim();
  return id.length ? id : null;
}

export function hybridModelVersion(modelId: string): string {
  return `${HYBRID_MODEL_VERSION}:${modelId}`;
}

export type GradingModelLabel = {
  modelId: string | null;
  showLabel: boolean;
  backup: boolean;
  note: string | null;
};

/** UI label for which model graded. Precheck / stub / missing → no label. */
export function gradingModelLabel(
  modelVersion: string | null | undefined,
  primary: string = DEFAULT_GEMINI_MODEL,
): GradingModelLabel {
  const modelId = hybridModelId(modelVersion);
  if (!modelId || modelId === HYBRID_PRECHECK_MODEL) {
    return { modelId: null, showLabel: false, backup: false, note: null };
  }
  const backup = modelId !== primary;
  return {
    modelId,
    showLabel: true,
    backup,
    note: backup ? BACKUP_MODEL_NOTE : null,
  };
}

export const LEGAL_GRADE_STEPS = [
  1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 10,
] as const;

export type LegalGradeStep = (typeof LEGAL_GRADE_STEPS)[number];
