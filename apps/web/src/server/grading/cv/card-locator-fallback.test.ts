import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { cvPrechecks, firstFailingReason } from "@tencheck/shared";
import {
  FAINT_FALLBACK_ENV,
  FAST_CANDIDATES_ENV,
  SIDE_SUPPORT_MIN,
  faintFallbackActive,
  fastCandidatesActive,
  quadIoU,
  type Quad,
} from "./card-locator";
import {
  cardBackInnerBorder,
  cardInOpaqueSleeve,
  cardInToploader,
  cardOn4x6Print,
  cardOnCardboard,
  cardOnDark,
  faintCardOnGrey,
  screenshotCropCard,
  screenshotCropJpeg,
} from "./card-locator.test.helpers";
import { SLEEVE_BAND_ENV, inspectCacheKey, inspectCardImage } from "./card-vision";
import { decodeImage, encodeJpeg } from "./image";

const FX = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const reasonOf = (precheck: unknown) => firstFailingReason(precheck, { cv_prechecks: cvPrechecks() });

const savedFaint = process.env[FAINT_FALLBACK_ENV];
const savedFast = process.env[FAST_CANDIDATES_ENV];
const savedSleeve = process.env[SLEEVE_BAND_ENV];
afterEach(() => {
  if (savedFaint === undefined) delete process.env[FAINT_FALLBACK_ENV];
  else process.env[FAINT_FALLBACK_ENV] = savedFaint;
  if (savedFast === undefined) delete process.env[FAST_CANDIDATES_ENV];
  else process.env[FAST_CANDIDATES_ENV] = savedFast;
  if (savedSleeve === undefined) delete process.env[SLEEVE_BAND_ENV];
  else process.env[SLEEVE_BAND_ENV] = savedSleeve;
});

describe("feature switches (a vs c bisect)", () => {
  it("faint fallback is on by default; fast candidates is off; both change the cache key", () => {
    expect(faintFallbackActive({})).toBe(true);
    expect(faintFallbackActive({ [FAINT_FALLBACK_ENV]: "0" })).toBe(false);
    expect(fastCandidatesActive({})).toBe(false);
    expect(fastCandidatesActive({ [FAST_CANDIDATES_ENV]: "1" })).toBe(true);
    const buf = Buffer.from("fallback-cache");
    const a = inspectCacheKey(buf, "front", { ...process.env, [FAINT_FALLBACK_ENV]: "1", [FAST_CANDIDATES_ENV]: "0" });
    const b = inspectCacheKey(buf, "front", { ...process.env, [FAINT_FALLBACK_ENV]: "0", [FAST_CANDIDATES_ENV]: "0" });
    const c = inspectCacheKey(buf, "front", { ...process.env, [FAINT_FALLBACK_ENV]: "1", [FAST_CANDIDATES_ENV]: "1" });
    expect(a).not.toBe(b);
    expect(a).not.toBe(c);
  });
});

describe("inner printed border", () => {
  it("does not lock onto the inner card-aspect rectangle", () => {
    const { png, gt, inner } = cardBackInnerBorder();
    const result = inspectCardImage(png, "back");
    if (result.ok) {
      expect(quadIoU(result.quad.points as unknown as Quad, inner)).toBeLessThan(0.75);
      expect(quadIoU(result.quad.points as unknown as Quad, gt)).toBeGreaterThan(0.8);
      expect(result.precheck.card_like.outline_confident).toBe(true);
    } else {
      expect(result.photo.quad_detected).toBe(false);
    }
  });
});

describe("card in a sleeve", () => {
  it("sleeve-band still vetoes a 1.08× opaque sleeve (synthetic)", () => {
    process.env[SLEEVE_BAND_ENV] = "1";
    const { png, gt } = cardInOpaqueSleeve();
    const result = inspectCardImage(png, "front");
    if (result.ok) {
      expect(quadIoU(result.quad.points as unknown as Quad, gt)).toBeGreaterThan(0.85);
    } else {
      expect(result.precheck?.card_like.sleeve_band).toBe(true);
      expect(reasonOf(result.precheck)).toBe("precheck_sleeve_band");
    }
  });

  it("sleeve-sample1p06.jpg flag on is still a sleeve-band retake", () => {
    process.env[SLEEVE_BAND_ENV] = "1";
    const result = inspectCardImage(readFileSync(join(FX, "sleeve-sample1p06.jpg")), "front");
    expect(result.ok).toBe(false);
    expect(result.precheck?.card_like.outline_confident).toBe(false);
    expect(result.precheck?.card_like.sleeve_band).toBe(true);
    expect(reasonOf(result.precheck)).toBe("precheck_sleeve_band");
  });
});

describe("screenshot crop", () => {
  it("a tight crop of a card on a screen still fails the screenshot precheck", () => {
    const result = inspectCardImage(screenshotCropCard(), "front");
    expect(reasonOf(result.precheck)).toBe("precheck_screen");
  });

  it("a screenshot crop at JPEG q72 does not get a confident fallback quad", () => {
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
    const { png, gt, print } = cardOn4x6Print();
    const result = inspectCardImage(png, "front");
    if (result.diagnostics?.used_fallback) {
      expect(result.precheck?.card_like.outline_confident).toBe(false);
    }
    if (result.ok && result.precheck.card_like.outline_confident) {
      expect(quadIoU(result.quad.points as unknown as Quad, gt)).toBeGreaterThan(0.85);
      expect(quadIoU(result.quad.points as unknown as Quad, print)).toBeLessThan(0.75);
    }
  });

  it("a card in a toploader does not get a confident fallback quad", () => {
    const { png, gt, holder } = cardInToploader();
    const result = inspectCardImage(png, "front");
    if (result.diagnostics?.used_fallback) {
      expect(result.precheck?.card_like.outline_confident).toBe(false);
    }
    if (result.ok && result.precheck.card_like.outline_confident) {
      expect(quadIoU(result.quad.points as unknown as Quad, gt)).toBeGreaterThan(0.85);
      expect(quadIoU(result.quad.points as unknown as Quad, holder)).toBeLessThan(0.9);
    }
  });
});

describe("JPEG q65 re-encode", () => {
  it("a high-contrast card main already locates stays confident after JPEG q65", () => {
    const { png, gt } = cardOnDark();
    const jpg = encodeJpeg(decodeImage(png), 65);
    const result = inspectCardImage(jpg, "front");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.precheck.card_like.outline_confident).toBe(true);
    expect(result.diagnostics?.edge_support_min ?? 0).toBeGreaterThanOrEqual(SIDE_SUPPORT_MIN);
    expect(quadIoU(result.quad.points as unknown as Quad, gt)).toBeGreaterThan(0.8);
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
