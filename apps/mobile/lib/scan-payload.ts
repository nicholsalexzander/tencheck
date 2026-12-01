import { disclaimerFor, mapPredictedRange, resolveGrader } from "@tencheck/shared";
import type { ScanPayload } from "./types";

export function scanPayloadFromApiJson(
  json: Record<string, unknown>,
  preview: boolean,
  uris?: { front?: string | null; back?: string | null },
): ScanPayload {
  const estimate = json.estimate as ScanPayload["estimate"];
  const grader = resolveGrader(json.grader, (json.verdict as ScanPayload["verdict"] | undefined)?.grader);
  const mapped = estimate?.grade_range
    ? mapPredictedRange(estimate.grade_range, grader, estimate.confidence)
    : { low: { label: "—" }, high: { label: "—" } };
  const labels = json.grade_labels as ScanPayload["grade_labels"] | undefined;
  const sampleGrade = json.sample_grade === true;
  return {
    id: String(json.id),
    created_at: typeof json.created_at === "string" ? json.created_at : new Date().toISOString(),
    preview: sampleGrade || preview,
    sample_grade: sampleGrade,
    front_uri: uris?.front ?? null,
    back_uri: uris?.back ?? null,
    grader,
    grade: json.grade as ScanPayload["grade"],
    grade_labels: labels ?? { low: mapped.low.label, high: mapped.high.label },
    limiting_factor: json.limiting_factor as ScanPayload["limiting_factor"],
    photo_quality: (json.photo_quality as string[]) ?? [],
    model_version: String(json.model_version ?? ""),
    cost_usd: Number(json.cost_usd ?? 0),
    estimate,
    card: json.card as ScanPayload["card"],
    verdict: json.verdict as ScanPayload["verdict"],
    share_image_url: String(json.share_image_url ?? ""),
    disclaimer: String(json.disclaimer ?? disclaimerFor(grader)),
    sample_prices_label: String(json.sample_prices_label ?? ""),
    validation: json.validation === "validated" || json.validation === "unvalidated" ? json.validation : undefined,
    official_graded_sample_count:
      typeof json.official_graded_sample_count === "number" ? json.official_graded_sample_count : undefined,
    entitlement: json.entitlement as ScanPayload["entitlement"],
  };
}
