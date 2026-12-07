import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cardLikeFails, cardLikeMeasureFails, cvPrechecks, firstFailingReason } from "@tencheck/shared";
import {
  aspectErrorPct,
  inspectCardImage,
  looksLikeCardStockBackground,
  type CardVisionOk,
  type QuadSource,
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

/** A whole-photo (frame) outline: card-shaped precheck may pass, but it is never confident and never graded. */
function inspectFrameOnly(buf: Buffer) {
  const result = inspectCardImage(buf, "front");
  expect(result.ok).toBe(false);
  expect(result.photo.quad_source).toBe("frame");
  expect(result.photo.quad_detected).toBe(false);
  expect(result.photo.frame_margin_pct).toBe(0);
  expect(result.precheck?.card_like.outline_confident).not.toBe(true);
  return { ...result, precheck: result.precheck! };
}

function precheckReason(ok: { precheck: CardVisionOk["precheck"] }): string | null {
  return firstFailingReason(ok.precheck, { cv_prechecks: cvPrechecks() });
}

function usesFrameQuad(ok: CardVisionOk, raster: Raster): boolean {
  const [tl, , br] = ok.quad.points;
  return (tl?.x ?? 99) <= 1 && (tl?.y ?? 99) <= 1 && (br?.x ?? 0) >= raster.width - 2 && (br?.y ?? 0) >= raster.height - 2;
}

function expectQuadSource(ok: CardVisionOk, source: QuadSource) {
  expect(ok.quad.source).toBe(source);
  expect(ok.photo.quad_source).toBe(source);
  expect(ok.precheck.card_like.quad_source).toBe(source);
}

function placeCenteredOnCanvas(
  src: Raster,
  canvasW: number,
  canvasH: number,
  rgb: [number, number, number],
  marginFrac = 0,
): Buffer {
  const m = Math.round(Math.min(canvasW, canvasH) * marginFrac);
  const innerW = Math.max(1, canvasW - 2 * m);
  const innerH = Math.max(1, canvasH - 2 * m);
  const scale = Math.min(1, innerW / src.width, innerH / src.height);
  const dw = Math.max(1, Math.round(src.width * scale));
  const dh = Math.max(1, Math.round(src.height * scale));
  const ox = Math.floor((canvasW - dw) / 2);
  const oy = Math.floor((canvasH - dh) / 2);
  const data = new Uint8ClampedArray(canvasW * canvasH * 4);
  for (let i = 0; i < canvasW * canvasH; i++) {
    data[i * 4] = rgb[0];
    data[i * 4 + 1] = rgb[1];
    data[i * 4 + 2] = rgb[2];
    data[i * 4 + 3] = 255;
  }
  for (let y = 0; y < dh; y++) {
    const sy = Math.min(src.height - 1, Math.floor((y * src.height) / dh));
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(src.width - 1, Math.floor((x * src.width) / dw));
      const di = ((oy + y) * canvasW + (ox + x)) * 4;
      const si = (sy * src.width + sx) * 4;
      data[di] = src.data[si] ?? 0;
      data[di + 1] = src.data[si + 1] ?? 0;
      data[di + 2] = src.data[si + 2] ?? 0;
      data[di + 3] = 255;
    }
  }
  return encodePng({ width: canvasW, height: canvasH, data });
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
  it("vintage T206 edge-to-edge front passes card_like at ~19.6% via the frame, but the frame never grades", () => {
    const raster = decodeImage(BILLY);
    expect(raster.width).toBe(588);
    expect(raster.height).toBe(1024);
    expect(looksLikeCardStockBackground(raster)).toBe(true);

    const ok = inspectFrameOnly(BILLY);
    expect(ok.precheck.card_like.aspect_error_pct).toBeCloseTo(19.6094, 3);
    expect(ok.precheck.card_like.aspect_error_pct).toBeLessThanOrEqual(20);
    expect(cardLikeMeasureFails(ok.precheck.card_like, CARD_LIKE)).toBe(false);
    // Card-like on its numbers, but the frame is never a confirmed outline: "couldn't find the card edges".
    expect(precheckReason(ok)).toBe("precheck_card_not_found");
  });

  it("a T206 on a cream/light desk passes card_like via the frame fallback, but is not graded from the frame", () => {
    const src = decodeImage(BILLY);
    const buf = placeOnBackground(src, MARGIN_FRAC, CREAM_DESK);
    const raster = decodeImage(buf);
    expect(looksLikeCardStockBackground(raster)).toBe(true);

    const ok = inspectFrameOnly(buf);
    expect(ok.precheck.card_like.aspect_error_pct).toBeCloseTo(12.3499, 3);
    expect(ok.precheck.card_like.aspect_error_pct).toBeLessThanOrEqual(20);
    expect(cardLikeMeasureFails(ok.precheck.card_like, CARD_LIKE)).toBe(false);
    // Card-like on its numbers, but the frame is never a confirmed outline: "couldn't find the card edges".
    expect(precheckReason(ok)).toBe("precheck_card_not_found");
  });

  it("a card on a dark desk still passes with the quad tight to the card, not the frame", () => {
    const src = decodeImage(BILLY);
    const buf = placeOnBackground(src, MARGIN_FRAC, DARK_DESK);
    const raster = decodeImage(buf);
    const margin = Math.round(Math.min(src.width, src.height) * MARGIN_FRAC);
    expect(looksLikeCardStockBackground(raster)).toBe(false);

    const ok = inspectFront(buf);
    expect(usesFrameQuad(ok, raster)).toBe(false);
    expectQuadSource(ok, "fitted");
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
    expectQuadSource(ok, "fitted");
    expect(ok.precheck.holder_plastic.signal_count).toBeGreaterThanOrEqual(2);
    expect(ok.precheck.holder_plastic.rigid_outer_edge).toBe(true);
    expect(precheckReason(ok)).toBe("precheck_holder");
    expect(cardLikeFails(ok.precheck.card_like, CARD_LIKE)).toBe(false);
  });

  it("a 16:9 screen-sized frame is not a card outline: card_not_found, never graded", () => {
    expect(aspectErrorPct(9, 16)).toBeCloseTo(21.25, 2);
    expect(aspectErrorPct(9, 16)).toBeGreaterThan(20);

    const buf = syntheticCardPng({ width: 1600, height: 900, margin: 0 });
    const raster = decodeImage(buf);
    expect(raster.width / raster.height).toBeCloseTo(16 / 9, 5);
    const result = inspectCardImage(buf, "front");
    // A frame that is not card-shaped is not a confident outline, so nothing is measured from it.
    expect(result.ok).toBe(false);
    expect(result.precheck?.card_like.outline_confident).not.toBe(true);
    expect(cardLikeFails(result.precheck!.card_like, CARD_LIKE)).toBe(true);
    expect(firstFailingReason(result.precheck, { cv_prechecks: cvPrechecks() })).toBe("precheck_card_not_found");
    expect(result.precheck?.card_like.frame_margin_pct).toBeLessThan(1);
  });

  it("does not take the frame fallback on a busy/high-texture surround", () => {
    const src = decodeImage(BILLY);
    const buf = busyBackground(src, MARGIN_FRAC);
    const raster = decodeImage(buf);
    expect(looksLikeCardStockBackground(raster)).toBe(false);

    const ok = inspectFront(buf);
    expect(usesFrameQuad(ok, raster)).toBe(false);
    // The flood-fill blob swallows the busy surround; the edge locator finds the card instead.
    expectQuadSource(ok, "located");
    expect(ok.precheck.card_like.outline_confident).toBe(true);
    expect(ok.precheck.card_like.aspect_error_pct).toBeLessThanOrEqual(20);
    expect(precheckReason(ok)).toBeNull();
  });

  it("a modern 2.5x3.5 card on a cream desk in a 16:9 frame passes via the fitted quad", () => {
    const cardH = 700;
    const cardW = Math.round((cardH * 63.5) / 88.9);
    const card = decodeImage(
      syntheticCardPng({
        width: cardW,
        height: cardH,
        margin: 0,
        left: 40,
        right: 36,
        top: 38,
        bottom: 34,
      }),
    );
    const buf = placeCenteredOnCanvas(card, 1920, 1080, CREAM_DESK);
    const raster = decodeImage(buf);
    expect(raster.width).toBe(1920);
    expect(raster.height).toBe(1080);
    expect(raster.width / raster.height).toBeCloseTo(16 / 9, 5);
    expect(aspectErrorPct(Math.min(raster.width, raster.height), Math.max(raster.width, raster.height))).toBeCloseTo(
      21.25,
      2,
    );
    expect(looksLikeCardStockBackground(raster)).toBe(true);

    const ok = inspectFront(buf);
    expect(usesFrameQuad(ok, raster)).toBe(false);
    expectQuadSource(ok, "fitted");
    expect(ok.precheck.card_like.aspect_error_pct).toBeLessThan(5);
    expect(ok.precheck.card_like.aspect_error_pct).not.toBeCloseTo(21.25, 1);
    expect(ok.precheck.card_like.aspect_error_pct).toBeLessThanOrEqual(20);
    expect(ok.photo.frame_margin_pct).toBeGreaterThan(6);
    expect(cardLikeFails(ok.precheck.card_like, CARD_LIKE)).toBe(false);
    expect(precheckReason(ok)).toBeNull();
  });

  it("documents current behavior: T206 printout on a 2.5x3.5 cream sheet (~4% margin) passes card_like via the frame, never graded", () => {
    // Coverage-gate may still allow a printout that fills a card-shaped sheet.
    // is_trading_card (Gemini) has to catch printouts; this is not a cap change.
    const src = decodeImage(BILLY);
    const buf = placeCenteredOnCanvas(src, 630, 880, CREAM_DESK, 0.04);
    const raster = decodeImage(buf);
    expect(raster.width).toBe(630);
    expect(raster.height).toBe(880);
    expect(aspectErrorPct(630, 880)).toBeCloseTo(0.2273, 3);

    const ok = inspectFrameOnly(buf);
    expect(ok.precheck.card_like.aspect_error_pct).toBeCloseTo(0.2273, 3);
    expect(ok.precheck.card_like.aspect_error_pct).toBeLessThanOrEqual(20);
    expect(cardLikeMeasureFails(ok.precheck.card_like, CARD_LIKE)).toBe(false);
    // Card-like on its numbers, but the frame is never a confirmed outline: "couldn't find the card edges".
    expect(precheckReason(ok)).toBe("precheck_card_not_found");
  });

  it("does not rescue a cream sheet with an off-center darker print (fitted well over the cap)", () => {
    const w = 630;
    const h = 880;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      data[i * 4] = CREAM_DESK[0];
      data[i * 4 + 1] = CREAM_DESK[1];
      data[i * 4 + 2] = CREAM_DESK[2];
      data[i * 4 + 3] = 255;
    }
    const pw = 420;
    const ph = 140;
    const ox = 80;
    const oy = 160;
    for (let y = 0; y < ph; y++) {
      for (let x = 0; x < pw; x++) {
        const o = ((oy + y) * w + (ox + x)) * 4;
        data[o] = 28;
        data[o + 1] = 36;
        data[o + 2] = 58;
      }
    }
    const buf = encodePng({ width: w, height: h, data });
    const raster = decodeImage(buf);
    expect(looksLikeCardStockBackground(raster)).toBe(true);
    expect(aspectErrorPct(w, h)).toBeCloseTo(0.2273, 3);

    const result = inspectCardImage(buf, "front");
    // The flood-fill outline is well over the cap and no card edges exist: never graded or measured.
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.precheck?.card_like.outline_confident).not.toBe(true);
    expect(result.precheck?.card_like.aspect_error_pct).toBeGreaterThan(22);
    expect(cardLikeFails(result.precheck!.card_like, CARD_LIKE)).toBe(true);
    expect(result.precheck?.card_like.frame_margin_pct).toBeGreaterThanOrEqual(2.7);
    expect(firstFailingReason(result.precheck, { cv_prechecks: cvPrechecks() })).toBe("precheck_not_card_like");
  });

  it("does not rescue a 2.5x3.5 screenshot crop (fitted well over the cap)", () => {
    const w = 630;
    const h = 880;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      data[i * 4] = 236;
      data[i * 4 + 1] = 230;
      data[i * 4 + 2] = 220;
      data[i * 4 + 3] = 255;
    }
    const pw = 500;
    const ph = 250;
    const ox = 65;
    const oy = 70;
    for (let y = 0; y < ph; y++) {
      for (let x = 0; x < pw; x++) {
        const o = ((oy + y) * w + (ox + x)) * 4;
        data[o] = 40;
        data[o + 1] = 44;
        data[o + 2] = 50;
      }
    }
    const buf = encodePng({ width: w, height: h, data });
    const raster = decodeImage(buf);
    expect(looksLikeCardStockBackground(raster)).toBe(true);
    expect(aspectErrorPct(w, h)).toBeCloseTo(0.2273, 3);

    const result = inspectCardImage(buf, "front");
    // The flood-fill outline is well over the cap and no card edges exist: never graded or measured.
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.precheck?.card_like.outline_confident).not.toBe(true);
    expect(result.precheck?.card_like.aspect_error_pct).toBeGreaterThan(22);
    expect(cardLikeFails(result.precheck!.card_like, CARD_LIKE)).toBe(true);
    expect(result.precheck?.card_like.frame_margin_pct).toBeGreaterThanOrEqual(2.7);
    expect(firstFailingReason(result.precheck, { cv_prechecks: cvPrechecks() })).toBe("precheck_not_card_like");
  });
});
