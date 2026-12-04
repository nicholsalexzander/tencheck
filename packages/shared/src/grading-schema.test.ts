import { describe, expect, it } from "vitest";
import { GRADE_SCHEMA_VERSION, RUBRIC_DISCLAIMER } from "./constants";
import { combineOverall, makeSubgrade } from "./combine";
import {
  companyPredictionsFor,
  gradeEstimateSchema,
  parseGradeEstimate,
  photoQualityFlags,
  snapToLegalStep,
  uiGrade,
} from "./grading-schema";
import type { GradeEstimate } from "./grading-schema";

function validEstimate(overrides: Partial<GradeEstimate> = {}): GradeEstimate {
  const sub = makeSubgrade(8, "Slightest fraying on one corner.");
  return {
    schema_version: GRADE_SCHEMA_VERSION,
    disclaimer: RUBRIC_DISCLAIMER,
    photo_quality: {
      checks: [
        { name: "glare", status: "degrade_confidence", reason: "Small specular spot." },
        { name: "missing_back", status: "pass" },
      ],
      summary: "Usable with mild glare.",
      holder_present: false,
      missing_back: false,
      capture_guidance: [],
    },
    subgrades: {
      centering: makeSubgrade(9, "Front 58/42."),
      corners: sub,
      edges: makeSubgrade(9, "Clean edges."),
      surface: makeSubgrade(9, "Gloss looks strong."),
    },
    limiting_attribute: "corners",
    grade_range: { low: 8, high: 9 },
    most_likely: 8,
    confidence: 0.78,
    possible_qualifiers: [],
    ungradable_risk: { flagged: false, suspected: [], evidence: "" },
    reshoot_required: false,
    evidence_summary: "Corners limit the range to 8–9.",
    ...overrides,
  };
}

