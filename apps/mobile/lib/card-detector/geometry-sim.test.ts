import { describe, expect, it } from "vitest";
import { CAPTURE_HEIGHT_MIN, CAPTURE_MARGIN_MIN, isCaptureGeometryReady } from "./capture-policy";
import {
  CARD_ASPECT,
  LIVE_ASPECT_ERROR_PCT_MAX,
  PORTRAIT_FRAME,
  aspectErrorPct,
  bestCardObservation,
  dist,
  minFrameMargin,
  quadAspect,
  quadHeightFraction,
  validateQuad,
} from "./quad";
import type { CardQuad } from "./types";

const CARD = { w: 63.5, h: 88.9 };

/**
 * Project a 63.5×88.9 mm card into a portrait 3:4 frame the way a real iPhone
 * wide camera would see it. Matches the build-20 geometry diagnosis sim.
 */
function project(fEq: number, d: number, pitchDeg: number, yawDeg: number, offX = 0, offY = 0): CardQuad {
  const pr = (pitchDeg * Math.PI) / 180;
  const yr = (yawDeg * Math.PI) / 180;
  const fy = fEq / 34.6;
  const fx = fEq / 25.95;
  const pts: [keyof CardQuad, number, number][] = [
    ["topLeft", -CARD.w / 2, -CARD.h / 2],
    ["topRight", CARD.w / 2, -CARD.h / 2],
    ["bottomRight", CARD.w / 2, CARD.h / 2],
    ["bottomLeft", -CARD.w / 2, CARD.h / 2],
  ];
  const out = {} as CardQuad;
  for (const [k, X0, Y0] of pts) {
    const X = X0 + offX;
    const Y = Y0 * Math.cos(pr) + offY;
    const Z = Y0 * Math.sin(pr);
    const X2 = X * Math.cos(yr) + Z * Math.sin(yr);
    const Z2 = -X * Math.sin(yr) + Z * Math.cos(yr);
    const z = d + Z2;
    out[k] = { x: 0.5 + (fx * X2) / z, y: 0.5 + (fy * Y) / z };
  }
  return out;
}

/** Pre-fix aspect: distances in normalized 0–1 space (square-frame assumption). */
function normalizedOnlyAspect(q: CardQuad): number {
  const top = dist(q.topLeft, q.topRight);
  const bottom = dist(q.bottomLeft, q.bottomRight);
  const left = dist(q.topLeft, q.bottomLeft);
  const right = dist(q.topRight, q.bottomRight);
  const width = (top + bottom) / 2;
  const height = (left + right) / 2;
  const short = Math.min(width, height);
  const long = Math.max(width, height);
  if (long <= 0) return 0;
  return short / long;
}

describe("live finder geometry (3:4 portrait frame)", () => {
  it("a flat card in a 3:4 frame has normalized aspect ~0.952 and pixel aspect ~0.714", () => {
    const q = project(24, 90, 0, 0);
    expect(normalizedOnlyAspect(q)).toBeCloseTo(CARD_ASPECT * (4 / 3), 2);
    expect(aspectErrorPct(normalizedOnlyAspect(q))).toBeGreaterThan(LIVE_ASPECT_ERROR_PCT_MAX);
    expect(quadAspect(q, PORTRAIT_FRAME)).toBeCloseTo(CARD_ASPECT, 2);
    expect(aspectErrorPct(quadAspect(q))).toBeLessThan(2);
  });

  it("flat cards (tilt ≤ 10°) at 8–11 cm are lockable, and framing-OK poses lock", () => {
    let total = 0;
    let geomOk = 0;
    let both = 0;
    let bothFlat = 0;
    let oldBoth = 0;
    let oldBothFlat = 0;
    for (const fEq of [24, 26]) {
      for (let d = 60; d <= 300; d += 5) {
        for (let p = -35; p <= 35; p += 5) {
          for (let y = -35; y <= 35; y += 5) {
            for (const ox of [-10, 0, 10]) {
              for (const oy of [-10, 0, 10]) {
                const q = project(fEq, d, p, y, ox, oy);
                total += 1;
                const v = validateQuad(q).ok;
                const g = isCaptureGeometryReady(q);
                if (g) geomOk += 1;
                if (v && g) {
                  both += 1;
                  if (Math.abs(p) <= 10 && Math.abs(y) <= 10) bothFlat += 1;
                }
                const oldShape = validateQuad(q, { aspectErrorPctMax: 999 });
                const oldAspectOk = aspectErrorPct(normalizedOnlyAspect(q)) <= LIVE_ASPECT_ERROR_PCT_MAX;
                if (oldShape.ok && oldAspectOk && g) {
                  oldBoth += 1;
                  if (Math.abs(p) <= 10 && Math.abs(y) <= 10) oldBothFlat += 1;
                }
              }
            }
          }
        }
      }
    }

    expect(total).toBe(198450);
    // Diagnosis on build 20 (normalized aspect): 740 lockable, 0 flat.
    expect(oldBoth).toBe(740);
    expect(oldBothFlat).toBe(0);
    // Pixel-space aspect: every framing-OK pose is lockable; flat 8–11 cm cards lock.
    expect(both).toBe(geomOk);
    expect(both).toBeGreaterThan(3000);
    expect(bothFlat).toBeGreaterThan(0);
  });

  it("an 8–11 cm flat card on a 24mm-equiv main passes geometry and validateQuad", () => {
    for (const d of [80, 90, 100, 110]) {
      const q = project(24, d, 0, 0);
      const height = quadHeightFraction(q);
      const margin = minFrameMargin(q);
      if (height >= CAPTURE_HEIGHT_MIN && margin >= CAPTURE_MARGIN_MIN) {
        expect(validateQuad(q).ok).toBe(true);
        expect(isCaptureGeometryReady(q)).toBe(true);
        expect(bestCardObservation([{ corners: q, confidence: 1 }])).not.toBeNull();
      }
    }
  });
});
