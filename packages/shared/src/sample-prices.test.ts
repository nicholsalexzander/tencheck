import { describe, expect, it } from "vitest";
import { SAMPLE_PRICES_LABEL } from "./constants";
import {
  NO_SAMPLE_PRICES_LABEL,
  PRICECHARTING_FEED_NOTE,
  SAMPLE_CARDS,
  UNIDENTIFIED_CARD_NAME,
  displayValuesFor,
  hasSamplePrices,
  identifiedSampleCard,
  requireSampleCard,
  sampleValuesFor,
  scanCardValues,
  unidentifiedSampleValues,
} from "./sample-prices";

describe("sample prices", () => {
  it("labels every card as sample prices and includes CGC/SGC columns", () => {
    expect(SAMPLE_CARDS.length).toBeGreaterThan(0);
    for (const card of SAMPLE_CARDS) {
      const values = sampleValuesFor(card);
      expect(values.sample).toBe(true);
      expect(values.label).toBe(SAMPLE_PRICES_LABEL);
      expect(values.psa9).toBe(card.grade9);
      expect(values.psa10).toBe(card.grade10);
      expect(values.cgc9).toBeGreaterThan(0);
      expect(values.cgc10).toBeGreaterThan(0);
      expect(values.cgcPristine10).toBeGreaterThanOrEqual(values.cgc10);
      expect(values.sgc9).toBeGreaterThan(0);
      expect(values.sgc10).toBeGreaterThan(0);
      expect(values.sgcPristine10).toBeGreaterThanOrEqual(values.sgc10);
    }
  });

  it("keeps PSA chip labels for the default grader", () => {
    const values = sampleValuesFor(requireSampleCard("griffey-1989-ud"));
    expect(displayValuesFor(values).nineLabel).toBe("PSA 9");
    expect(displayValuesFor(values, "CGC").nineLabel).toBe("CGC 9");
    expect(displayValuesFor(values, "SGC").tenLabel).toBe("SGC 10");
  });

  it("notes PriceCharting CGC/SGC fields for a future feed without wiring one", () => {
    expect(PRICECHARTING_FEED_NOTE).toMatch(/PriceCharting/);
    expect(PRICECHARTING_FEED_NOTE).toMatch(/no API keys/i);
  });

  it("does not invent a Charizard identity when the card id is unknown", () => {
    expect(identifiedSampleCard({})).toBeUndefined();
    expect(identifiedSampleCard({ cardId: "not-a-real-card" })).toBeUndefined();
    expect(identifiedSampleCard({ identification: { notes: "Charizard Holo" } })).toBeUndefined();
    const values = scanCardValues({});
    expect(values.cardName).toBe(UNIDENTIFIED_CARD_NAME);
    expect(values.cardName).not.toMatch(/Charizard/i);
    expect(values.cardId).toBe("");
    expect(values.raw).toBe(0);
    expect(values.grade9).toBe(0);
    expect(values.grade10).toBe(0);
    expect(values.label).toBe(NO_SAMPLE_PRICES_LABEL);
    expect(hasSamplePrices(values.cardId)).toBe(false);
    expect(unidentifiedSampleValues().cardName).toBe(UNIDENTIFIED_CARD_NAME);
  });

  it("uses a known sample card id from the request or grader notes", () => {
    expect(identifiedSampleCard({ cardId: "griffey-1989-ud" })?.name).toBe("Ken Griffey Jr. Rookie");
    expect(scanCardValues({ identification: { notes: "gengar-fossil-holo" } }).cardName).toBe("Gengar Holo");
    expect(hasSamplePrices("charizard-base-holo")).toBe(true);
  });
});
