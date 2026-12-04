import { describe, expect, it } from "vitest";
import { demoScan } from "./demo-scans";
import {
  ALL_GRADERS,
  companySubgradesOffered,
  rangeDisplay,
  scaleNotes,
  shareResultMessage,
  showAttributeTiles,
  viewForScan,
} from "./result-view";
import {
  BACKUP_MODEL_NOTE,
  DEFAULT_GEMINI_FALLBACK_MODEL,
  DEFAULT_GEMINI_MODEL,
  GRADE_RULES,
  HYBRID_PRECHECK_MODEL,
  UNIDENTIFIED_CARD_NAME,
  computeVerdict,
  hybridModelVersion,
  mapPredictedRange,
  notACardUserMessage,
  unidentifiedSampleValues,
} from "@tencheck/shared";

describe("per-company result view", () => {
  it("PSA shows TenCheck attribute tiles and never a 9.5", () => {
    const view = viewForScan(demoScan("PSA"));
    expect(view.grader).toBe("PSA");
    expect(view.showAttributeTiles).toBe(true);
    expect(view.range).toBe("8–9");
    expect(view.range.includes("9.5")).toBe(false);
    expect(view.low?.step).not.toBe(9.5);
    expect(view.high?.step).not.toBe(9.5);
    expect(view.displayValues.nineLabel).toBe("PSA 9");
    expect(view.displayValues.tenLabel).toBe("PSA 10");
    expect(view.unvalidated).toBe(true);
    expect(view.validationLabel).toBe("unvalidated");
    expect(view.feeLine).toMatch(/PSA fee/);
    expect(view.disclaimer).toMatch(/Not a PSA, CGC or SGC grade/);
  });

  it("CGC hides subgrades, never assigns Perfect 10, and labels Gem Mint", () => {
    const view = viewForScan(demoScan("CGC"));
    expect(view.grader).toBe("CGC");
    expect(view.showAttributeTiles).toBe(false);
    expect(companySubgradesOffered("CGC")).toBe(false);
    expect(view.high?.label).not.toMatch(/Perfect/i);
    expect(view.scaleNotes.join(" ")).toMatch(/Perfect 10 is retired/);
    expect(view.scaleNotes.join(" ")).toMatch(/subgrades/);
    expect(view.displayValues.nineLabel).toBe("CGC 9");
    expect(view.unvalidated).toBe(true);
  });

  it("SGC keeps 9.5 and splits 10 into Gem vs Pristine", () => {
    const view = viewForScan(demoScan("SGC"));
    expect(view.grader).toBe("SGC");
    expect(view.showAttributeTiles).toBe(false);
    expect(view.range).toMatch(/9\.5/);
    expect(view.low?.step).toBe(9.5);
    expect(view.high?.step).toBe(10);
    expect(view.high?.tier).toBe("standard");
    expect(view.high?.label).toMatch(/10 Gem/);
    expect(view.pristine).toBe(false);
    expect(view.scaleNotes.join(" ")).toMatch(/9\.5/);
    expect(view.displayValues.nineLabel).toBe("SGC 9");
    expect(view.scaleNotes).toContain(GRADE_RULES.graders.sgc.back_centering?.display_label);
  });

  it("puts the JSON SGC back-centering label on the share message only when SGC is selected", () => {
    const fromJson = GRADE_RULES.graders.sgc.back_centering?.display_label;
    expect(fromJson).toBe("SGC back centering: TenCheck interpretation");
    const sgc = shareResultMessage(viewForScan(demoScan("SGC")), "Ember Drake");
    expect(sgc).toContain(fromJson);
    expect(shareResultMessage(viewForScan(demoScan("PSA")), "Ember Drake")).not.toContain(fromJson);
    expect(shareResultMessage(viewForScan(demoScan("CGC")), "Ember Drake")).not.toContain(fromJson);
  });

  it("shows the JSON SGC back-centering label only when SGC is selected", () => {
    const fromJson = GRADE_RULES.graders.sgc.back_centering?.display_label;
    expect(fromJson).toBe("SGC back centering: TenCheck interpretation");
    expect(scaleNotes("SGC")).toContain(fromJson);
    expect(viewForScan(demoScan("SGC")).scaleNotes).toContain(fromJson);
    expect(scaleNotes("PSA")).not.toContain(fromJson);
    expect(scaleNotes("CGC")).not.toContain(fromJson);
    expect(viewForScan(demoScan("PSA")).scaleNotes).not.toContain(fromJson);
    expect(viewForScan(demoScan("CGC")).scaleNotes).not.toContain(fromJson);
  });

  it("opens an old scan stored with all three company_predictions without crashing", () => {
    const base = demoScan("PSA");
    const psaPred = {
      grader: "PSA" as const,
      engine_status: "graded" as const,
      low: 8,
      high: 9,
      confidence: 0.72,
      limiting_attribute: "surface" as const,
      limiting_factors: ["surface"],
      status: "assumption" as const,
    };
    const view = viewForScan({
      ...base,
      estimate: {
        ...base.estimate,
        company_predictions: {
          PSA: psaPred,
          CGC: { ...psaPred, grader: "CGC", low: 9, high: 9 },
          SGC: { ...psaPred, grader: "SGC", low: 9, high: 9.5 },
        },
      },
    });
    expect(view.grader).toBe("PSA");
    expect(view.range).toBe("8–9");
    expect(view.displayValues.nineLabel).toBe("PSA 9");
    expect(view.verdict.grader).toBe("PSA");
  });

  it("uses the stored verdict grader when scan.grader is missing", () => {
    const base = demoScan("CGC");
    const { grader: _omit, ...rest } = base;
    const view = viewForScan(rest);
    expect(view.grader).toBe("CGC");
    expect(view.range.length).toBeGreaterThan(0);
  });

  it("flags a missing grader as the PSA default instead of silently coercing", () => {
    const view = viewForScan({
      estimate: { reshoot_required: true, retake_reasons: ["precheck_not_card_like"] },
    });
    expect(view.grader).toBe("PSA");
    expect(view.graderDefaulted).toBe(true);
    expect(view.predictedHeading).toBe("Predicted PSA rules (default)");
    expect(view.range).toBe("Retake — no grade");
  });

  it("flags a bad stored grader onto the default path instead of coercing it to PSA silently", () => {
    const view = viewForScan({
      grader: "BGS",
      estimate: { reshoot_required: true, retake_reasons: ["precheck_not_card_like"] },
    });
    expect(view.grader).toBe("PSA");
    expect(view.graderDefaulted).toBe(true);
    expect(view.predictedHeading).toBe("Predicted PSA rules (default)");
  });
});

