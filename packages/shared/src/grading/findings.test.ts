import { describe, expect, it } from "vitest";
import { collectGradeLikePaths, hasGradeLikeOutput } from "./findings";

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
