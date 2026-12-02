import { describe, expect, it } from "vitest";
import { PASSING_PRECHECK } from "./cv-prechecks";
import {
  collectGradeLikePaths,
  defaultFindings,
  hasGradeLikeOutput,
  largerPercent,
  ratioFromLargerPercent,
} from "./findings";

describe("model output must not contain a grade", () => {
  it("rejects grade keys, company labels, and grade_range objects", () => {
    expect(hasGradeLikeOutput({ defects: [], grade: 10 })).toBe(true);
    expect(hasGradeLikeOutput({ grade_range: { low: 9, high: 10 } })).toBe(true);
    expect(hasGradeLikeOutput({ most_likely: 9 })).toBe(true);
    expect(hasGradeLikeOutput({ notes: "Looks like a PSA 10" })).toBe(true);
    expect(hasGradeLikeOutput({ defects: [{ type: "none", location: "front_tl" }] })).toBe(false);
    expect(collectGradeLikePaths({ psa: 9 })).toEqual(["$.psa"]);
  });
});

describe("defaultFindings", () => {
  it("includes cut so SGC and CGC can grade without a missing_finding retake", () => {
    expect(defaultFindings().cut).toEqual({ diamond_cut: "none", confidence: 0.95 });
  });

  it("defaults real-card fixtures to is_trading_card true at 0.95", () => {
    expect(defaultFindings().is_trading_card).toEqual({ value: true, confidence: 0.95 });
  });

  it("includes PASSING_PRECHECK so goldens stay 10s; missing is not a default pass", () => {
    expect(defaultFindings().precheck).toEqual(PASSING_PRECHECK);
  });
});

describe("largerPercent", () => {
  it("keeps one decimal so 55.4 does not round to 55", () => {
    expect(largerPercent(554, 446)).toBe(55.4);
    expect(ratioFromLargerPercent(55.4)).toBe("55.4/44.6");
    expect(largerPercent(58, 42)).toBe(58);
    expect(ratioFromLargerPercent(58)).toBe("58/42");
  });
});
