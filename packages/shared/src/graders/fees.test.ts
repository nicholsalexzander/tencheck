import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DISCLAIMER } from "../constants";
import { GRADER_IDS } from "./ids";
import bundled from "./grader-fees.json";
import {
  ALL_FEE_TIERS,
  GRADER_FEE_TIERS,
  GRADER_FEES_FILE,
  GRADER_MEMBERSHIP,
  GRADER_SHIPPING,
  SGC_FEES_UNVERIFIED_COPY,
  autoSelectableTiers,
  feesUnverifiedCopy,
  pickFeeTier,
} from "./fees";

const docsJson = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../../docs/grading/grader-fees.json"), "utf8"),
) as typeof bundled;

describe("grader-fees.json source", () => {
  it("matches the docs/grading copy and the product disclaimer", () => {
    expect(GRADER_FEES_FILE.disclaimer).toBe(DISCLAIMER);
    expect(bundled).toEqual(docsJson);
    expect(DISCLAIMER).toBe(
      "Not a PSA, CGC or SGC grade. Not affiliated with PSA/Collectors, CGC or SGC.",
    );
  });

  it("keeps CGC's free-account note from the JSON membership notes", () => {
    expect(GRADER_MEMBERSHIP.CGC.notes).toMatch(/free CGC account is required/i);
    expect(GRADER_MEMBERSHIP.CGC.verified).toBe(true);
  });

  it("keeps CGC Bulk as a 25-card verified tier and never auto-picks it for a single card", () => {
    const bulk = GRADER_FEE_TIERS.CGC.find((tier) => tier.tier === "Bulk");
    expect(bulk).toMatchObject({
      minCards: 25,
      verified: true,
      price_usd: 17,
      appliesToStandardTradingCard: true,
    });
    expect(bulk?.notes).toMatch(/25-card minimum/i);
    expect(pickFeeTier(40, "CGC").tier?.name).toBe("Economy");
    expect(pickFeeTier(40, "CGC", { cardCount: 1 }).tier?.name).toBe("Economy");
    expect(pickFeeTier(40, "CGC", { cardCount: 24 }).tier?.name).toBe("Economy");
    expect(pickFeeTier(40, "CGC", { cardCount: 25 }).tier?.name).toBe("Bulk");
    expect(pickFeeTier(40, "CGC", { cardCount: 25 }).tier?.feeUsd).toBe(17);
    expect(autoSelectableTiers("CGC").some((tier) => tier.name === "Bulk")).toBe(false);
    expect(autoSelectableTiers("CGC", { cardCount: 25 }).some((tier) => tier.name === "Bulk")).toBe(
      true,
    );
  });

  it("never auto-picks Jumbo or unverified rows", () => {
    expect(autoSelectableTiers("CGC").some((tier) => /jumbo/i.test(tier.name))).toBe(false);
    expect(autoSelectableTiers("PSA").every((tier) => tier.verified)).toBe(true);
    expect(autoSelectableTiers("SGC")).toEqual([]);
  });
});

describe("verified:false PSA tiers stay flagged and unused", () => {
  it("keeps every JSON verified:false PSA row in the catalog", () => {
    const flagged = GRADER_FEE_TIERS.PSA.filter((tier) => !tier.verified);
    expect(flagged.length).toBeGreaterThan(0);
    expect(flagged.some((tier) => tier.name === "Premium 10")).toBe(true);
    expect(flagged.some((tier) => /UNVERIFIED name \(\$199\)/.test(tier.name))).toBe(true);
    const autoIds = new Set(autoSelectableTiers("PSA").map((tier) => tier.id));
    for (const tier of flagged) {
      expect(tier.verified).toBe(false);
      expect(autoIds.has(tier.id)).toBe(false);
      expect(pickFeeTier(tier.maxDeclaredUsd ?? 1_000_000).tier?.id).not.toBe(tier.id);
    }
  });
});

describe("placeholder shipping stays unverified", () => {
  it("marks shipping unverified for every company", () => {
    for (const grader of GRADER_IDS) {
      expect(GRADER_SHIPPING[grader].verified).toBe(false);
      expect(GRADER_SHIPPING[grader].sourceUrl).toBeNull();
    }
    expect(ALL_FEE_TIERS.length).toBeGreaterThan(0);
  });
});

describe("tier selection by declared value", () => {
  it("picks the cheapest eligible PSA verified tier", () => {
    expect(pickFeeTier(40).tier?.id).toBe("value");
    expect(pickFeeTier(500).tier?.id).toBe("value");
    expect(pickFeeTier(500).exceedsPreviewCaps).toBe(false);
    expect(pickFeeTier(501).tier?.id).toBe("standard");
    expect(pickFeeTier(1000).tier?.feeUsd).toBe(59.99);
    expect(pickFeeTier(1001).tier?.id).toBe("priority");
    expect(pickFeeTier(1500).tier?.feeUsd).toBe(79.99);
  });

  it("does not invent a fee when declared value exceeds verified PSA caps", () => {
    const result = pickFeeTier(250000);
    expect(result.feeStatus).toBe("unverified");
    expect(result.tier).toBeNull();
    expect(result.exceedsPreviewCaps).toBe(true);
  });

  it("picks the cheapest eligible CGC verified standard-card tier", () => {
    expect(pickFeeTier(40, "CGC").tier?.id).toBe("economy");
    expect(pickFeeTier(40, "CGC").tier?.feeUsd).toBe(20);
    expect(pickFeeTier(500, "CGC").tier?.id).toBe("economy");
    expect(pickFeeTier(1000, "CGC").tier?.id).toBe("economy");
    expect(pickFeeTier(1001, "CGC").tier?.id).toBe("standard");
    expect(pickFeeTier(1001, "CGC").tier?.feeUsd).toBe(55);
    expect(pickFeeTier(3000, "CGC").tier?.id).toBe("standard");
    expect(pickFeeTier(3001, "CGC").tier?.id).toBe("express");
    expect(pickFeeTier(10000, "CGC").tier?.id).toBe("express");
    expect(pickFeeTier(10001, "CGC").tier?.id).toBe("walkthrough");
    expect(pickFeeTier(100000, "CGC").tier?.id).toBe("walkthrough");
    expect(pickFeeTier(100001, "CGC").tier?.id).toBe("unlimited-value");
    expect(pickFeeTier(100001, "CGC").tier?.feeUsd).toBe(1300.01);
  });

  it("does not invent an SGC fee while the company is unverified", () => {
    const result = pickFeeTier(40, "SGC");
    expect(result.feeStatus).toBe("unverified");
    expect(result.tier).toBeNull();
    expect(result.exceedsPreviewCaps).toBe(false);
    expect(feesUnverifiedCopy("SGC")).toBe("SGC fees not yet verified");
    expect(SGC_FEES_UNVERIFIED_COPY).toBe("SGC fees not yet verified");
  });
});
