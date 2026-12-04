import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cardLikeFails, cvPrechecks, firstFailingReason } from "@tencheck/shared";
import {
  aspectErrorPct,
  inspectCardImage,
  looksLikeCardStockBackground,
  type CardVisionOk,
} from "./card-vision";
import { decodeImage, encodePng, type Raster } from "./image";
import { physicalCardPng, syntheticCardPng } from "./synthetic";

const here = dirname(fileURLToPath(import.meta.url));
const BILLY = readFileSync(join(here, "fixtures/vintage/billy-t206.jpg"));
const CHECKS = Object.fromEntries(cvPrechecks().checks.map((c) => [c.id, c]));
const CARD_LIKE = CHECKS.card_like!;
const MARGIN_FRAC = 0.12;
const CREAM_DESK: [number, number, number] = [200, 200, 195];
const DARK_DESK: [number, number, number] = [40, 40, 40];

function inspectFront(buf: Buffer): CardVisionOk {
  const result = inspectCardImage(buf, "front");
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("inspect failed");
  return result;
}

function precheckReason(ok: CardVisionOk): string | null {
  return firstFailingReason(ok.precheck, { cv_prechecks: cvPrechecks() });
}

function usesFrameQuad(ok: CardVisionOk, raster: Raster): boolean {
  const [tl, , br] = ok.quad.points;
  return (tl?.x ?? 99) <= 1 && (tl?.y ?? 99) <= 1 && (br?.x ?? 0) >= raster.width - 2 && (br?.y ?? 0) >= raster.height - 2;
}

function placeOnBackground(src: Raster, marginFrac: number, rgb: [number, number, number]): Buffer {
  const m = Math.round(Math.min(src.width, src.height) * marginFrac);
  const w = src.width + 2 * m;
  const h = src.height + 2 * m;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = rgb[0];
    data[i * 4 + 1] = rgb[1];
    data[i * 4 + 2] = rgb[2];
    data[i * 4 + 3] = 255;
  }
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      const di = ((y + m) * w + (x + m)) * 4;
      const si = (y * src.width + x) * 4;
      data[di] = src.data[si] ?? 0;
      data[di + 1] = src.data[si + 1] ?? 0;
      data[di + 2] = src.data[si + 2] ?? 0;
      data[di + 3] = 255;
    }
  }
  return encodePng({ width: w, height: h, data });
}

function busyBackground(src: Raster, marginFrac: number): Buffer {
  const m = Math.round(Math.min(src.width, src.height) * marginFrac);
  const w = src.width + 2 * m;
  const h = src.height + 2 * m;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      data[o] = Math.max(0, Math.min(255, 80 + 40 * Math.sin(x / 18) + 30 * Math.cos(y / 13)));
      data[o + 1] = Math.max(0, Math.min(255, 90 + 50 * Math.sin((x + y) / 22)));
      data[o + 2] = Math.max(0, Math.min(255, 70 + 45 * Math.cos(x / 11) + 20 * ((y % 17) / 17)));
      data[o + 3] = 255;
    }
  }
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      const di = ((y + m) * w + (x + m)) * 4;
      const si = (y * src.width + x) * 4;
      data[di] = src.data[si] ?? 0;
      data[di + 1] = src.data[si + 1] ?? 0;
      data[di + 2] = src.data[si + 2] ?? 0;
      data[di + 3] = 255;
    }
  }
  return encodePng({ width: w, height: h, data });
}

