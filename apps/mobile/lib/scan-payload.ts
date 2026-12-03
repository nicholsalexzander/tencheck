import {
  SAMPLE_PRICES_LABEL,
  computeEntitlement,
  computeVerdict,
  disclaimerFor,
  mapPredictedRange,
  requireSampleCard,
  resolveGrader,
  sampleValuesFor,
  uiGrade,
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

function fallbackCard(): SampleValues {
  return sampleValuesFor(requireSampleCard("charizard-base-holo"));
}

export function usableGradeRange(value: unknown): { low: number; high: number } | null {
  const rec = asRecord(value);
  if (!rec) return null;
  if (typeof rec.low !== "number" || typeof rec.high !== "number") return null;
  if (!Number.isFinite(rec.low) || !Number.isFinite(rec.high)) return null;
  return { low: rec.low, high: rec.high };
}

export function normalizeSampleCard(raw: unknown): SampleValues {
  const fallback = fallbackCard();
  const rec = asRecord(raw);
  if (!rec) return fallback;
  return {
    ...fallback,
    cardId: typeof rec.cardId === "string" ? rec.cardId : fallback.cardId,
    cardName: typeof rec.cardName === "string" ? rec.cardName : fallback.cardName,
    set: typeof rec.set === "string" ? rec.set : fallback.set,
    year: num(rec.year, fallback.year),
    category: rec.category === "sports" ? "sports" : fallback.category,
    raw: num(rec.raw, fallback.raw),
    grade9: num(rec.grade9, fallback.grade9),
    grade10: num(rec.grade10, fallback.grade10),
    psa9: num(rec.psa9, fallback.psa9),
    psa10: num(rec.psa10, fallback.psa10),
    cgc9: num(rec.cgc9, fallback.cgc9),
    cgc10: num(rec.cgc10, fallback.cgc10),
    cgcPristine10: num(rec.cgcPristine10, fallback.cgcPristine10),
    sgc9: num(rec.sgc9, fallback.sgc9),
    sgc10: num(rec.sgc10, fallback.sgc10),
    sgcPristine10: num(rec.sgcPristine10, fallback.sgcPristine10),
    sample: true,
    label: SAMPLE_PRICES_LABEL,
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
  const grader = resolveGrader(json.grader, asRecord(json.verdict)?.grader);
  const estimate = normalizeEstimate(json.estimate);
  const card = normalizeSampleCard(json.card);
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
  };
}
