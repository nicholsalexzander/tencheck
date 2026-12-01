import { z } from "zod";
import { DEFAULT_GRADER, type GraderId } from "./ids";
import rawFees from "./grader-fees.json";

/**
 * Grading-service fees typed against docs/grading/grader-fees.json
 * (copied to this folder so web and Expo can import it). The JSON is the
 * single source: grader, tier, price_usd, max_declared_value_usd, turnaround,
 * notes, source_url, checked_date, verified.
 *
 * Auto-pick only uses verified:true rows that apply to a standard trading card
 * and whose minCards is met (default scan is one card, so CGC Bulk stays out).
 * verified:false rows stay in the catalog and are never used as a real fee.
 */

const graderIdSchema = z.enum(["PSA", "CGC", "SGC"]);

export const graderFeeRecordSchema = z.object({
  grader: graderIdSchema,
  tier: z.string(),
  price_usd: z.number().nullable(),
  max_declared_value_usd: z.number().nullable(),
  turnaround: z.string().nullable(),
  notes: z.string(),
  source_url: z.string(),
  checked_date: z.string(),
  verified: z.boolean(),
});

export type GraderFeeRecord = z.infer<typeof graderFeeRecordSchema>;

const membershipSchema = z.object({
  required_to_submit: z.union([z.boolean(), z.null()]),
  notes: z.string(),
  source_url: z.string(),
  checked_date: z.string(),
  verified: z.boolean(),
});

const graderFeesFileSchema = z.object({
  checked_date: z.string(),
  disclaimer: z.string(),
  membership: z.record(graderIdSchema, membershipSchema),
  card_type_fee_differences: z.record(graderIdSchema, z.string()),
  tiers: z.array(graderFeeRecordSchema),
  scales: z.record(z.string(), z.unknown()),
});

export const GRADER_FEES_FILE = graderFeesFileSchema.parse(rawFees);

export const GRADER_FEE_RECORDS: GraderFeeRecord[] = GRADER_FEES_FILE.tiers;

export const GRADER_MEMBERSHIP = GRADER_FEES_FILE.membership as Record<
  GraderId,
  z.infer<typeof membershipSchema>
>;
export const CARD_TYPE_FEE_DIFFERENCES = GRADER_FEES_FILE.card_type_fee_differences as Record<
  GraderId,
  string
>;

export type FeeTierId = string;

export type FeeTier = {
  id: FeeTierId;
  graderId: GraderId;
  name: string;
  /** JSON `tier`. */
  tier: string;
  feeUsd: number;
  /** JSON `price_usd` (null when the company has no readable official price). */
  price_usd: number | null;
  maxDeclaredUsd: number | null;
  max_declared_value_usd: number | null;
  etaBusinessDays: string | null;
  turnaround: string | null;
  notes: string;
  sourceUrl: string;
  source_url: string;
  checkedDate: string;
  checked_date: string;
  verified: boolean;
  /** 1 for a single card. CGC Bulk is 25. */
  minCards: number;
  appliesToStandardTradingCard: boolean;
};

export type ShippingConfig = {
  estimateUsd: number;
  label: string;
  verified: boolean;
  sourceUrl: string | null;
};

export type FeePickOk = {
  status: "ok";
  feeStatus: "ok";
  tier: FeeTier;
  exceedsVerifiedCaps: false;
  exceedsPreviewCaps: false;
};

export type FeePickUnverified = {
  status: "unverified";
  feeStatus: "unverified";
  tier: null;
  exceedsVerifiedCaps: boolean;
  exceedsPreviewCaps: boolean;
};

export type FeePick = FeePickOk | FeePickUnverified;

