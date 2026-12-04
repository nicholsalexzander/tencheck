import { describe, expect, it } from "vitest";
import { DISCLAIMER, LEGAL_GRADE_STEPS } from "../constants";
import {
  applyMissingScanGrader,
  isLegacyScanClient,
  parseGraderId,
  parseScanRequestGrader,
  resolveGrader,
  tryParseGraderId,
  disclaimerFor,
  DEFAULT_GRADER,
  GRADER_META,
  INVALID_GRADER_MESSAGE,
  UnknownGraderError,
  graderRulesLabel,
} from "./ids";
import bundled from "./grader-fees.json";
import {
  CGC_GEM_MINT_CENTERING,
  CGC_PERFECT_10_RETIRED,
  CGC_PRISTINE_CENTERING,
  CGC_SCALE_RULES,
  CGC_SUBGRADES_OFFERED,
  PRISTINE_CONFIDENCE_THRESHOLD,
  SGC_TOP_GRADES,
  canPredictPristine,
  companyGrade,
  isPerfect10Label,
  labelForGrade,
  mapInternalGrade,
  mapPredictedRange,
  snapToSteps,
  stepsFor,
} from "./scales";

describe("parseGraderId / resolveGrader", () => {
  it("throws on missing or unknown values instead of coercing to PSA", () => {
    expect(() => parseGraderId(undefined)).toThrow(UnknownGraderError);
    expect(() => parseGraderId(null)).toThrow(UnknownGraderError);
    expect(() => parseGraderId("")).toThrow(UnknownGraderError);
    expect(() => parseGraderId("bgs")).toThrow(UnknownGraderError);
    expect(tryParseGraderId("bgs")).toBeNull();
    expect(tryParseGraderId(undefined)).toBeNull();
    expect(DEFAULT_GRADER).toBe("PSA");
  });

  it("accepts case-insensitive PSA, CGC, SGC", () => {
    expect(parseGraderId("cgc")).toBe("CGC");
    expect(parseGraderId("Sgc")).toBe("SGC");
    expect(parseGraderId("PSA")).toBe("PSA");
  });

  it("prefers a valid request override, then the user default", () => {
    expect(resolveGrader("CGC", "PSA")).toBe("CGC");
    expect(resolveGrader(undefined, "SGC")).toBe("SGC");
    expect(resolveGrader(undefined, undefined)).toBe("PSA");
  });

  it("throws when a present stored grader is unknown", () => {
    expect(() => resolveGrader("nope", "CGC")).toThrow(UnknownGraderError);
    expect(() => resolveGrader("BGS", "PSA")).toThrow(UnknownGraderError);
  });
});

describe("parseScanRequestGrader", () => {
  it("treats a missing grader key as missing so the server can apply a default", () => {
    expect(parseScanRequestGrader(undefined)).toEqual({ ok: true, status: "missing" });
    expect(parseScanRequestGrader(null)).toEqual({ ok: true, status: "missing" });
    expect(parseScanRequestGrader(undefined, { keyPresent: false, appVersion: "13" })).toEqual({
      ok: true,
      status: "missing",
    });
  });

  it("treats an empty string as missing only for TestFlight builds 9–12", () => {
    expect(parseScanRequestGrader("", { appVersion: "12", keyPresent: true })).toEqual({
      ok: true,
      status: "missing",
    });
    expect(parseScanRequestGrader("", { appVersion: "9", keyPresent: true })).toEqual({
      ok: true,
      status: "missing",
    });
    expect(isLegacyScanClient("12")).toBe(true);
    expect(isLegacyScanClient("13")).toBe(false);
    expect(isLegacyScanClient("0.1.0")).toBe(false);
  });

  it("rejects an empty string from new clients", () => {
    expect(parseScanRequestGrader("")).toEqual({ ok: false, error: "invalid_grader" });
    expect(parseScanRequestGrader("", { appVersion: "13", keyPresent: true })).toEqual({
      ok: false,
      error: "invalid_grader",
    });
    expect(parseScanRequestGrader("", { appVersion: "0.1.0", keyPresent: true })).toEqual({
      ok: false,
      error: "invalid_grader",
    });
  });

  it("accepts PSA, CGC, and SGC from the request", () => {
    expect(parseScanRequestGrader("CGC")).toEqual({
      ok: true,
      status: "present",
      grader: "CGC",
    });
    expect(parseScanRequestGrader("sgc")).toEqual({ ok: true, status: "present", grader: "SGC" });
    expect(parseScanRequestGrader("psa")).toEqual({ ok: true, status: "present", grader: "PSA" });
  });

  it("rejects an unrecognized grader instead of coercing it to PSA", () => {
    expect(parseScanRequestGrader("BGS")).toEqual({ ok: false, error: "invalid_grader" });
    expect(parseScanRequestGrader("nope")).toEqual({ ok: false, error: "invalid_grader" });
    expect(parseScanRequestGrader(1)).toEqual({ ok: false, error: "invalid_grader" });
    expect(INVALID_GRADER_MESSAGE).toMatch(/PSA, CGC, or SGC/);
  });

  it("uses the saved user default when the request omitted grader, else PSA", () => {
    expect(applyMissingScanGrader("SGC", true)).toEqual({
      grader: "SGC",
      source: "user_default",
      defaulted: true,
    });
    expect(applyMissingScanGrader("PSA", false)).toEqual({
      grader: "PSA",
      source: "legacy_default_psa",
      defaulted: true,
    });
    expect(graderRulesLabel("PSA", true)).toBe("PSA rules (default)");
    expect(graderRulesLabel("CGC", true)).toBe("CGC rules (default)");
    expect(graderRulesLabel("SGC", false)).toBe("SGC rules");
  });
});

