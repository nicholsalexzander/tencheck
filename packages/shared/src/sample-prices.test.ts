import { describe, expect, it } from "vitest";
import { SAMPLE_PRICES_LABEL } from "./constants";
import {
  PRICECHARTING_FEED_NOTE,
  SAMPLE_CARDS,
  displayValuesFor,
  requireSampleCard,
  sampleValuesFor,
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
});
