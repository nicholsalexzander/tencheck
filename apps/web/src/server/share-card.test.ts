import { describe, expect, it } from "vitest";
import {
  BACKUP_MODEL_NOTE,
  DEFAULT_GEMINI_FALLBACK_MODEL,
  DEFAULT_GEMINI_MODEL,
  GRADE_RULES,
  HYBRID_PRECHECK_MODEL,
  hybridModelVersion,
} from "@tencheck/shared";
import { shareCardCopy, type ShareCardInput } from "./share-card";

const fromJson = GRADE_RULES.graders.sgc.back_centering?.display_label;

function input(grader: string): ShareCardInput {
  return {
    cardName: "Ember Drake",
    setLine: "2026 · Origin Set",
    grader,
    grade: { low: 9.5, high: 10, confidence: 0.82 },
    values: { raw: 64, grade9: 151, grade10: 333 },
    verdict: { kind: "submit", label: "Submit to SGC", expectedNetUsd: 40 },
  };
}

describe("share card copy", () => {
  it("shows the JSON SGC back-centering label on an SGC share image", () => {
    expect(fromJson).toBe("SGC back centering: TenCheck interpretation");
    const copy = shareCardCopy(input("SGC"));
    expect(copy.backCenteringNote).toBe(fromJson);
    expect(copy.range).toBe("9.5–10");
    expect(copy.graderLine).toBe("SGC rules");
  });

  it("labels a defaulted PSA scan and a stub preview, not a real grade", () => {
    const copy = shareCardCopy({
      ...input("PSA"),
      graderDefaulted: true,
      sampleGrade: true,
      grade: { low: 8, high: 9, confidence: 0.6, preview: true },
    });
    expect(copy.graderLine).toBe("PSA rules (default)");
    expect(copy.previewLabel).toMatch(/Preview mode/);
    expect(copy.range).toBe("8–9");
  });

  it("shows Grade unavailable when the selected prediction is missing", () => {
    const copy = shareCardCopy({
      ...input("CGC"),
      grade: { low: null, high: null, confidence: null, unavailable: true },
    });
    expect(copy.range).toBe("Grade unavailable");
    expect(copy.graderLine).toBe("CGC rules");
  });

  it("omits the back-centering label for PSA and CGC share images", () => {
    expect(shareCardCopy(input("PSA")).backCenteringNote).toBeNull();
    expect(shareCardCopy(input("CGC")).backCenteringNote).toBeNull();
  });

  it("shows the primary model id without a backup note", () => {
    const copy = shareCardCopy({
      ...input("PSA"),
      modelVersion: hybridModelVersion(DEFAULT_GEMINI_MODEL),
    });
    expect(copy.modelLine).toBe(DEFAULT_GEMINI_MODEL);
    expect(copy.modelLine).not.toMatch(/backup/i);
  });

  it("labels a fallback grade as graded by the backup model", () => {
    const copy = shareCardCopy({
      ...input("PSA"),
      modelVersion: hybridModelVersion(DEFAULT_GEMINI_FALLBACK_MODEL),
    });
    expect(copy.modelLine).toBe(`${DEFAULT_GEMINI_FALLBACK_MODEL} · ${BACKUP_MODEL_NOTE}`);
  });

  it("omits the model line for precheck results that never called Gemini", () => {
    const copy = shareCardCopy({
      ...input("PSA"),
      modelVersion: hybridModelVersion(HYBRID_PRECHECK_MODEL),
    });
    expect(copy.modelLine).toBeNull();
  });
});
