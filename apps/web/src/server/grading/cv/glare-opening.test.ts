import { describe, expect, it } from "vitest";
import { GRADE_RULES } from "@tencheck/shared";
import { GLARE_OPENING_ENV, glareOnCornersOrEdges, glareOpeningRadiusMm, openMask } from "./card-vision";

// Canonical warped card: 1143 x 1600 px for 63.5 x 88.9 mm (18 px/mm).
const W = 1143;
const H = 1600;
const PX_PER_MM = H / 88.9;

function card(paint: (x: number, y: number) => boolean) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      const hot = paint(x, y);
      data[o] = hot ? 255 : 120;
      data[o + 1] = hot ? 255 : 90;
      data[o + 2] = hot ? 252 : 60;
      data[o + 3] = 255;
    }
  }
  return { width: W, height: H, data };
}

const disk = (cx: number, cy: number, diameterMm: number) => (x: number, y: number) =>
  (x - cx) ** 2 + (y - cy) ** 2 <= ((diameterMm * PX_PER_MM) / 2) ** 2;
// Scattered 2-px bright specks and 1 mm-wide white text strokes (holo sparkle / printed white).
const speckle = (x: number, y: number) => (x % 37 < 2 && y % 41 < 2) || (y > 60 && y < 78 && x > 100 && x < 900 && x % 30 < 4);

describe("glare-peak opening (on by default, enabled per Alex 2026-12-06)", () => {
  it("defaults to the rules value (1.5 mm); the env var overrides it or turns it off", () => {
    expect(glareOpeningRadiusMm({})).toBe(1.5);
    expect(glareOpeningRadiusMm({ [GLARE_OPENING_ENV]: "" })).toBe(1.5);
    expect(glareOpeningRadiusMm({ [GLARE_OPENING_ENV]: "abc" })).toBe(1.5);
    expect(glareOpeningRadiusMm({ [GLARE_OPENING_ENV]: "0" })).toBeNull();
    expect(glareOpeningRadiusMm({ [GLARE_OPENING_ENV]: "off" })).toBeNull();
    expect(glareOpeningRadiusMm({ [GLARE_OPENING_ENV]: "2.5" })).toBe(2.5);
    const disabled = { ...GRADE_RULES, glare_opening: { ...GRADE_RULES.glare_opening!, enabled: false } };
    expect(glareOpeningRadiusMm({}, disabled)).toBeNull();
  });

  it("flag off keeps the old rule: scattered specks fire glare_critical", () => {
    const r = glareOnCornersOrEdges(card(speckle), null);
    expect(r.onCornerOrBorder).toBe(true);
    expect(r.fraction).toBeGreaterThan(0);
  });

  it("flag on (1.5 mm) drops specks and thin white strokes", () => {
    const r = glareOnCornersOrEdges(card(speckle), 1.5);
    expect(r.fraction).toBe(0);
    expect(r.onCornerOrBorder).toBe(false);
  });

  it("flag on still fires on a solid 8 mm reflection on the border, and not on a 2 mm one", () => {
    const big = glareOnCornersOrEdges(card(disk(80, 80, 8)), 1.5);
    expect(big.onCornerOrBorder).toBe(true);
    expect(big.fraction).toBeGreaterThan(0.002);
    const small = glareOnCornersOrEdges(card(disk(80, 80, 2)), 1.5);
    expect(small.fraction).toBe(0);
    expect(small.onCornerOrBorder).toBe(false);
  });

  it("flag on keeps a large central reflection above the 1% glare_global share", () => {
    const r = glareOnCornersOrEdges(card(disk(W / 2, H / 2, 20)), 1.5);
    expect(r.fraction).toBeGreaterThan(0.01);
  });

  it("opening keeps a solid square and removes a 1-px line", () => {
    const w = 40;
    const h = 40;
    const m = new Uint8Array(w * h);
    for (let y = 10; y < 30; y++) for (let x = 10; x < 30; x++) m[y * w + x] = 1;
    for (let x = 0; x < w; x++) m[2 * w + x] = 1;
    const o = openMask(m, w, h, 3);
    expect(o[20 * w + 20]).toBe(1);
    expect(o[20 * w + 10]).toBe(1); // edge midpoint survives; disk opening rounds the corners
    expect(o[10 * w + 10]).toBe(0);
    expect(o[2 * w + 20]).toBe(0);
  });
});

describe("glare-peak flag through inspectCardImage", () => {
  it("the flag is part of the result, not served from the flag-off cache", async () => {
    const { inspectCardImage } = await import("./card-vision");
    const { syntheticCardPng } = await import("./synthetic");
    const buf = syntheticCardPng({ glare: { x: 40, y: 40, r: 6 } });
    const prev = process.env[GLARE_OPENING_ENV];
    try {
      process.env[GLARE_OPENING_ENV] = "off";
      const off = inspectCardImage(buf, "front");
      delete process.env[GLARE_OPENING_ENV];
      const on = inspectCardImage(buf, "front");
      expect(off.photo.glare_in_corner_or_border).toBe(true);
      expect(on.photo.glare_fraction).toBeLessThanOrEqual(off.photo.glare_fraction);
      expect(on).not.toBe(off);
    } finally {
      if (prev == null) delete process.env[GLARE_OPENING_ENV];
      else process.env[GLARE_OPENING_ENV] = prev;
    }
  });
});
