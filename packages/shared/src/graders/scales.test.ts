import { describe, expect, it } from "vitest";
import { parseGraderId, resolveGrader, disclaimerFor, DEFAULT_GRADER } from "./ids";
import {
  PRISTINE_CONFIDENCE_THRESHOLD,
  companyGrade,
  labelForGrade,
  mapInternalGrade,
  mapPredictedRange,
  snapToSteps,
  stepsFor,
} from "./scales";

describe("parseGraderId / resolveGrader", () => {
  it("defaults missing or unknown values to PSA", () => {
    expect(parseGraderId(undefined)).toBe("PSA");
    expect(parseGraderId(null)).toBe("PSA");
    expect(parseGraderId("")).toBe("PSA");
    expect(parseGraderId("bgs")).toBe("PSA");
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
    expect(resolveGrader("nope", "CGC")).toBe("CGC");
    expect(resolveGrader(undefined, undefined)).toBe("PSA");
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

describe("top-tier handling", () => {
  it("keeps PSA 10 as Gem Mint even at high confidence", () => {
    const grade = mapInternalGrade(10, "PSA", 0.99);
    expect(grade.tier).toBe("standard");
    expect(grade.label).toBe("PSA 10 Gem Mint");
    expect(grade.shortLabel).toBe("PSA 10");
  });

  it("assigns CGC Pristine 10 only at or above the conservative threshold", () => {
    expect(PRISTINE_CONFIDENCE_THRESHOLD).toBe(0.9);
    const gem = mapInternalGrade(10, "CGC", 0.89);
    expect(gem.tier).toBe("standard");
    expect(gem.label).toBe("CGC 10 Gem Mint");
    const pristine = mapInternalGrade(10, "CGC", 0.9);
    expect(pristine.tier).toBe("pristine");
    expect(pristine.label).toBe("CGC 10 Pristine");
    expect(pristine.shortLabel).toBe("CGC 10 Pristine");
  });

  it("assigns SGC Pristine 10 (Gold Label) only at or above the threshold", () => {
    const gem = mapInternalGrade(10, "SGC", 0.5);
    expect(gem.tier).toBe("standard");
    expect(gem.label).toBe("SGC 10 Gem");
    const pristine = mapInternalGrade(10, "SGC", 0.95);
    expect(pristine.tier).toBe("pristine");
    expect(pristine.label).toBe("SGC 10 Pristine (Gold Label)");
    expect(pristine.shortLabel).toBe("SGC 10 Pristine");
  });

  it("does not treat a 9–10 range low endpoint as a 10", () => {
    const range = mapPredictedRange({ low: 9, high: 10 }, "CGC", 0.95);
    expect(range.low.step).toBe(9);
    expect(range.high.tier).toBe("pristine");
  });
});

describe("labels", () => {
  it("models PSA 10 Gem Mint and PSA 9 Mint", () => {
    expect(labelForGrade(10, "PSA")).toBe("PSA 10 Gem Mint");
    expect(labelForGrade(9, "PSA")).toBe("PSA 9 Mint");
    expect(companyGrade("PSA", 8).label).toBe("PSA 8 Near Mint–Mint");
  });

  it("models CGC and SGC 9 / 10 / Pristine labels", () => {
    expect(labelForGrade(9, "CGC")).toBe("CGC 9 Mint");
    expect(labelForGrade(9.5, "CGC")).toBe("CGC 9.5 Gem Mint+");
    expect(labelForGrade(9, "SGC")).toBe("SGC 9 Mint");
  });
});

describe("disclaimerFor", () => {
  it("keeps the PSA product disclaimer unchanged", () => {
    expect(disclaimerFor("PSA")).toBe("Not a PSA grade. Not affiliated with PSA or Collectors.");
    expect(disclaimerFor("CGC")).toMatch(/Not a CGC grade/);
    expect(disclaimerFor("SGC")).toMatch(/Not an SGC grade/);
  });
});
