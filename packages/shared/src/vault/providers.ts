import { SAMPLE_PRICES_LABEL } from "../constants";
import type { GraderId } from "../graders/ids";
import type { CompanyGrade } from "../graders/scales";
import { SAMPLE_CARDS, getSampleCard, sampleValuesFor, type SampleCard } from "../sample-prices";
import { valueAtCompanyGrade } from "../verdict";
import { localCalendarDate } from "./date";
import {
  CARD_HEDGE_PROVIDER_ID,
  PRICECHARTING_PROVIDER_ID,
  SAMPLE_PROVIDER_ID,
  type PriceLookupItem,
  type PriceProviderId,
  type PriceQuote,
} from "./types";

export type QuoteContext = {
  asOf?: string;
  now?: Date;
  timeZone?: string;
};

export interface PriceProvider {
  readonly id: string;
  getQuotes(
    items: PriceLookupItem[],
    grader: GraderId,
    grade: number,
    context?: QuoteContext,
  ): Promise<PriceQuote[]>;
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

function fnv1a(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic daily drift in roughly ±2%, seeded by date + card identity.
 * Same inputs always produce the same quote so preview history charts look real.
 */
export function sampleDriftFactor(date: string, cardKey: string): number {
  const rand = mulberry32(fnv1a(`${date}|${cardKey}`))();
  return 0.98 + rand * 0.04;
}

export function sampleCardKey(item: PriceLookupItem): string {
  return (
    item.sampleCardId ||
    [item.name, item.set, item.year ?? "", item.number ?? "", item.variant ?? ""].join("|").toLowerCase()
  );
}

function matchSampleCard(item: PriceLookupItem): SampleCard {
  if (item.sampleCardId) {
    const named = getSampleCard(item.sampleCardId);
    if (named) return named;
  }
  const name = item.name.trim().toLowerCase();
  const set = item.set.trim().toLowerCase();
  const exact = SAMPLE_CARDS.find(
    (card) => card.name.toLowerCase() === name && card.set.toLowerCase() === set,
  );
  if (exact) return exact;
  const byName = SAMPLE_CARDS.find((card) => card.name.toLowerCase() === name);
  if (byName) return byName;
  const byCategory = SAMPLE_CARDS.find((card) => card.category === item.gameOrSport);
  return byCategory ?? SAMPLE_CARDS[0]!;
}

function companyGradeFor(grader: GraderId, grade: number, item: PriceLookupItem): CompanyGrade {
  const tier = item.gradeTier ?? "standard";
  const step = grade;
  if (grader === "CGC" && step >= 10) {
    return {
      grader,
      step: 10,
      tier,
      label: tier === "pristine" ? "CGC 10 Pristine" : "CGC 10 Gem Mint",
      shortLabel: tier === "pristine" ? "CGC 10 Pristine" : "CGC 10",
    };
  }
  if (grader === "SGC" && step >= 10) {
    return {
      grader,
      step: 10,
      tier,
      label: tier === "pristine" ? "SGC 10 Pristine" : "SGC 10 Gem",
      shortLabel: tier === "pristine" ? "SGC 10 Pristine" : "SGC 10",
    };
  }
  return {
    grader,
    step,
    tier: "standard",
    label: item.gradeLabel ?? `${grader} ${step}`,
    shortLabel: `${grader} ${step}`,
  };
}

/**
 * Checked-in SAMPLE prices with a small date-seeded drift.
 * Every quote is labeled sample. Not live market data. No API keys.
 */
export class SampleProvider implements PriceProvider {
  readonly id = SAMPLE_PROVIDER_ID;
  readonly isSample = true as const;
  readonly label = SAMPLE_PRICES_LABEL;

  async getQuotes(
    items: PriceLookupItem[],
    grader: GraderId,
    grade: number,
    context?: QuoteContext,
  ): Promise<PriceQuote[]> {
    const asOf = context?.asOf ?? localCalendarDate(context?.now ?? new Date(), context?.timeZone);
    return items.map((item) => {
      const card = matchSampleCard(item);
      const mapped = companyGradeFor(grader, grade, item);
      const values = sampleValuesFor(card);
      const base = valueAtCompanyGrade(mapped, values);
      const factor = sampleDriftFactor(asOf, sampleCardKey(item));
      return {
        itemId: item.id,
        amount: roundMoney(base * factor),
        currency: "USD" as const,
        grader,
        grade,
        gradeLabel: mapped.shortLabel,
        providerId: SAMPLE_PROVIDER_ID,
        isSample: true as const,
        asOf,
        sourceLabel: SAMPLE_PRICES_LABEL,
      };
    });
  }
}

/**
 * PriceCharting / SportsCardsPro seam. Throws until a licensed key is configured.
 * No keys are shipped.
 */
export class PriceChartingProvider implements PriceProvider {
  readonly id = PRICECHARTING_PROVIDER_ID;
  readonly isSample = false as const;
  readonly label = "PriceCharting (not configured)";

  async getQuotes(_items: PriceLookupItem[], _grader: GraderId, _grade: number): Promise<PriceQuote[]> {
    void _items;
    void _grader;
    void _grade;
    throw new Error(
      "PriceCharting adapter is not configured. No API key is shipped. Set TENCHECK_PRICE_PROVIDER=sample.",
    );
  }
}

/**
 * Card Hedge seam. Throws until a licensed key is configured. No keys are shipped.
 */
export class CardHedgeProvider implements PriceProvider {
  readonly id = CARD_HEDGE_PROVIDER_ID;
  readonly isSample = false as const;
  readonly label = "Card Hedge (not configured)";

  async getQuotes(_items: PriceLookupItem[], _grader: GraderId, _grade: number): Promise<PriceQuote[]> {
    void _items;
    void _grader;
    void _grade;
    throw new Error(
      "Card Hedge adapter is not configured. No API key is shipped. Set TENCHECK_PRICE_PROVIDER=sample.",
    );
  }
}

export function selectPriceProviderId(raw?: string | null): PriceProviderId {
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "pricecharting") return "pricecharting";
  if (v === "cardhedge" || v === "card-hedge" || v === "card_hedge") return "cardhedge";
  return "sample";
}

export function priceProviderFromEnv(
  env: Record<string, string | undefined> = typeof process !== "undefined" ? process.env : {},
): PriceProviderId {
  return selectPriceProviderId(env.TENCHECK_PRICE_PROVIDER ?? env.EXPO_PUBLIC_PRICE_PROVIDER);
}

export function createPriceProvider(id?: PriceProviderId | string | null): PriceProvider {
  const resolved = selectPriceProviderId(id ?? null);
  if (resolved === "pricecharting") return new PriceChartingProvider();
  if (resolved === "cardhedge") return new CardHedgeProvider();
  return new SampleProvider();
}

export function getPriceProvider(
  env: Record<string, string | undefined> = typeof process !== "undefined" ? process.env : {},
): PriceProvider {
  return createPriceProvider(priceProviderFromEnv(env));
}
