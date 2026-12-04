import {
  computeEntitlement,
  computeVerdict,
  disclaimerFor,
  gradingModelLabel,
  identifiedSampleCard,
  mapPredictedRange,
  DEFAULT_GRADER,
  tryParseGraderId,
  sampleValuesFor,
  uiGrade,
  unidentifiedSampleValues,
  type GradeEstimate,
  type SampleValues,
  type VerdictMath,
} from "@tencheck/shared";
import type { ScanPayload } from "./types";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function num(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function usableGradeRange(value: unknown): { low: number; high: number } | null {
  const rec = asRecord(value);
  if (!rec) return null;
  if (typeof rec.low !== "number" || typeof rec.high !== "number") return null;
  if (!Number.isFinite(rec.low) || !Number.isFinite(rec.high)) return null;
  return { low: rec.low, high: rec.high };
}

export function normalizeSampleCard(
  raw: unknown,
  identification?: { notes?: string; category?: string | null } | null,
): SampleValues {
  const rec = asRecord(raw);
  const cardId = typeof rec?.cardId === "string" ? rec.cardId : undefined;
  const identified = identifiedSampleCard({ cardId, identification });
  if (identified) return sampleValuesFor(identified);

  const base = unidentifiedSampleValues();
  if (!rec) return base;
  const cardName = typeof rec.cardName === "string" ? rec.cardName.trim() : "";
  if (!cardName) return base;
  return {
    ...base,
    cardName,
    set: typeof rec.set === "string" ? rec.set : "",
    year: num(rec.year, 0),
    category: rec.category === "sports" ? "sports" : rec.category === "pokemon" ? "pokemon" : base.category,
  };
}

export function normalizeEstimate(raw: unknown): GradeEstimate {
  const rec = asRecord(raw) ?? {};
  const range = usableGradeRange(rec.grade_range);
  const estimate = {
    ...(rec as unknown as GradeEstimate),
    reshoot_required: rec.reshoot_required === true,
    grade_range: range ?? undefined,
  };
  return estimate;
}

export function normalizeVerdict(
  raw: unknown,
  estimate: GradeEstimate,
  card: SampleValues,
  grader: ScanPayload["grader"],
): VerdictMath {
  const rec = asRecord(raw);
  if (rec && typeof rec.kind === "string" && typeof rec.label === "string") {
    return rec as unknown as VerdictMath;
  }
  return computeVerdict({ estimate, values: card, grader });
}

export function scanPayloadFromApiJson(
  json: Record<string, unknown>,
  preview: boolean,
  uris?: { front?: string | null; back?: string | null },
): ScanPayload {
  const storedGrader = tryParseGraderId(json.grader);
  const verdictGrader = tryParseGraderId(asRecord(json.verdict)?.grader);
  const grader = storedGrader ?? verdictGrader ?? DEFAULT_GRADER;
  const graderDefaulted = json.grader_defaulted === true || !storedGrader;
  const graderSource =
    json.grader_source === "request" ||
    json.grader_source === "user_default" ||
    json.grader_source === "legacy_default_psa"
      ? json.grader_source
      : storedGrader
        ? "request"
        : "legacy_default_psa";
  const estimate = normalizeEstimate(json.estimate);
  const identification = asRecord(estimate.card_identification) as
    | { notes?: string; category?: string | null }
    | null;
  const card = normalizeSampleCard(json.card, identification);
  const range = usableGradeRange(estimate.grade_range);
  let mapped = { low: { label: "—" }, high: { label: "—" } };
  if (range && !estimate.reshoot_required) {
    mapped = mapPredictedRange(range, grader, typeof estimate.confidence === "number" ? estimate.confidence : 0);
  }
  const labels = asRecord(json.grade_labels) as ScanPayload["grade_labels"] | null;
  const sampleGrade = json.sample_grade === true;
  const verdict = normalizeVerdict(json.verdict, estimate, card, grader);
  const gradeRec = asRecord(json.grade);
  const grade = gradeRec
    ? {
        low: typeof gradeRec.low === "number" ? gradeRec.low : null,
        high: typeof gradeRec.high === "number" ? gradeRec.high : null,
        confidence: typeof gradeRec.confidence === "number" ? gradeRec.confidence : null,
        unavailable: gradeRec.unavailable === true,
        preview: gradeRec.preview === true,
      }
    : uiGrade(estimate, grader);
  const entitlementRec = asRecord(json.entitlement);
  const entitlement = entitlementRec
    ? (entitlementRec as ScanPayload["entitlement"])
    : computeEntitlement({ completedScanCount: 0, plan: "free" });
  return {
    id: String(json.id ?? ""),
    created_at: typeof json.created_at === "string" ? json.created_at : new Date().toISOString(),
    preview: sampleGrade || preview,
    sample_grade: sampleGrade,
    front_uri: uris?.front ?? null,
    back_uri: uris?.back ?? null,
    grader,
    grader_defaulted: graderDefaulted,
    grader_source: graderSource,
    grade,
    grade_labels: labels ?? { low: mapped.low.label, high: mapped.high.label },
    limiting_factor: (json.limiting_factor as ScanPayload["limiting_factor"]) ?? estimate.limiting_attribute,
    photo_quality: Array.isArray(json.photo_quality) ? (json.photo_quality as string[]) : [],
    model_version: String(json.model_version ?? ""),
    cost_usd: num(json.cost_usd, 0),
    estimate,
    card,
    verdict,
    share_image_url: String(json.share_image_url ?? ""),
    disclaimer: String(json.disclaimer ?? disclaimerFor(grader)),
    sample_prices_label: String(json.sample_prices_label ?? card.label),
    validation: json.validation === "validated" || json.validation === "unvalidated" ? json.validation : undefined,
    official_graded_sample_count:
      typeof json.official_graded_sample_count === "number" ? json.official_graded_sample_count : undefined,
    entitlement,
    grading_model:
      json.grading_model === null
        ? null
        : typeof json.grading_model === "string"
          ? json.grading_model
          : gradingModelLabel(String(json.model_version ?? "")).modelId,
    graded_by_backup:
      json.graded_by_backup === true
        ? true
        : json.graded_by_backup === false
          ? false
          : gradingModelLabel(String(json.model_version ?? "")).backup,
  };
}
