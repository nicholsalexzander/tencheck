import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { GRADE_RULES, cvPrechecks, firstFailingReason } from "@tencheck/shared";
import {
  EDGE_ABS_FLOOR,
  EDGE_HYSTERESIS,
  FALLBACK_BUDGET_MS,
  FALLBACK_DET_LONG_PX,
  FALLBACK_TABLE_MAX_PCT,
  MEAN_SUPPORT_MIN,
  PAIR_SEP_MAX_FRAC,
  PERCENTILE_BINS,
  QUAD_DEDUP_PX,
  SIDE_SUPPORT_MIN,
  SIZE_PRIOR_PCT,
  matchesLongSidePrior,
  quadIoU,
  type Quad,
} from "./card-locator";
import {
  cardOnCardboard,
  cardboardRaster,
  faintCardOnGrey,
  lumaRgb,
  pokemonLikeCardOnWood,
} from "./card-locator.test.helpers";
import { SLEEVE_BAND_ENV, inspectCacheKey, inspectCardImage } from "./card-vision";
import { syntheticCardPng } from "./synthetic";

const FX = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const reasonOf = (precheck: unknown) => firstFailingReason(precheck, { cv_prechecks: cvPrechecks() });

// Location-only: cream printed borders measure like the sleeve-band assumption (luma ≥ 200,
// inner print window at ~1.08–1.13×). Sleeve-band vetoes are covered in card-locator-fallback
// and card-locator-sleeve tests.
const savedSleeve = process.env[SLEEVE_BAND_ENV];
afterEach(() => {
  if (savedSleeve === undefined) delete process.env[SLEEVE_BAND_ENV];
  else process.env[SLEEVE_BAND_ENV] = savedSleeve;
});
function locateOnly(): void {
  process.env[SLEEVE_BAND_ENV] = "0";
}

describe("detection gates (unchanged)", () => {
  it("keeps the support, size-prior, and cache-key contracts", () => {
    expect(SIDE_SUPPORT_MIN).toBe(0.5);
    expect(MEAN_SUPPORT_MIN).toBe(0.65);
    expect(SIZE_PRIOR_PCT).toBe(8);
    expect(EDGE_ABS_FLOOR).toBe(8);
    expect(EDGE_HYSTERESIS).toBe(0.45);
    expect(PAIR_SEP_MAX_FRAC).toBe(0.92);
    expect(QUAD_DEDUP_PX).toBe(3);
    expect(PERCENTILE_BINS).toBe(2048);
    expect(FALLBACK_TABLE_MAX_PCT).toBe(3);
    expect(FALLBACK_DET_LONG_PX).toBe(400);
    expect(FALLBACK_BUDGET_MS).toBe(1500);
    expect(matchesLongSidePrior(1623, 1623)).toBe(true);
    expect(matchesLongSidePrior(1623 * 1.08, 1623)).toBe(true);
    expect(matchesLongSidePrior(1623 * 1.081, 1623)).toBe(false);
    const buf = Buffer.from("size-prior-cache");
    const none = inspectCacheKey(buf, "front");
    const seeded = inspectCacheKey(buf, "front", process.env, GRADE_RULES, 1623);
    expect(none).not.toBe(seeded);
    expect(seeded).toContain("sp1623");
  });
});

describe("faint edges: light card on light grey", () => {
  it("locates a light-bordered card on a light grey table with support ≥ 0.5", () => {
    locateOnly();
    const { png, gt } = faintCardOnGrey();
    const result = inspectCardImage(png, "front");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.precheck.card_like.outline_confident).toBe(true);
    expect(result.diagnostics?.edge_support_min ?? 0).toBeGreaterThanOrEqual(SIDE_SUPPORT_MIN);
    expect(quadIoU(result.quad.points as unknown as Quad, gt)).toBeGreaterThan(0.85);
    expect(reasonOf(result.precheck)).toBeNull();
  });
});

describe("chroma edges: cream card on brown/tan cardboard", () => {
  it("card vs cardboard luma is inside the flood-fill delta, but chroma locates the card", () => {
    const cream = lumaRgb(236, 228, 210);
    const board = lumaRgb(240, 205, 155);
    expect(Math.abs(cream - board)).toBeLessThanOrEqual(22);

    locateOnly();
    const { png, gt } = cardOnCardboard();
    const bg = cardboardRaster();
    expect(Math.abs(lumaRgb(bg.data[0]!, bg.data[1]!, bg.data[2]!) - cream)).toBeLessThan(40);

    const result = inspectCardImage(png, "front");
    expect(result.ok, "chroma/sat edges should find the card on cardboard").toBe(true);
    if (!result.ok) return;
    expect(result.precheck.card_like.outline_confident).toBe(true);
    expect(result.diagnostics?.edge_support_min ?? 0).toBeGreaterThanOrEqual(SIDE_SUPPORT_MIN);
    expect(quadIoU(result.quad.points as unknown as Quad, gt)).toBeGreaterThan(0.85);
    expect(result.photo.frame_margin_pct).toBeGreaterThan(1);
    expect(reasonOf(result.precheck)).toBeNull();
  });
});

describe("no-wrong-outline", () => {
  it("does not lock onto a Nidoqueen-style art inset or a Zorua-style text box", () => {
    const { png, gt, art, text } = pokemonLikeCardOnWood();
    const result = inspectCardImage(png, "front");
    if (result.ok) {
      expect(quadIoU(result.quad.points as unknown as Quad, art)).toBeLessThan(0.75);
      expect(quadIoU(result.quad.points as unknown as Quad, text)).toBeLessThan(0.75);
      expect(quadIoU(result.quad.points as unknown as Quad, gt)).toBeGreaterThan(0.8);
      expect(result.precheck.card_like.outline_confident).toBe(true);
    } else {
      expect(result.photo.quad_detected).toBe(false);
    }
  });

  it("repo fixtures keep the card, not an inset window or holder", () => {
    const cases: Array<{ file: string; card: number[][]; minIoU: number }> = [
      {
        file: "e2-modern-dark-f50-u1600.jpg",
        card: [[285.8, 420.4], [856.5, 380.0], [913.1, 1178.4], [343.1, 1219.2]],
        minIoU: 0.95,
      },
      {
        file: "e2-modern-dark-f35-u1600.jpg",
        card: [[380.7, 534.3], [779.5, 505.7], [819.2, 1065.0], [419.5, 1092.1]],
        minIoU: 0.95,
      },
    ];
    for (const { file, card, minIoU } of cases) {
      const r = inspectCardImage(readFileSync(join(FX, file)), "front");
      expect(r.ok, file).toBe(true);
      if (!r.ok) continue;
      const truth = card.map(([x, y]) => ({ x: x!, y: y! })) as unknown as Quad;
      expect(quadIoU(r.quad.points as unknown as Quad, truth), file).toBeGreaterThanOrEqual(minIoU);
      expect(r.precheck.card_like.outline_confident, file).toBe(true);
    }
  });

  it("a blank sheet is still not graded", () => {
    const png = syntheticCardPng({ variant: "reject_not_card_like" });
    const result = inspectCardImage(png, "front");
    expect(["precheck_not_card_like", "precheck_card_not_found"]).toContain(reasonOf(result.precheck));
  });
});
