import { describe, expect, it } from "vitest";
import {
  DEFAULT_GEMINI_FALLBACK_MODEL,
  DEFAULT_GEMINI_MODEL,
  STUB_MODEL_VERSION,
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
    expect(DEFAULT_GEMINI_MODEL).toBe("gemini-3.8-flash");
    expect(DEFAULT_GEMINI_FALLBACK_MODEL).toBe("gemini-3.6-flash");
    expect(DEFAULT_GEMINI_FALLBACK_MODEL).not.toBe(DEFAULT_GEMINI_MODEL);
  });
});
