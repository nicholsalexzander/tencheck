import { describe, expect, it } from "vitest";
import { GRADE_RULES, PREVIEW_GRADE_LABEL, STUB_MODEL_VERSION } from "@tencheck/shared";
import {
  backCenteringDisplayLabel,
  formatCompanyPredictionLine,
  notACardUserMessage,
  previewGradeVisible,
  retakeUserMessage,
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
    expect(
      formatCompanyPredictionLine({
        grader: "PSA",
        engine_status: "stub",
        low: 8,
        high: 9,
        confidence: 0.6,
      }),
    ).toBe("preview 8–9 (60%)");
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

describe("not_a_card retake copy", () => {
  it("shows the JSON user_message, not a hardcoded string", () => {
    const fromJson = GRADE_RULES.retake_rules.find((r) => r.id === "not_a_card")?.user_message;
    expect(fromJson).toBeTruthy();
    expect(notACardUserMessage()).toBe(fromJson);
    expect(retakeUserMessage(["not_a_card"])).toBe(fromJson);
    expect(retakeUserMessage(["not_a_card"])).toMatch(/loose trading card/);
    expect(retakeUserMessage(["not_a_card"])).toMatch(/sleeve/);
    expect(retakeUserMessage(["not_a_card"])).toMatch(/toploader/);
    expect(retakeUserMessage(["not_a_card"])).toMatch(/slab/);
    expect(retakeUserMessage(["not_a_card"])).toMatch(/screen/);
    expect(retakeUserMessage(["not_a_card"])).toMatch(/printout/);
    expect(retakeUserMessage(["not_a_card"])).not.toMatch(/PSA/);
    // blur_global now has its own JSON copy; the caller's fallback is only for unknown reasons.
    expect(retakeUserMessage(["blur_global"], undefined, "Photo quality is not good enough for a grade.")).toMatch(
      /blurry/,
    );
    expect(retakeUserMessage(["unknown_reason"], undefined, "Photo quality is not good enough for a grade.")).toMatch(
      /Photo quality/,
    );
    expect(retakeUserMessage(["precheck_screen"])).toMatch(/screen/i);
    expect(retakeUserMessage(["precheck_holder"])).toMatch(/holder or sleeve/i);
    expect(retakeUserMessage(["precheck_not_card_like"])).toMatch(/trading card/i);
    expect(retakeUserMessage(["precheck_missing"])).toMatch(/check the photo/i);
    expect(retakeUserMessage(["precheck_screen"])).not.toMatch(/PSA/i);
  });
});

describe("visibleCompanyPredictions", () => {
  it("shows only the chosen company even when an old payload has all three", () => {
    const preds = {
      PSA: { grader: "PSA", engine_status: "graded" as const, low: 8, high: 9, confidence: 0.8 },
      CGC: { grader: "CGC", engine_status: "graded" as const, low: 9, high: 9, confidence: 0.9 },
      SGC: { grader: "SGC", engine_status: "graded" as const, low: 9, high: 9.5, confidence: 0.85 },
    };
    const shown = visibleCompanyPredictions(preds, "PSA", false);
    expect(shown.items.map((p) => p.grader)).toEqual(["PSA"]);
    expect(shown.note).toBeNull();
    expect(visibleCompanyPredictions(preds, "CGC").items.map((p) => p.grader)).toEqual(["CGC"]);
  });
});
