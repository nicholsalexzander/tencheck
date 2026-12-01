import { describe, expect, it } from "vitest";
import { GRADE_RULES, defaultFindings } from "@tencheck/shared";
import {
  applyGeminiToFindings,
  estimateGeminiCostUsd,
  parseGeminiFindingsPayload,
  EXPECTED_CROP_IDS,
  GEMINI_RESPONSE_SCHEMA,
} from "./gemini";

const CLEAN_FLAGS = {
  holder_present: { value: false, confidence: 0.93 },
  multiple_cards_or_slab: { value: false, confidence: 0.93 },
  alteration_suspected: { value: false, confidence: 0.93 },
};

function defect(id: string, type = "none", severity = "none") {
  return {
    region: id,
    type,
    severity,
    location: id,
    evidence_crop_id: id,
    confidence: 0.93,
  };
}

describe("Gemini findings parser", () => {
  it("accepts a findings-only payload and records cost from tokens", () => {
    const parsed = parseGeminiFindingsPayload({
      defects: EXPECTED_CROP_IDS.map((id) => defect(id)),
      flags: CLEAN_FLAGS,
      cut: { diamond_cut: "none", confidence: 0.93 },
    }, EXPECTED_CROP_IDS);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.findings.defects).toHaveLength(18);
    expect(GEMINI_RESPONSE_SCHEMA.required).toEqual(["defects", "flags", "cut"]);
    expect(estimateGeminiCostUsd(4000, 800)).toBeCloseTo(4000 * 0.75e-6 + 800 * 3.75e-6, 6);
  });

  it("rejects grade-like output instead of turning it into a grade", () => {
    const graded = parseGeminiFindingsPayload({
      defects: [],
      flags: CLEAN_FLAGS,
      grade: 10,
    });
    expect(graded.ok).toBe(false);
    if (graded.ok) return;
    expect(graded.reason).toMatch(/grade-like/i);
  });

  it("rejects unknown defect types against the rules-file enums", () => {
    const parsed = parseGeminiFindingsPayload({
      defects: [defect("front_tl", "magic_ding", "slight")],
      flags: CLEAN_FLAGS,
      cut: { diamond_cut: "none", confidence: 0.93 },
    });
    expect(parsed.ok).toBe(false);
    expect(GRADE_RULES.findings_schema.corners.types).toContain("whitening");
  });

  it("retakes when any of the 18 crop ids is missing", () => {
    const parsed = parseGeminiFindingsPayload(
      {
        defects: EXPECTED_CROP_IDS.filter((id) => id !== "front_tl").map((id) => defect(id)),
        flags: CLEAN_FLAGS,
        cut: { diamond_cut: "none", confidence: 0.93 },
      },
      EXPECTED_CROP_IDS,
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.reason).toMatch(/front_tl|model_output_invalid/);
  });

  it("does not treat {defects:[]} as a clean 10", () => {
    const parsed = parseGeminiFindingsPayload(
      { defects: [], flags: CLEAN_FLAGS, cut: { diamond_cut: "none", confidence: 0.93 } },
      EXPECTED_CROP_IDS,
    );
    expect(parsed.ok).toBe(false);
  });

  it("applyGeminiToFindings does not seed none@0.95 defaults", () => {
    const applied = applyGeminiToFindings(defaultFindings({ corners: [], edges: [] }), {
      defects: [],
      flags: CLEAN_FLAGS,
      cut: { diamond_cut: "none", confidence: 0.91 },
    });
    expect(applied.corners).toEqual([]);
    expect(applied.edges).toEqual([]);
    expect(applied.surface_scan_confidence).toEqual({ front: 0, back: 0 });
    expect(applied.cut?.confidence).toBe(0.91);
    expect(applied.flags.alteration_suspected.confidence).toBe(0.93);
  });
});
