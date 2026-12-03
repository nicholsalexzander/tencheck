import { afterEach, describe, expect, it } from "vitest";
import { SAMPLE_PRICES_LABEL } from "../constants";
import { requireSampleCard } from "../sample-prices";
import { valueAtCompanyGrade } from "../verdict";
import { mapInternalGrade } from "../graders/scales";
import {
  CardHedgeProvider,
  PriceChartingProvider,
  SampleProvider,
  createPriceProvider,
  getPriceProvider,
  priceProviderFromEnv,
  sampleCardKey,
  sampleDriftFactor,
  selectPriceProviderId,
} from "./providers";
import type { PriceLookupItem } from "./types";

const KEYS = ["TENCHECK_PRICE_PROVIDER", "EXPO_PUBLIC_PRICE_PROVIDER"] as const;
const original = Object.fromEntries(KEYS.map((k) => [k, process.env[k]])) as Record<
  (typeof KEYS)[number],
  string | undefined
>;

afterEach(() => {
  for (const key of KEYS) {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }
});

const charizard: PriceLookupItem = {
  id: "item-1",
  name: "Charizard Holo",
  set: "Base Set",
  year: 1999,
  number: "4",
  variant: "Unlimited Holo",
  gameOrSport: "pokemon",
  sampleCardId: "charizard-base-holo",
  gradeTier: "standard",
  gradeLabel: "PSA 9",
};

describe("sample provider determinism", () => {
  it("labels every quote as sample and uses SAMPLE_PRICES_LABEL", async () => {
    const quotes = await new SampleProvider().getQuotes([charizard], "PSA", 9, { asOf: "2026-11-28" });
    expect(quotes).toHaveLength(1);
    expect(quotes[0]!.isSample).toBe(true);
    expect(quotes[0]!.sourceLabel).toBe(SAMPLE_PRICES_LABEL);
    expect(quotes[0]!.providerId).toBe("sample");
    expect(quotes[0]!.currency).toBe("USD");
  });

  it("returns the same amount for the same date + card", async () => {
    const provider = new SampleProvider();
    const a = await provider.getQuotes([charizard], "PSA", 9, { asOf: "2026-01-15" });
    const b = await provider.getQuotes([charizard], "PSA", 9, { asOf: "2026-01-15" });
    expect(a[0]!.amount).toBe(b[0]!.amount);
  });

  it("drifts across days while staying near the sample anchor", async () => {
    const provider = new SampleProvider();
    const card = requireSampleCard("charizard-base-holo");
    const mapped = mapInternalGrade(9, "PSA");
    const anchor = valueAtCompanyGrade(mapped, {
      ...card,
      cardId: card.id,
      cardName: card.name,
      sample: true,
      label: SAMPLE_PRICES_LABEL,
    });
    const amounts = new Set<number>();
    for (const day of ["2026-01-01", "2026-01-02", "2026-06-15", "2026-12-31"]) {
      const [quote] = await provider.getQuotes([charizard], "PSA", 9, { asOf: day });
      amounts.add(quote!.amount);
      expect(quote!.amount).toBeGreaterThan(anchor * 0.97);
      expect(quote!.amount).toBeLessThan(anchor * 1.03);
    }
    expect(amounts.size).toBeGreaterThan(1);
  });

  it("looks up the item's grader, not PSA by default", async () => {
    const provider = new SampleProvider();
    const psa = await provider.getQuotes([charizard], "PSA", 10, { asOf: "2026-11-28" });
    const cgc = await provider.getQuotes([{ ...charizard, gradeTier: "standard" }], "CGC", 10, {
      asOf: "2026-11-28",
    });
    const sgc = await provider.getQuotes([charizard], "SGC", 10, { asOf: "2026-11-28" });
    expect(cgc[0]!.amount).not.toBe(psa[0]!.amount);
    expect(sgc[0]!.amount).not.toBe(psa[0]!.amount);
    expect(cgc[0]!.grader).toBe("CGC");
    expect(sgc[0]!.grader).toBe("SGC");
  });

  it("seeds drift by date and card key", () => {
    const key = sampleCardKey(charizard);
    expect(sampleDriftFactor("2026-01-01", key)).toBe(sampleDriftFactor("2026-01-01", key));
    expect(sampleDriftFactor("2026-01-01", key)).not.toBe(sampleDriftFactor("2026-01-02", key));
  });

  it("does not quote Charizard prices for an unidentified card", async () => {
    const [quote] = await new SampleProvider().getQuotes(
      [
        {
          id: "item-unknown",
          name: "Unidentified card",
          set: "Unknown",
          year: null,
          number: null,
          variant: null,
          gameOrSport: "unknown",
          sampleCardId: null,
        },
      ],
      "PSA",
      9,
      { asOf: "2026-11-28" },
    );
    expect(quote!.amount).toBe(0);
    const [charizardQuote] = await new SampleProvider().getQuotes([charizard], "PSA", 9, {
      asOf: "2026-11-28",
    });
    expect(charizardQuote!.amount).toBeGreaterThan(0);
    expect(quote!.amount).not.toBe(charizardQuote!.amount);
  });
});

describe("provider registry", () => {
  it("defaults to sample", () => {
    expect(selectPriceProviderId(undefined)).toBe("sample");
    expect(selectPriceProviderId("")).toBe("sample");
    expect(selectPriceProviderId("unknown")).toBe("sample");
    expect(createPriceProvider().id).toBe("sample");
  });

  it("swaps by config / env without code changes", () => {
    expect(createPriceProvider("pricecharting")).toBeInstanceOf(PriceChartingProvider);
    expect(createPriceProvider("cardhedge")).toBeInstanceOf(CardHedgeProvider);
    expect(createPriceProvider("sample")).toBeInstanceOf(SampleProvider);
    expect(priceProviderFromEnv({ TENCHECK_PRICE_PROVIDER: "cardhedge" })).toBe("cardhedge");
    expect(priceProviderFromEnv({ EXPO_PUBLIC_PRICE_PROVIDER: "pricecharting" })).toBe("pricecharting");
  });

  it("reads process env in getPriceProvider", () => {
    process.env.TENCHECK_PRICE_PROVIDER = "pricecharting";
    expect(getPriceProvider().id).toBe("pricecharting");
    process.env.TENCHECK_PRICE_PROVIDER = "sample";
    expect(getPriceProvider().id).toBe("sample");
  });

  it("stubs throw not configured and ship no keys", async () => {
    await expect(new PriceChartingProvider().getQuotes([charizard], "PSA", 9)).rejects.toThrow(/not configured/i);
    await expect(new CardHedgeProvider().getQuotes([charizard], "PSA", 9)).rejects.toThrow(/not configured/i);
    expect(process.env.PRICECHARTING_API_KEY).toBeUndefined();
    expect(process.env.CARD_HEDGE_API_KEY).toBeUndefined();
  });
});
