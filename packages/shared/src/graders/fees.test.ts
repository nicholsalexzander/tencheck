import { describe, expect, it } from "vitest";
import { GRADER_IDS } from "./ids";
import { GRADER_FEE_TIERS, GRADER_SHIPPING, pickFeeTier } from "./fees";

describe("placeholder fee config", () => {
  it("marks every tier and shipping row unverified with a null source", () => {
    for (const grader of GRADER_IDS) {
      expect(GRADER_FEE_TIERS[grader].length).toBeGreaterThan(0);
      for (const tier of GRADER_FEE_TIERS[grader]) {
        expect(tier.verified).toBe(false);
        expect(tier.sourceUrl).toBeNull();
        expect(tier.graderId).toBe(grader);
        expect(tier.feeUsd).toBeGreaterThan(0);
        expect(tier.maxDeclaredUsd).toBeGreaterThan(0);
      }
      const shipping = GRADER_SHIPPING[grader];
      expect(shipping.verified).toBe(false);
      expect(shipping.sourceUrl).toBeNull();
      expect(shipping.estimateUsd).toBeGreaterThan(0);
    }
  });
});

describe("tier selection by declared value", () => {
  it("picks the cheapest eligible PSA tier (existing ids)", () => {
    expect(pickFeeTier(40).tier.id).toBe("value");
    expect(pickFeeTier(500).tier.id).toBe("value");
    expect(pickFeeTier(500).exceedsPreviewCaps).toBe(false);
    expect(pickFeeTier(501).tier.id).toBe("standard");
    expect(pickFeeTier(1000).tier.feeUsd).toBe(59.99);
    expect(pickFeeTier(1001).tier.id).toBe("priority");
    expect(pickFeeTier(1500).tier.feeUsd).toBe(79.99);
  });

  it("flags values above the PSA $1,500 preview cap", () => {
    const result = pickFeeTier(250000);
    expect(result.tier.id).toBe("priority");
    expect(result.exceedsPreviewCaps).toBe(true);
  });

  it("picks the cheapest eligible CGC tier for the declared value", () => {
    expect(pickFeeTier(40, "CGC").tier.id).toBe("economy");
    expect(pickFeeTier(40, "CGC").tier.feeUsd).toBe(20);
    expect(pickFeeTier(500, "CGC").tier.id).toBe("economy");
    expect(pickFeeTier(501, "CGC").tier.id).toBe("standard");
    expect(pickFeeTier(1001, "CGC").tier.id).toBe("express");
    expect(pickFeeTier(2500, "CGC").exceedsPreviewCaps).toBe(false);
    expect(pickFeeTier(2501, "CGC").exceedsPreviewCaps).toBe(true);
    expect(pickFeeTier(2501, "CGC").tier.id).toBe("express");
  });

  it("picks the cheapest eligible SGC tier for the declared value", () => {
    expect(pickFeeTier(40, "SGC").tier.id).toBe("economy");
    expect(pickFeeTier(40, "SGC").tier.feeUsd).toBe(15);
    expect(pickFeeTier(501, "SGC").tier.id).toBe("standard");
    expect(pickFeeTier(1001, "SGC").tier.id).toBe("express");
    expect(pickFeeTier(99999, "SGC").exceedsPreviewCaps).toBe(true);
  });
});
