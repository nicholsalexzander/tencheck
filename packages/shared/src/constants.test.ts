import { describe, expect, it } from "vitest";
import {
  BACKUP_MODEL_NOTE,
  DEFAULT_GEMINI_FALLBACK_MODEL,
  DEFAULT_GEMINI_MODEL,
  HYBRID_PRECHECK_MODEL,
  STUB_MODEL_VERSION,
  gradingModelLabel,
  hybridModelVersion,
  isSampleGrade,
} from "./constants";

describe("isSampleGrade", () => {
  it("is true for the stub provider id and tencheck-stub-v0", () => {
    expect(isSampleGrade({ providerId: "stub" })).toBe(true);
    expect(isSampleGrade({ modelVersion: STUB_MODEL_VERSION })).toBe(true);
    expect(isSampleGrade({ sampleGrade: true, modelVersion: "tencheck-hybrid-v1:gemini-3.8-flash" })).toBe(true);
  });

  it("is false for a live hybrid model", () => {
    expect(isSampleGrade({ providerId: "hybrid", modelVersion: "tencheck-hybrid-v1:gemini-3.8-flash" })).toBe(false);
    expect(isSampleGrade({ sampleGrade: false, modelVersion: "tencheck-hybrid-v1:gemini-3.8-flash" })).toBe(false);
    expect(
      isSampleGrade({ providerId: "hybrid", modelVersion: `tencheck-hybrid-v1:${DEFAULT_GEMINI_FALLBACK_MODEL}` }),
    ).toBe(false);
  });
});

describe("Gemini model ids", () => {
  it("pins the primary and a same-family free-tier fallback", () => {
    expect(DEFAULT_GEMINI_MODEL).toBe("gemini-3.6-flash");
    expect(DEFAULT_GEMINI_FALLBACK_MODEL).toBe("gemini-3.8-flash");
    expect(DEFAULT_GEMINI_FALLBACK_MODEL).not.toBe(DEFAULT_GEMINI_MODEL);
  });
});

describe("gradingModelLabel", () => {
  it("shows the primary model without a backup note", () => {
    const label = gradingModelLabel(hybridModelVersion(DEFAULT_GEMINI_MODEL));
    expect(label).toEqual({
      modelId: DEFAULT_GEMINI_MODEL,
      showLabel: true,
      backup: false,
      note: null,
    });
  });

  it("labels a fallback grade with the backup note", () => {
    const label = gradingModelLabel(hybridModelVersion(DEFAULT_GEMINI_FALLBACK_MODEL));
    expect(label.modelId).toBe(DEFAULT_GEMINI_FALLBACK_MODEL);
    expect(label.showLabel).toBe(true);
    expect(label.backup).toBe(true);
    expect(label.note).toBe(BACKUP_MODEL_NOTE);
  });

  it("hides the label for precheck results that never called Gemini", () => {
    const label = gradingModelLabel(hybridModelVersion(HYBRID_PRECHECK_MODEL));
    expect(label.showLabel).toBe(false);
    expect(label.modelId).toBeNull();
    expect(label.note).toBeNull();
    expect(hybridModelVersion(HYBRID_PRECHECK_MODEL)).not.toContain("gemini");
  });

  it("hides the label for stub and empty versions", () => {
    expect(gradingModelLabel(STUB_MODEL_VERSION).showLabel).toBe(false);
    expect(gradingModelLabel("").showLabel).toBe(false);
    expect(gradingModelLabel(null).showLabel).toBe(false);
  });
});
