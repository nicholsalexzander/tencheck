import { afterEach, describe, expect, it } from "vitest";
import { cvPrechecks, firstFailingReason } from "@tencheck/shared";
import { FAINT_FALLBACK_ENV, quadIoU, type Quad } from "./card-locator";
import {
  cardInToploader,
  cardOn4x6Print,
  cardOnCardboard,
  faintCardOnGrey,
  screenshotCropJpeg,
} from "./card-locator.test.helpers";
import { SLEEVE_BAND_ENV, inspectCardImage } from "./card-vision";

const reasonOf = (precheck: unknown) => firstFailingReason(precheck, { cv_prechecks: cvPrechecks() });

const savedFaint = process.env[FAINT_FALLBACK_ENV];
const savedSleeve = process.env[SLEEVE_BAND_ENV];
afterEach(() => {
  if (savedFaint === undefined) delete process.env[FAINT_FALLBACK_ENV];
  else process.env[FAINT_FALLBACK_ENV] = savedFaint;
  if (savedSleeve === undefined) delete process.env[SLEEVE_BAND_ENV];
  else process.env[SLEEVE_BAND_ENV] = savedSleeve;
});

describe("screenshot crop JPEG q72", () => {
  it("does not get a confident fallback quad", () => {
    const result = inspectCardImage(screenshotCropJpeg(72), "front");
    if (result.diagnostics?.used_fallback) {
      expect(result.precheck?.card_like.outline_confident).toBe(false);
    }
    expect(result.precheck?.card_like.outline_confident).toBe(false);
    expect(["precheck_screen", "precheck_not_card_like", "precheck_card_not_found"]).toContain(
      reasonOf(result.precheck),
    );
  });
});

describe("fallback must not lock onto lookalikes", () => {
  it("a card on a 4x6 print over a table does not get a confident fallback quad", () => {
    const { png } = cardOn4x6Print();
    const result = inspectCardImage(png, "front", { skipMainLocate: true });
    if (result.diagnostics?.used_fallback) {
      expect(result.precheck?.card_like.outline_confident).toBe(false);
    }
    expect(result.precheck?.card_like.outline_confident).not.toBe(true);
  });

  it("a card in a toploader does not get a confident fallback quad", () => {
    const { png } = cardInToploader();
    const result = inspectCardImage(png, "front", { skipMainLocate: true });
    if (result.diagnostics?.used_fallback) {
      expect(result.precheck?.card_like.outline_confident).toBe(false);
    }
    expect(result.precheck?.card_like.outline_confident).not.toBe(true);
  });
});

describe("brown cardboard and light grey (location, sleeve-band isolated)", () => {
  it("locates the cream card on cardboard and the light-bordered card on grey", () => {
    process.env[SLEEVE_BAND_ENV] = "0";
    for (const { png, gt } of [cardOnCardboard(), faintCardOnGrey()]) {
      const result = inspectCardImage(png, "front");
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(result.precheck.card_like.outline_confident).toBe(true);
      expect(quadIoU(result.quad.points as unknown as Quad, gt)).toBeGreaterThan(0.85);
    }
  });

  it("still locates those synthetics with the low-contrast fallback off (main path)", () => {
    process.env[SLEEVE_BAND_ENV] = "0";
    process.env[FAINT_FALLBACK_ENV] = "0";
    for (const { png, gt } of [cardOnCardboard(), faintCardOnGrey()]) {
      const result = inspectCardImage(png, "front");
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(result.precheck.card_like.outline_confident).toBe(true);
      expect(quadIoU(result.quad.points as unknown as Quad, gt)).toBeGreaterThan(0.85);
    }
  });
});