describe("sparse reshoot payloads", () => {
  it("renders a retake when grade_range, verdict, and prices are missing", () => {
    const view = viewForScan({
      grader: "PSA",
      grade: { low: null, high: null, confidence: null },
      estimate: { reshoot_required: true, retake_reasons: ["precheck_not_card_like"] },
    });
    expect(view.range).toBe("Retake — no grade");
    expect(view.verdict.kind).toBe("reshoot");
    expect(view.displayValues.raw).toBe(0);
    expect(view.cardName).toBe(UNIDENTIFIED_CARD_NAME);
    expect(view.cardName).not.toMatch(/Charizard/i);
    expect(view.hasSamplePrices).toBe(false);
    expect(view.rangeCaption).toMatch(/trading card/i);
  });

  it("does not label an unidentified graded scan as Charizard", () => {
    const view = viewForScan({
      grader: "PSA",
      card: unidentifiedSampleValues(),
      estimate: { grade_range: { low: 8, high: 9 }, confidence: 0.7, reshoot_required: false },
    });
    expect(view.cardName).toBe(UNIDENTIFIED_CARD_NAME);
    expect(view.cardName).not.toMatch(/Charizard/i);
    expect(view.hasSamplePrices).toBe(false);
    expect(view.displayValues.raw).toBe(0);
    expect(view.verdict.valueAtLowUsd).toBeNull();
    expect(view.range).toBe("Grade unavailable");
    expect(view.unavailable).toBe(true);
  });

  it("shows Grade unavailable when the selected company prediction is missing", () => {
    const view = viewForScan({
      grader: "CGC",
      estimate: {
        reshoot_required: false,
        grade_range: { low: 8, high: 9 },
        confidence: 0.7,
        company_predictions: {
          PSA: {
            grader: "PSA",
            engine_status: "graded",
            low: 8,
            high: 9,
            confidence: 0.7,
            limiting_attribute: "surface",
            limiting_factors: ["surface"],
            status: "assumption",
          },
        },
      },
    });
    expect(view.range).toBe("Grade unavailable");
    expect(view.unavailable).toBe(true);
    expect(view.low).toBeNull();
  });

  it("does not throw when grade_range lows are null or card/verdict are omitted", () => {
    const view = viewForScan({
      grader: "PSA",
      estimate: {
        reshoot_required: true,
        retake_reasons: ["precheck_not_card_like"],
        grade_range: { low: null as unknown as number, high: null as unknown as number },
        confidence: null as unknown as number,
      },
    });
    expect(view.range).toBe("Retake — no grade");
    expect(view.verdict.kind).toBe("reshoot");
    expect(viewForScan({ grader: "PSA" }).range).toBe("Retake — no grade");
  });
});