describe("PSA has no 9.5", () => {
  it("omits 9.5 from the PSA step list, legal steps, and JSON numeric_steps", () => {
    expect(stepsFor("PSA")).not.toContain(9.5);
    expect(LEGAL_GRADE_STEPS).not.toContain(9.5);
    expect(GRADER_META.PSA.hasNineFive).toBe(false);
    expect(bundled.scales.PSA.has_9_5).toBe(false);
    expect(bundled.scales.PSA.numeric_steps).not.toContain(9.5);
    expect(mapInternalGrade(9.5, "PSA").step).toBe(9);
    expect(labelForGrade(9.5, "PSA")).not.toMatch(/9\.5/);
  });
});

describe("scale rounding", () => {
  it("snaps to the nearest step and rounds ties down", () => {
    expect(snapToSteps(8.4, stepsFor("PSA"))).toBe(8.5);
    expect(snapToSteps(8.25, stepsFor("PSA"))).toBe(8);
    expect(snapToSteps(9.5, stepsFor("CGC"))).toBe(9.5);
  });

  it("never rounds PSA (9, 10) up to a 10, and has no 9.5", () => {
    expect(mapInternalGrade(9, "PSA").step).toBe(9);
    expect(mapInternalGrade(9.5, "PSA").step).toBe(9);
    expect(mapInternalGrade(9.7, "PSA").step).toBe(9);
    expect(mapInternalGrade(9.9, "PSA").step).toBe(9);
    expect(mapInternalGrade(10, "PSA").step).toBe(10);
    expect(mapInternalGrade(10, "PSA").tier).toBe("standard");
    expect(mapInternalGrade(8.5, "PSA").step).toBe(8.5);
  });

  it("maps CGC half grades including 9.5, without upgrading a 9", () => {
    expect(mapInternalGrade(9, "CGC").step).toBe(9);
    expect(mapInternalGrade(9.2, "CGC").step).toBe(9);
    expect(mapInternalGrade(9.5, "CGC").step).toBe(9.5);
    expect(mapInternalGrade(9.7, "CGC").step).toBe(9.5);
    expect(mapInternalGrade(9.9, "CGC").step).toBe(9.5);
    expect(mapInternalGrade(8.5, "CGC").step).toBe(8.5);
  });

  it("maps SGC half grades including 9.5 the same way", () => {
    expect(mapInternalGrade(9, "SGC").step).toBe(9);
    expect(mapInternalGrade(9.5, "SGC").step).toBe(9.5);
    expect(mapInternalGrade(9.7, "SGC").step).toBe(9.5);
    expect(mapInternalGrade(8.5, "SGC").step).toBe(8.5);
  });
});

describe("CGC verified scale rules", () => {
  it("does not offer subgrades or Perfect 10", () => {
    expect(CGC_SUBGRADES_OFFERED).toBe(false);
    expect(CGC_PERFECT_10_RETIRED).toBe(true);
    expect(CGC_SCALE_RULES.subgradesOffered).toBe(false);
    expect(CGC_SCALE_RULES.perfect10Retired).toBe(true);
    expect(GRADER_META.CGC.subgradesOffered).toBe(false);
    expect(GRADER_META.CGC.perfect10Retired).toBe(true);
    expect(bundled.scales.CGC.subgrades_offered).toBe(false);
    expect(bundled.scales.CGC.perfect_10).toMatch(/Retired/i);
    expect(isPerfect10Label(labelForGrade(10, "CGC", 0.99, { worseSidePercent: 50 }))).toBe(false);
    expect(isPerfect10Label(labelForGrade(10, "CGC", 0.99))).toBe(false);
  });

  it("requires 50/50 centering for Pristine 10 and treats Gem Mint as ~55/45", () => {
    expect(CGC_PRISTINE_CENTERING).toBe("50/50");
    expect(CGC_GEM_MINT_CENTERING).toBe("55/45");
    expect(PRISTINE_CONFIDENCE_THRESHOLD).toBe(0.9);
    const gem = mapInternalGrade(10, "CGC", 0.89, { worseSidePercent: 50 });
    expect(gem.tier).toBe("standard");
    expect(gem.label).toBe("CGC 10 Gem Mint");
    const pristine = mapInternalGrade(10, "CGC", 0.9, { worseSidePercent: 50 });
    expect(pristine.tier).toBe("pristine");
    expect(pristine.label).toBe("CGC 10 Pristine");
    expect(pristine.shortLabel).toBe("CGC 10 Pristine");
  });

  it("never maps to Pristine 10 when centering is worse than 50/50, whatever the confidence", () => {
    const gemFrom55 = mapInternalGrade(10, "CGC", 1, { worseSidePercent: 55 });
    expect(gemFrom55.tier).toBe("standard");
    expect(gemFrom55.label).toBe("CGC 10 Gem Mint");
    const gemFrom60 = mapInternalGrade(10, "CGC", 0.99, { worseThan5050: true });
    expect(gemFrom60.tier).toBe("standard");
    expect(canPredictPristine("CGC", 1, { worseSidePercent: 55 })).toBe(false);
    expect(canPredictPristine("CGC", 1, { worseSidePercent: 50 })).toBe(true);
    expect(canPredictPristine("CGC", 1)).toBe(false);
  });
});

