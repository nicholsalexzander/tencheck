import { describe, expect, it } from "vitest";
import { GRADE_RULES } from "@tencheck/shared";
import {
  estimateGeminiCostUsd,
  parseGeminiFindingsPayload,
  GEMINI_RESPONSE_SCHEMA,
} from "./gemini";

describe("Gemini findings parser", () => {
  it("accepts a findings-only payload and records cost from tokens", () => {
    const parsed = parseGeminiFindingsPayload({
      defects: [
        {
          region: "front_tl",
          type: "none",
          severity: "none",
          location: "front_tl",
          evidence_crop_id: "front_tl",
          confidence: 0.93,
        },
      ],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.findings.defects[0]?.type).toBe("none");
    expect(GEMINI_RESPONSE_SCHEMA.required).toEqual(["defects"]);
    expect(estimateGeminiCostUsd(4000, 800)).toBeCloseTo(4000 * 0.75e-6 + 800 * 3.75e-6, 6);
  });

  it("rejects grade-like output instead of turning it into a grade", () => {
    const graded = parseGeminiFindingsPayload({
      defects: [],
      grade: 10,
    });
    expect(graded.ok).toBe(false);
    if (graded.ok) return;
    expect(graded.reason).toMatch(/grade-like/i);
  });

  it("rejects unknown defect types against the rules-file enums", () => {
    const parsed = parseGeminiFindingsPayload({
      defects: [
        {
          region: "front_tl",
          type: "magic_ding",
          severity: "slight",
          location: "front_tl",
          evidence_crop_id: "front_tl",
          confidence: 0.9,
        },
      ],
    });
    expect(parsed.ok).toBe(false);
    expect(GRADE_RULES.findings_schema.corners.types).toContain("whitening");
  });
});