function slugTier(_grader: GraderId, name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function minCardsFor(record: GraderFeeRecord): number {
  if (record.tier === "Bulk" || /25-card minimum/i.test(record.notes)) return 25;
  return 1;
}

function appliesToStandardTradingCard(record: GraderFeeRecord): boolean {
  const blob = `${record.tier}\n${record.notes}`;
  if (/jumbo/i.test(blob)) return false;
  if (/oversized/i.test(blob)) return false;
  if (/reholder/i.test(blob)) return false;
  if (/not the standard-size/i.test(record.notes)) return false;
  if (/not auto-selectable for standard-size/i.test(record.notes)) return false;
  return true;
}

export function toFeeTier(record: GraderFeeRecord): FeeTier {
  const feeUsd = record.price_usd ?? 0;
  return {
    id: slugTier(record.grader, record.tier),
    graderId: record.grader,
    name: record.tier,
    tier: record.tier,
    feeUsd,
    price_usd: record.price_usd,
    maxDeclaredUsd: record.max_declared_value_usd,
    max_declared_value_usd: record.max_declared_value_usd,
    etaBusinessDays: record.turnaround,
    turnaround: record.turnaround,
    notes: record.notes,
    sourceUrl: record.source_url,
    source_url: record.source_url,
    checkedDate: record.checked_date,
    checked_date: record.checked_date,
    verified: record.verified,
    minCards: minCardsFor(record),
    appliesToStandardTradingCard: appliesToStandardTradingCard(record),
  };
}

export const ALL_FEE_TIERS: FeeTier[] = GRADER_FEE_RECORDS.map(toFeeTier);

export const GRADER_FEE_TIERS: Record<GraderId, FeeTier[]> = {
  PSA: ALL_FEE_TIERS.filter((tier) => tier.graderId === "PSA"),
  CGC: ALL_FEE_TIERS.filter((tier) => tier.graderId === "CGC"),
  SGC: ALL_FEE_TIERS.filter((tier) => tier.graderId === "SGC"),
};

/** PSA catalog including unverified high-value rows. Never auto-pick those. */
export const FEE_TIERS: FeeTier[] = GRADER_FEE_TIERS.PSA;

/** Generic copy for any grader whose auto-pickable fees are unverified. */
export function feesUnverifiedCopy(grader: GraderId): string {
  return `${grader} fees not yet verified`;
}

export function autoSelectableTiers(
  grader: GraderId,
  opts?: { cardCount?: number },
): FeeTier[] {
  const cardCount = opts?.cardCount ?? 1;
  return GRADER_FEE_TIERS[grader].filter((tier) => {
    if (!tier.verified) return false;
    if (tier.price_usd == null) return false;
    if (!tier.appliesToStandardTradingCard) return false;
    if (tier.minCards > cardCount) return false;
    return true;
  });
}

function effectiveFeeUsd(tier: FeeTier, declaredUsd: number): number {
  const base = tier.price_usd ?? tier.feeUsd;
  if (/1%\s+of\s+(FMV|fair market)/i.test(tier.notes)) {
    return Math.round((base + 0.01 * declaredUsd) * 100) / 100;
  }
  return base;
}

function coversDeclared(tier: FeeTier, declaredUsd: number): boolean {
  if (tier.max_declared_value_usd == null) return true;
  return declaredUsd <= tier.max_declared_value_usd;
}

/**
 * Cheapest verified, standard-card tier whose max declared value covers
 * `declaredUsd` and whose minCards is met. Never returns a verified:false row.
 */
export function pickFeeTier(
  declaredUsd: number,
  grader: GraderId = DEFAULT_GRADER,
  opts?: { cardCount?: number },
): FeePick {
  const eligible = autoSelectableTiers(grader, opts)
    .filter((tier) => coversDeclared(tier, declaredUsd))
    .sort((a, b) => effectiveFeeUsd(a, declaredUsd) - effectiveFeeUsd(b, declaredUsd));
  const fit = eligible[0];
  if (fit) {
    const feeUsd = effectiveFeeUsd(fit, declaredUsd);
    return {
      status: "ok",
      feeStatus: "ok",
      tier: { ...fit, feeUsd },
      exceedsVerifiedCaps: false,
      exceedsPreviewCaps: false,
    };
  }
  const hasAnyAuto = autoSelectableTiers(grader, opts).length > 0;
  return {
    status: "unverified",
    feeStatus: "unverified",
    tier: null,
    exceedsVerifiedCaps: hasAnyAuto,
    exceedsPreviewCaps: hasAnyAuto,
  };
}

export const SHIPPING_LINE_LABEL = "Shipping & insurance (estimate, not verified)";

/** Shipping add-ons are not in the official fee JSON and stay unverified. */
export const GRADER_SHIPPING: Record<GraderId, ShippingConfig> = {
  PSA: {
    estimateUsd: 18,
    label: SHIPPING_LINE_LABEL,
    verified: false,
    sourceUrl: null,
  },
  CGC: {
    estimateUsd: 16,
    label: SHIPPING_LINE_LABEL,
    verified: false,
    sourceUrl: null,
  },
  SGC: {
    estimateUsd: 16,
    label: SHIPPING_LINE_LABEL,
    verified: false,
    sourceUrl: null,
  },
};

export const DEFAULT_SHIPPING_ESTIMATE_USD = GRADER_SHIPPING.PSA.estimateUsd;
export const DEFAULT_SHIPPING: ShippingConfig = GRADER_SHIPPING.PSA;

export function shippingFor(grader: GraderId = DEFAULT_GRADER): ShippingConfig {
  return GRADER_SHIPPING[grader];
}