describe("SGC official scale", () => {
  it("uses 10 Pristine and 10 Gem as separate labels and never Gold Label", () => {
    expect(SGC_TOP_GRADES).toEqual([
      { grader: "SGC", label: "10 Pristine", verified: true },
      { grader: "SGC", label: "10 Gem", verified: true },
    ]);
    expect(GRADER_META.SGC.hasPristine10).toBe(true);
    expect(GRADER_META.SGC.hasNineFive).toBe(true);
    expect(bundled.scales.SGC.has_9_5).toBe(true);
    expect(bundled.scales.SGC.verified).toBe(true);
    const gem = mapInternalGrade(10, "SGC", 0.5);
    expect(gem.tier).toBe("standard");
    expect(gem.label).toBe("SGC 10 Gem");
    const pristine = mapInternalGrade(10, "SGC", 0.99, { worseSidePercent: 50 });
    expect(pristine.tier).toBe("pristine");
    expect(pristine.label).toBe("SGC 10 Pristine");
    expect(pristine.shortLabel).toBe("SGC 10 Pristine");
    expect(canPredictPristine("SGC", 1, { worseSidePercent: 50 })).toBe(true);
    for (const label of [
      gem.label,
      pristine.label,
      labelForGrade(10, "SGC"),
      labelForGrade(9.5, "SGC"),
      companyGrade("SGC", 10, "pristine").label,
    ]) {
      expect(label).not.toMatch(/Gold Label/i);
    }
  });

  it("treats SGC 9.5 as a valid step and never upgrades a 9", () => {
    expect(stepsFor("SGC")).toContain(9.5);
    expect(mapInternalGrade(9.5, "SGC").step).toBe(9.5);
    expect(labelForGrade(9.5, "SGC")).toBe("SGC 9.5 Mint+");
    expect(mapInternalGrade(9, "SGC").step).toBe(9);
    expect(mapInternalGrade(9.7, "SGC").step).toBe(9.5);
  });

  it("never maps SGC to Pristine when centering is worse than 50/50", () => {
    const gem = mapInternalGrade(10, "SGC", 1, { worseSidePercent: 55 });
    expect(gem.tier).toBe("standard");
    expect(gem.label).toBe("SGC 10 Gem");
  });
});

describe("top-tier handling", () => {
  it("keeps PSA 10 as GEM-MT even at high confidence", () => {
    const grade = mapInternalGrade(10, "PSA", 0.99);
    expect(grade.tier).toBe("standard");
    expect(grade.label).toBe("PSA 10 GEM-MT");
    expect(grade.shortLabel).toBe("PSA 10");
  });

  it("does not treat a 9–10 range low endpoint as a 10", () => {
    const range = mapPredictedRange({ low: 9, high: 10 }, "CGC", 0.95, { worseSidePercent: 50 });
    expect(range.low.step).toBe(9);
    expect(range.high.tier).toBe("pristine");
  });
});

describe("labels", () => {
  it("models PSA 10 GEM-MT and PSA 9 Mint", () => {
    expect(labelForGrade(10, "PSA")).toBe("PSA 10 GEM-MT");
    expect(labelForGrade(9, "PSA")).toBe("PSA 9 Mint");
    expect(companyGrade("PSA", 8).label).toBe("PSA 8 Near Mint–Mint");
  });

  it("models CGC and SGC 9 / 10 / Pristine labels from the JSON scale", () => {
    expect(labelForGrade(9, "CGC")).toBe("CGC 9 Mint");
    expect(labelForGrade(9.5, "CGC")).toBe("CGC 9.5 Mint+");
    expect(labelForGrade(9, "SGC")).toBe("SGC 9 Mint");
    expect(labelForGrade(10, "SGC")).toBe("SGC 10 Gem");
    expect(labelForGrade(10, "SGC", 0.95, { worseSidePercent: 50 })).toBe("SGC 10 Pristine");
  });
});

describe("disclaimerFor", () => {
  it("uses the JSON product disclaimer for every company", () => {
    expect(disclaimerFor("PSA")).toBe(DISCLAIMER);
    expect(disclaimerFor("CGC")).toBe(DISCLAIMER);
    expect(disclaimerFor("SGC")).toBe(DISCLAIMER);
    expect(disclaimerFor("PSA")).toBe(
      "Not a PSA, CGC or SGC grade. Not affiliated with PSA/Collectors, CGC or SGC.",
    );
  });
});
