import {
  PREVIEW_GRADE_LABEL,
  backCenteringDisplayLabel,
  isSampleGrade,
  notACardUserMessage,
  retakeUserMessage,
} from "@tencheck/shared";

export { backCenteringDisplayLabel, notACardUserMessage, retakeUserMessage };

export type CompanyPredictionLine = {
  grader: string;
  engine_status?: "graded" | "retake" | "cannot_grade" | "stub";
  low?: number | null;
  high?: number | null;
  confidence?: number | null;
};

export function previewGradeVisible(sampleGrade: boolean | undefined, modelVersion: string): boolean {
  return isSampleGrade({ sampleGrade, modelVersion });
}

export function shareCardPreviewLabel(sampleGrade: boolean | undefined): string | null {
  return sampleGrade ? PREVIEW_GRADE_LABEL : null;
}

export function formatCompanyPredictionLine(p: CompanyPredictionLine): string {
  if (p.engine_status === "cannot_grade") return "cannot grade";
  if (p.engine_status === "stub") {
    if (p.low == null || p.high == null) return "preview — sample grade";
    const conf = p.confidence == null ? "—" : `${Math.round(p.confidence * 100)}%`;
    return `preview ${p.low}–${p.high} (${conf})`;
  }
  if (p.engine_status === "retake" || p.low == null || p.high == null) return "retake";
  const conf = p.confidence == null ? "—" : `${Math.round(p.confidence * 100)}%`;
  return `${p.low}–${p.high} (${conf})`;
}

export function visibleCompanyPredictions<T extends CompanyPredictionLine>(
  preds: T[] | Record<string, T> | undefined,
  selectedGrader: string,
  _selectedRetake?: boolean,
): { items: T[]; note: string | null } {
  const list = !preds ? [] : Array.isArray(preds) ? preds : Object.values(preds);
  return {
    items: list.filter((p) => p.grader === selectedGrader),
    note: null,
  };
}
