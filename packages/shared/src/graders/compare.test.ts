import { describe, expect, it } from "vitest";
import { SAMPLE_PRICES_LABEL } from "../constants";
import type { SampleValues } from "../sample-prices";
import { compareGraders } from "./compare";

const card: SampleValues = {
  cardId: "compare-fixture",
  cardName: "Compare Fixture",
  set: "Test",
  year: 2020,
  category: "sports",
  raw: 40,
  grade9: 85,
  grade10: 450,
  psa9: 85,
  psa10: 450,
  cgc9: 70,
  cgc10: 300,
  cgcPristine10: 400,
  sgc9: 55,
  sgc10: 220,
  sgcPristine10: 300,
  sample: true,
  label: SAMPLE_PRICES_LABEL,
};

function estimate(low: number, high: number, confidence: number, reshoot = false) {
  return {
    grade_range: { low, high },
    reshoot_required: reshoot,
    confidence,
  };
}

describe("compareGraders", () => {
  it("includes SGC now that its fees are verified", () => {
    const ranked = compareGraders(card, estimate(9, 10, 0.85));
    expect(ranked.map((row) => row.grader).sort()).toEqual(["CGC", "PSA", "SGC"]);
    expect(ranked).toHaveLength(3);
    for (let i = 1; i < ranked.length; i++) {
      expect(ranked[i - 1]!.expectedNetUsd ?? Number.NEGATIVE_INFINITY).toBeGreaterThanOrEqual(
        ranked[i]!.expectedNetUsd ?? Number.NEGATIVE_INFINITY,
      );
    }
    expect(ranked.find((row) => row.grader === "PSA")?.headline).toMatch(/PSA fee/);
    expect(ranked.find((row) => row.grader === "CGC")?.headline).toMatch(/CGC fee/);
    expect(ranked.find((row) => row.grader === "SGC")?.headline).toMatch(/SGC fee/);
    expect(ranked.find((row) => row.grader === "SGC")?.verdict.feeStatus).toBe("ok");
    expect(ranked.find((row) => row.grader === "SGC")?.verdict.fee.tier?.feeUsd).toBe(50);
  });

  it("orders a cheaper grader first when its net is higher", () => {
    const cheapTen: SampleValues = {
      ...card,
      grade9: 50,
      grade10: 80,
      psa9: 50,
      psa10: 80,
      cgc9: 200,
      cgc10: 400,
      cgcPristine10: 450,
      sgc9: 45,
      sgc10: 70,
      sgcPristine10: 90,
    };
    const ranked = compareGraders(cheapTen, estimate(9, 10, 0.9));
    expect(ranked[0]!.grader).toBe("CGC");
    expect(ranked[0]!.expectedNetUsd ?? 0).toBeGreaterThan(ranked[1]!.expectedNetUsd ?? 0);
    expect(ranked.map((row) => row.grader)).toContain("SGC");
  });

  it("ranks the cheaper verified fee first when graded values equal raw", () => {
    const flat: SampleValues = {
      ...card,
      raw: 100,
      grade9: 100,
      grade10: 100,
      psa9: 100,
      psa10: 100,
      cgc9: 100,
      cgc10: 100,
      cgcPristine10: 100,
      sgc9: 100,
      sgc10: 100,
      sgcPristine10: 100,
    };
    const ranked = compareGraders(flat, estimate(7, 7, 0.5));
    expect(ranked.map((row) => row.grader)).toEqual(["CGC", "PSA", "SGC"]);
    expect(ranked[0]!.expectedNetUsd ?? 0).toBeGreaterThan(ranked[2]!.expectedNetUsd ?? 0);
  });
});
