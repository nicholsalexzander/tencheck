import { describe, expect, it } from "vitest";
import { GRADE_RULES, PREVIEW_GRADE_LABEL, STUB_MODEL_VERSION } from "@tencheck/shared";
import {
  backCenteringDisplayLabel,
  formatCompanyPredictionLine,
  previewGradeVisible,
  shareCardPreviewLabel,
  visibleCompanyPredictions,
} from "./scan-result-ui";

describe("previewGradeVisible", () => {
  it("shows the preview banner from sample_grade or the stub model version", () => {
    expect(previewGradeVisible(true, "tencheck-hybrid-v1:x")).toBe(true);
    expect(previewGradeVisible(false, STUB_MODEL_VERSION)).toBe(true);
    expect(previewGradeVisible(false, "tencheck-hybrid-v1:gemini-3.8-flash")).toBe(false);
  });
});

describe("shareCardPreviewLabel", () => {
  it("shows PREVIEW_GRADE_LABEL only when sample_grade is set", () => {
    expect(shareCardPreviewLabel(true)).toBe(PREVIEW_GRADE_LABEL);
    expect(shareCardPreviewLabel(false)).toBeNull();
    expect(shareCardPreviewLabel(undefined)).toBeNull();
  });
});

describe("formatCompanyPredictionLine", () => {
  it("shows an em dash when confidence is missing instead of 0%", () => {
    expect(formatCompanyPredictionLine({ grader: "PSA", low: 8, high: 9 })).toBe("8–9 (—)");
    expect(formatCompanyPredictionLine({ grader: "PSA", low: 8, high: 9, confidence: 0.8 })).toBe("8–9 (80%)");
    expect(formatCompanyPredictionLine({ grader: "PSA", engine_status: "retake" })).toBe("retake");
    expect(formatCompanyPredictionLine({ grader: "CGC", engine_status: "cannot_grade" })).toBe("cannot grade");
  });
});

describe("backCenteringDisplayLabel", () => {
  it("shows the JSON SGC back-centering label only when SGC is selected", () => {
    const fromJson = GRADE_RULES.graders.sgc.back_centering?.display_label;
    expect(fromJson).toBe("SGC back centering: TenCheck interpretation");
    expect(backCenteringDisplayLabel("SGC")).toBe(fromJson);
    expect(backCenteringDisplayLabel("PSA")).toBeNull();
    expect(backCenteringDisplayLabel("CGC")).toBeNull();
  });
});

describe("visibleCompanyPredictions", () => {
  it("hides other graders when the selected grader retakes", () => {
    const preds = {
      PSA: { grader: "PSA", engine_status: "retake" as const },
      CGC: { grader: "CGC", engine_status: "graded" as const, low: 9, high: 9, confidence: 0.9 },
    };
    const hidden = visibleCompanyPredictions(preds, "PSA", true);
    expect(hidden.items.map((p) => p.grader)).toEqual(["PSA"]);
    expect(hidden.note).toMatch(/hidden/i);
    const shown = visibleCompanyPredictions(preds, "PSA", false);
    expect(shown.items).toHaveLength(2);
    expect(shown.note).toBeNull();
  });
});