describe("not_a_card retake UI", () => {
  it("shows the JSON user_message on a not_a_card retake, never a sample grade", () => {
    const base = demoScan("PSA");
    const estimate = {
      ...base.estimate,
      reshoot_required: true,
      retake_reasons: ["not_a_card"],
      grade_range: undefined,
      most_likely: undefined,
      subgrades: undefined,
      confidence: undefined,
    };
    const verdict = computeVerdict({ estimate, values: base.card, grader: "PSA" });
    const view = viewForScan({
      ...base,
      grade: { low: null, high: null, confidence: null },
      estimate,
      verdict,
    });
    const msg = notACardUserMessage();
    expect(msg).toBe(GRADE_RULES.retake_rules.find((r) => r.id === "not_a_card")?.user_message);
    expect(view.range).toBe("Retake — no grade");
    expect(view.rangeCaption).toBe(msg);
    expect(view.verdict.reason).toBe(msg);
    expect(view.verdict.reason).toMatch(/loose trading card/);
    expect(view.verdict.reason).not.toMatch(/PSA/);
    expect(view.verdict.reason).not.toMatch(/Photo quality is not good enough/);
  });
});

describe("grading model labels", () => {
  it("shows the primary model without a backup note", () => {
    const view = viewForScan({
      ...demoScan("PSA"),
      model_version: hybridModelVersion(DEFAULT_GEMINI_MODEL),
    });
    expect(view.gradingModel).toBe(DEFAULT_GEMINI_MODEL);
    expect(view.gradedByBackup).toBe(false);
    expect(view.backupModelNote).toBeNull();
  });

  it("shows a backup note when the fallback model graded", () => {
    const view = viewForScan({
      ...demoScan("PSA"),
      model_version: hybridModelVersion(DEFAULT_GEMINI_FALLBACK_MODEL),
    });
    expect(view.gradingModel).toBe(DEFAULT_GEMINI_FALLBACK_MODEL);
    expect(view.gradedByBackup).toBe(true);
    expect(view.backupModelNote).toBe(BACKUP_MODEL_NOTE);
  });

  it("hides the model label for precheck results that never called Gemini", () => {
    const view = viewForScan({
      grader: "PSA",
      estimate: { reshoot_required: true, retake_reasons: ["precheck_not_card_like"] },
      model_version: hybridModelVersion(HYBRID_PRECHECK_MODEL),
    });
    expect(view.gradingModel).toBeNull();
    expect(view.gradedByBackup).toBe(false);
    expect(view.backupModelNote).toBeNull();
  });

  it("uses optional payload fields when present so old builds can ignore them", () => {
    const view = viewForScan({
      ...demoScan("PSA"),
      model_version: hybridModelVersion(DEFAULT_GEMINI_FALLBACK_MODEL),
      grading_model: DEFAULT_GEMINI_FALLBACK_MODEL,
      graded_by_backup: true,
    });
    expect(view.gradingModel).toBe(DEFAULT_GEMINI_FALLBACK_MODEL);
    expect(view.gradedByBackup).toBe(true);
  });
});

describe("scale helpers", () => {
  it("labels SGC 10 Pristine in the hero range", () => {
    const mapped = mapPredictedRange({ low: 10, high: 10 }, "SGC", 0.95, {
      worseSidePercent: 50,
    });
    expect(rangeDisplay(mapped.low, mapped.high)).toBe("10");
    expect(mapped.high.label).toMatch(/Pristine/);
  });

  it("exposes all three companies", () => {
    expect(ALL_GRADERS).toEqual(["PSA", "CGC", "SGC"]);
    expect(showAttributeTiles("PSA")).toBe(true);
    expect(scaleNotes("PSA").join(" ")).toMatch(/no 9\.5/);
  });
});
