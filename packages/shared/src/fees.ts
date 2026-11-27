/**
 * Published grading-service fee tiers used for submit-or-don't math.
 * Source: official pricing page via research/price-sources.md, checked 2026-11-27.
 * Names Value / Standard / Priority verified. Higher unpublished-name tiers are out of preview scope.
 */
export type FeeTierId = "value" | "standard" | "priority";

export type FeeTier = {
  id: FeeTierId;
  name: string;
  feeUsd: number;
  maxDeclaredUsd: number;
  etaBusinessDays: string;
};

export const FEE_TIERS: FeeTier[] = [
  {
    id: "value",
    name: "Value",
    feeUsd: 39.99,
    maxDeclaredUsd: 500,
    etaBusinessDays: "90–100",
  },
  {
    id: "standard",
    name: "Standard",
    feeUsd: 59.99,
    maxDeclaredUsd: 1000,
    etaBusinessDays: "70–80",
  },
  {
    id: "priority",
    name: "Priority",
    feeUsd: 79.99,
    maxDeclaredUsd: 1500,
    etaBusinessDays: "50–60",
  },
];

/** Default shipping/insurance line. Configurable. Unverified estimate. */
export const DEFAULT_SHIPPING_ESTIMATE_USD = 18;

export const SHIPPING_LINE_LABEL = "Shipping & insurance (estimate, not verified)";

export type ShippingConfig = {
  estimateUsd: number;
  label: string;
};

export const DEFAULT_SHIPPING: ShippingConfig = {
  estimateUsd: DEFAULT_SHIPPING_ESTIMATE_USD,
  label: SHIPPING_LINE_LABEL,
};

/**
 * Cheapest open tier whose max insured/declared value is at least `declaredUsd`.
 * If the value exceeds every preview cap, return Priority and flag `exceedsPreviewCaps`.
 */
export function pickFeeTier(declaredUsd: number): {
  tier: FeeTier;
  exceedsPreviewCaps: boolean;
} {
  const sorted = [...FEE_TIERS].sort((a, b) => a.feeUsd - b.feeUsd);
  const fit = sorted.find((tier) => declaredUsd <= tier.maxDeclaredUsd);
  if (fit) {
    return { tier: fit, exceedsPreviewCaps: false };
  }
  return { tier: sorted[sorted.length - 1]!, exceedsPreviewCaps: true };
}
