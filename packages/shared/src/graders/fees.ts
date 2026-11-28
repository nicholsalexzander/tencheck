import { DEFAULT_GRADER, type GraderId } from "./ids";

/**
 * Grading-service fee tiers used for submit-or-don't math.
 *
 * Every dollar amount and cap in this file is a **placeholder**. Drop in
 * Grading Lead–verified figures by editing the literals, setting
 * `verified: true`, and pointing `sourceUrl` at the official page. Callers
 * already read `feeUsd` / `maxDeclaredUsd` / shipping `estimateUsd`, so no
 * code changes are required.
 *
 * Swap-in checklist:
 * 1. Replace each number.
 * 2. Set `verified: true` and `sourceUrl` on that tier (or shipping row).
 * 3. Remove the matching `TODO(verify)` comment.
 */

export type FeeTierId = string;

export type FeeTier = {
  id: FeeTierId;
  graderId: GraderId;
  name: string;
  feeUsd: number;
  maxDeclaredUsd: number;
  etaBusinessDays: string;
  verified: boolean;
  sourceUrl: string | null;
};

export type ShippingConfig = {
  estimateUsd: number;
  label: string;
  verified: boolean;
  sourceUrl: string | null;
};

const UNVERIFIED = { verified: false as const, sourceUrl: null };

export const GRADER_FEE_TIERS: Record<GraderId, FeeTier[]> = {
  PSA: [
    {
      id: "value",
      graderId: "PSA",
      name: "Value",
      // TODO(verify): official fee pending Grading Lead source link
      feeUsd: 39.99,
      // TODO(verify): official fee pending Grading Lead source link
      maxDeclaredUsd: 500,
      // TODO(verify): official fee pending Grading Lead source link
      etaBusinessDays: "90–100",
      ...UNVERIFIED,
    },
    {
      id: "standard",
      graderId: "PSA",
      name: "Standard",
      // TODO(verify): official fee pending Grading Lead source link
      feeUsd: 59.99,
      // TODO(verify): official fee pending Grading Lead source link
      maxDeclaredUsd: 1000,
      // TODO(verify): official fee pending Grading Lead source link
      etaBusinessDays: "70–80",
      ...UNVERIFIED,
    },
    {
      id: "priority",
      graderId: "PSA",
      name: "Priority",
      // TODO(verify): official fee pending Grading Lead source link
      feeUsd: 79.99,
      // TODO(verify): official fee pending Grading Lead source link
      maxDeclaredUsd: 1500,
      // TODO(verify): official fee pending Grading Lead source link
      etaBusinessDays: "50–60",
      ...UNVERIFIED,
    },
  ],
  CGC: [
    {
      id: "economy",
      graderId: "CGC",
      name: "Economy",
      // TODO(verify): official fee pending Grading Lead source link
      feeUsd: 20,
      // TODO(verify): official fee pending Grading Lead source link
      maxDeclaredUsd: 500,
      // TODO(verify): official fee pending Grading Lead source link
      etaBusinessDays: "40–60",
      ...UNVERIFIED,
    },
    {
      id: "standard",
      graderId: "CGC",
      name: "Standard",
      // TODO(verify): official fee pending Grading Lead source link
      feeUsd: 30,
      // TODO(verify): official fee pending Grading Lead source link
      maxDeclaredUsd: 1000,
      // TODO(verify): official fee pending Grading Lead source link
      etaBusinessDays: "20–30",
      ...UNVERIFIED,
    },
    {
      id: "express",
      graderId: "CGC",
      name: "Express",
      // TODO(verify): official fee pending Grading Lead source link
      feeUsd: 50,
      // TODO(verify): official fee pending Grading Lead source link
      maxDeclaredUsd: 2500,
      // TODO(verify): official fee pending Grading Lead source link
      etaBusinessDays: "10–15",
      ...UNVERIFIED,
    },
  ],
  SGC: [
    {
      id: "economy",
      graderId: "SGC",
      name: "Economy",
      // TODO(verify): official fee pending Grading Lead source link
      feeUsd: 15,
      // TODO(verify): official fee pending Grading Lead source link
      maxDeclaredUsd: 500,
      // TODO(verify): official fee pending Grading Lead source link
      etaBusinessDays: "30–50",
      ...UNVERIFIED,
    },
    {
      id: "standard",
      graderId: "SGC",
      name: "Standard",
      // TODO(verify): official fee pending Grading Lead source link
      feeUsd: 25,
      // TODO(verify): official fee pending Grading Lead source link
      maxDeclaredUsd: 1000,
      // TODO(verify): official fee pending Grading Lead source link
      etaBusinessDays: "15–25",
      ...UNVERIFIED,
    },
    {
      id: "express",
      graderId: "SGC",
      name: "Express",
      // TODO(verify): official fee pending Grading Lead source link
      feeUsd: 40,
      // TODO(verify): official fee pending Grading Lead source link
      maxDeclaredUsd: 2500,
      // TODO(verify): official fee pending Grading Lead source link
      etaBusinessDays: "5–10",
      ...UNVERIFIED,
    },
  ],
};

/** PSA preview tiers. Same array as `GRADER_FEE_TIERS.PSA`. */
export const FEE_TIERS: FeeTier[] = GRADER_FEE_TIERS.PSA;

export const SHIPPING_LINE_LABEL = "Shipping & insurance (estimate, not verified)";

export const GRADER_SHIPPING: Record<GraderId, ShippingConfig> = {
  PSA: {
    // TODO(verify): official fee pending Grading Lead source link
    estimateUsd: 18,
    label: SHIPPING_LINE_LABEL,
    ...UNVERIFIED,
  },
  CGC: {
    // TODO(verify): official fee pending Grading Lead source link
    estimateUsd: 16,
    label: SHIPPING_LINE_LABEL,
    ...UNVERIFIED,
  },
  SGC: {
    // TODO(verify): official fee pending Grading Lead source link
    estimateUsd: 16,
    label: SHIPPING_LINE_LABEL,
    ...UNVERIFIED,
  },
};

/** Default shipping/insurance line (PSA). Unverified estimate. */
// TODO(verify): official fee pending Grading Lead source link
export const DEFAULT_SHIPPING_ESTIMATE_USD = GRADER_SHIPPING.PSA.estimateUsd;

export const DEFAULT_SHIPPING: ShippingConfig = GRADER_SHIPPING.PSA;

export function shippingFor(grader: GraderId = DEFAULT_GRADER): ShippingConfig {
  return GRADER_SHIPPING[grader];
}

/**
 * Cheapest open tier whose max insured/declared value is at least `declaredUsd`.
 * If the value exceeds every preview cap, return the most expensive listed tier
 * and flag `exceedsPreviewCaps`.
 *
 * Second argument defaults to PSA so existing `pickFeeTier(declaredUsd)` calls
 * keep their previous behaviour.
 */
export function pickFeeTier(
  declaredUsd: number,
  grader: GraderId = DEFAULT_GRADER,
): {
  tier: FeeTier;
  exceedsPreviewCaps: boolean;
} {
  const sorted = [...GRADER_FEE_TIERS[grader]].sort((a, b) => a.feeUsd - b.feeUsd);
  const fit = sorted.find((tier) => declaredUsd <= tier.maxDeclaredUsd);
  if (fit) {
    return { tier: fit, exceedsPreviewCaps: false };
  }
  return { tier: sorted[sorted.length - 1]!, exceedsPreviewCaps: true };
}