describe("card-stock background fallback (T206 / cream desk)", () => {
  it("vintage T206 edge-to-edge front uses the frame quad and passes card_like at ~19.6%", () => {
    const raster = decodeImage(BILLY);
    expect(raster.width).toBe(588);
    expect(raster.height).toBe(1024);
    expect(looksLikeCardStockBackground(raster)).toBe(true);

    const ok = inspectFront(BILLY);
    expect(usesFrameQuad(ok, raster)).toBe(true);
    expect(ok.precheck.card_like.aspect_error_pct).toBeCloseTo(19.6094, 3);
    expect(ok.precheck.card_like.aspect_error_pct).toBeLessThanOrEqual(20);
    expect(cardLikeFails(ok.precheck.card_like, CARD_LIKE)).toBe(false);
    expect(precheckReason(ok)).toBeNull();
  });

  it("a card on a cream/light desk passes (frame fallback, not an inset flood)", () => {
    const src = decodeImage(BILLY);
    const buf = placeOnBackground(src, MARGIN_FRAC, CREAM_DESK);
    const raster = decodeImage(buf);
    expect(looksLikeCardStockBackground(raster)).toBe(true);

    const ok = inspectFront(buf);
    expect(usesFrameQuad(ok, raster)).toBe(true);
    expect(ok.precheck.card_like.aspect_error_pct).toBeCloseTo(12.3499, 3);
    expect(ok.precheck.card_like.aspect_error_pct).toBeLessThanOrEqual(20);
    expect(cardLikeFails(ok.precheck.card_like, CARD_LIKE)).toBe(false);
    expect(precheckReason(ok)).toBeNull();
  });

  it("a card on a dark desk still passes with the quad tight to the card, not the frame", () => {
    const src = decodeImage(BILLY);
    const buf = placeOnBackground(src, MARGIN_FRAC, DARK_DESK);
    const raster = decodeImage(buf);
    const margin = Math.round(Math.min(src.width, src.height) * MARGIN_FRAC);
    expect(looksLikeCardStockBackground(raster)).toBe(false);

    const ok = inspectFront(buf);
    expect(usesFrameQuad(ok, raster)).toBe(false);
    const [tl, , br] = ok.quad.points;
    expect(tl?.x).toBeCloseTo(margin, 0);
    expect(tl?.y).toBeCloseTo(margin, 0);
    expect(br?.x).toBeCloseTo(margin + src.width - 1, 0);
    expect(br?.y).toBeCloseTo(margin + src.height - 1, 0);
    expect(ok.precheck.card_like.aspect_error_pct).toBeCloseTo(19.6676, 3);
    expect(ok.precheck.card_like.aspect_error_pct).toBeLessThanOrEqual(20);
    expect(cardLikeFails(ok.precheck.card_like, CARD_LIKE)).toBe(false);
    expect(precheckReason(ok)).toBeNull();
  });

  it("existing holder/slab synthetic still fails as precheck_holder", () => {
    const buf = physicalCardPng({ variant: "reject_holder" });
    expect(looksLikeCardStockBackground(decodeImage(buf))).toBe(false);
    const ok = inspectFront(buf);
    expect(ok.precheck.holder_plastic.signal_count).toBeGreaterThanOrEqual(2);
    expect(ok.precheck.holder_plastic.rigid_outer_edge).toBe(true);
    expect(precheckReason(ok)).toBe("precheck_holder");
    expect(cardLikeFails(ok.precheck.card_like, CARD_LIKE)).toBe(false);
  });

  it("a 16:9 screen-sized frame still fails on the unchanged 20% aspect cap", () => {
    expect(aspectErrorPct(9, 16)).toBeCloseTo(21.25, 2);
    expect(aspectErrorPct(9, 16)).toBeGreaterThan(20);

    const buf = syntheticCardPng({ width: 1600, height: 900, margin: 0 });
    const raster = decodeImage(buf);
    expect(raster.width / raster.height).toBeCloseTo(16 / 9, 5);
    const ok = inspectFront(buf);
    expect(ok.precheck.card_like.aspect_error_pct).toBeCloseTo(21.25, 2);
    expect(ok.precheck.card_like.aspect_error_pct).toBeGreaterThan(20);
    expect(cardLikeFails(ok.precheck.card_like, CARD_LIKE)).toBe(true);
    expect(precheckReason(ok)).toBe("precheck_not_card_like");
  });

  it("does not take the frame fallback on a busy/high-texture surround", () => {
    const src = decodeImage(BILLY);
    const buf = busyBackground(src, MARGIN_FRAC);
    const raster = decodeImage(buf);
    expect(looksLikeCardStockBackground(raster)).toBe(false);

    const ok = inspectFront(buf);
    expect(usesFrameQuad(ok, raster)).toBe(false);
    expect(ok.precheck.card_like.aspect_error_pct).toBeLessThanOrEqual(20);
    expect(precheckReason(ok)).toBeNull();
  });
});