describe("grade estimate schema (rubric v0)", () => {
  it("accepts a rubric-shaped estimate", () => {
    const parsed = parseGradeEstimate(validEstimate());
    expect(parsed.schema_version).toBe("tencheck-grade-v0");
    expect(parsed.disclaimer).toBe(RUBRIC_DISCLAIMER);
    expect(parsed.grade_range).toEqual({ low: 8, high: 9 });
    expect(parsed.confidence).toBe(0.78);
    expect(parsed.subgrades?.corners.score).toBe(8);
    expect(parsed.subgrades?.corners.evidence.length).toBeGreaterThan(0);
    expect(parsed.limiting_attribute).toBe("corners");
    expect(parsed.reshoot_required).toBe(false);
    expect(uiGrade(parsed, "PSA")).toEqual({
      low: null,
      high: null,
      confidence: null,
      unavailable: true,
    });
    expect(photoQualityFlags(parsed)).toEqual(["glare"]);
  });

  it("rejects extra properties and confidence of 1.0, and accepts CGC/SGC 9.5", () => {
    expect(
      gradeEstimateSchema.safeParse({ ...validEstimate(), model_version: "nope" }).success,
    ).toBe(false);
    expect(
      gradeEstimateSchema.safeParse(validEstimate({ grade_range: { low: 9, high: 9.5 }, most_likely: 9.5 }))
        .success,
    ).toBe(true);
    expect(gradeEstimateSchema.safeParse(validEstimate({ confidence: 1 })).success).toBe(
      false,
    );
  });

  it("allows omitting grade_range on a retake", () => {
    const { grade_range: _dropped, most_likely: _ml, ...rest } = validEstimate({
      reshoot_required: true,
    });
    expect(gradeEstimateSchema.safeParse({ ...rest, reshoot_required: true }).success).toBe(true);
  });

  it("allows omitting subgrades and confidence on a retake", () => {
    const { grade_range: _g, most_likely: _m, subgrades: _s, confidence: _c, ...rest } = validEstimate({
      reshoot_required: true,
    });
    const parsed = gradeEstimateSchema.safeParse({ ...rest, reshoot_required: true });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.subgrades).toBeUndefined();
    expect(parsed.data.confidence).toBeUndefined();
    expect(uiGrade(parsed.data, "PSA")).toEqual({ low: null, high: null, confidence: null });
  });

  it("rejects a 10 when the back photo is missing", () => {
    const result = gradeEstimateSchema.safeParse(
      validEstimate({
        photo_quality: {
          checks: [{ name: "missing_back", status: "reshoot_required", reason: "No back." }],
          summary: "Missing back.",
          missing_back: true,
          holder_present: false,
          capture_guidance: ["Photograph the back, out of sleeve."],
        },
        grade_range: { low: 9, high: 10 },
        reshoot_required: true,
      }),
    );
    expect(result.success).toBe(false);
  });

  it("snaps to legal steps and never 9.5", () => {
    expect(snapToLegalStep(9.5)).toBe(9);
    expect(snapToLegalStep(8.4)).toBe(8.5);
  });

  it("keeps only the chosen company from an old three-company payload", () => {
    const pred = {
      grader: "PSA" as const,
      engine_status: "graded" as const,
      low: 8,
      high: 9,
      limiting_attribute: "surface" as const,
      limiting_factors: ["surface"],
      status: "assumption" as const,
    };
    const preds = {
      PSA: pred,
      CGC: { ...pred, grader: "CGC" as const },
      SGC: { ...pred, grader: "SGC" as const },
    };
    expect(Object.keys(companyPredictionsFor(preds, "PSA") ?? {})).toEqual(["PSA"]);
    expect(companyPredictionsFor(preds, "CGC")?.CGC?.grader).toBe("CGC");
    expect(companyPredictionsFor(undefined, "PSA")).toBeUndefined();
  });

  it("uses the selected company's prediction and does not fall back to the generic range", () => {
    const withPred = validEstimate({
      grade_range: { low: 7, high: 8 },
      confidence: 0.5,
      company_predictions: {
        CGC: {
          grader: "CGC",
          engine_status: "graded",
          low: 9,
          high: 9.5,
          confidence: 0.8,
          limiting_attribute: "centering",
          limiting_factors: ["centering"],
          status: "published",
        },
      },
    });
    expect(uiGrade(withPred, "CGC")).toEqual({ low: 9, high: 9.5, confidence: 0.8 });
    expect(uiGrade(withPred, "PSA")).toEqual({
      low: null,
      high: null,
      confidence: null,
      unavailable: true,
    });
  });

  it("marks a stub prediction as preview, never as a real graded score", () => {
    const stubbed = validEstimate({
      company_predictions: {
        PSA: {
          grader: "PSA",
          engine_status: "stub",
          low: 8,
          high: 9,
          confidence: 0.6,
          limiting_attribute: "surface",
          limiting_factors: ["surface"],
          status: "assumption",
        },
      },
    });
    expect(uiGrade(stubbed, "PSA")).toEqual({
      low: 8,
      high: 9,
      confidence: 0.6,
      preview: true,
    });
  });
});

describe("combineOverall", () => {
  it("never predicts a 10 without a back photo", () => {
    const combined = combineOverall({
      subgrades: {
        centering: makeSubgrade(10, "55/45"),
        corners: makeSubgrade(10, "sharp"),
        edges: makeSubgrade(10, "clean"),
        surface: makeSubgrade(10, "gloss"),
      },
      missingBack: true,
      reshootRequired: true,
      photoDegraded: true,
    });
    expect(combined.grade_range.high).toBeLessThanOrEqual(8);
    expect(combined.grade_range.low).toBeLessThan(10);
    expect(combined.grade_range.high).not.toBe(10);
  });

  it("limits the overall range by the weakest attribute", () => {
    const combined = combineOverall({
      subgrades: {
        centering: makeSubgrade(9, "ok"),
        corners: makeSubgrade(7, "fray"),
        edges: makeSubgrade(9, "ok"),
        surface: makeSubgrade(9, "ok"),
      },
      missingBack: false,
      reshootRequired: false,
      photoDegraded: false,
    });
    expect(combined.limiting_attribute).toBe("corners");
    expect(combined.grade_range.high).toBeLessThanOrEqual(8);
    expect(combined.grade_range.low).toBeLessThanOrEqual(7);
  });
});
