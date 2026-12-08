import { describe, expect, it } from "vitest";
import {
  CARD_ASPECT,
  HOLDER_AREA_RATIO_MIN,
  SLAB_ASPECT,
  allQuads,
  aspectErrorPct,
  bestCardObservation,
  holderSuspected,
  maxCornerDelta,
  meetsMinPhotoSize,
  minFrameMargin,
  orderCorners,
  point,
  quadArea,
  quadAspect,
  quadContains,
  validateQuad,
} from "./quad";
import type { CardQuad, RawDetectorObservation } from "./types";

/** Centered portrait card. Default ~80% frame height (≥ 8% margin, ≥ 60% height). */
function portraitCard(opts?: { cx?: number; cy?: number; w?: number; h?: number }): CardQuad {
  const cx = opts?.cx ?? 0.5;
  const cy = opts?.cy ?? 0.5;
  const h = opts?.h ?? 0.8;
  const w = opts?.w ?? h * CARD_ASPECT;
  return {
    topLeft: point(cx - w / 2, cy - h / 2),
    topRight: point(cx + w / 2, cy - h / 2),
    bottomRight: point(cx + w / 2, cy + h / 2),
    bottomLeft: point(cx - w / 2, cy + h / 2),
  };
}

function landscapeCard(): CardQuad {
  const cx = 0.5;
  const cy = 0.5;
  const h = 0.42;
  const w = h / CARD_ASPECT;
  return {
    topLeft: point(cx - w / 2, cy - h / 2),
    topRight: point(cx + w / 2, cy - h / 2),
    bottomRight: point(cx + w / 2, cy + h / 2),
    bottomLeft: point(cx - w / 2, cy + h / 2),
  };
}

function obs(corners: CardQuad, confidence = 0.9): RawDetectorObservation {
  return { corners, confidence };
}

describe("orderCorners", () => {
  it("restores TL/TR/BR/BL from a scrambled portrait card", () => {
    const card = portraitCard();
    const scrambled = [card.bottomRight, card.topLeft, card.bottomLeft, card.topRight];
    expect(orderCorners(scrambled)).toEqual(card);
  });
});

describe("validateQuad", () => {
  it("accepts a portrait 63.5×88.9 card", () => {
    const result = validateQuad(portraitCard());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.aspect).toBeCloseTo(CARD_ASPECT, 3);
    expect(result.aspectErrorPct).toBeLessThan(1);
    expect(result.area).toBeGreaterThan(0.4);
  });

  it("accepts a landscape card (same millimetre ratio)", () => {
    const result = validateQuad(landscapeCard());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.aspect).toBeCloseTo(CARD_ASPECT, 3);
  });

  it("rejects a square", () => {
    const square: CardQuad = {
      topLeft: point(0.2, 0.2),
      topRight: point(0.8, 0.2),
      bottomRight: point(0.8, 0.8),
      bottomLeft: point(0.2, 0.8),
    };
    expect(validateQuad(square)).toEqual({ ok: false, reason: "aspect" });
  });

  it("rejects a non-convex bowtie", () => {
    const bowtie: CardQuad = {
      topLeft: point(0.2, 0.2),
      topRight: point(0.8, 0.8),
      bottomRight: point(0.8, 0.2),
      bottomLeft: point(0.2, 0.8),
    };
    expect(validateQuad(bowtie).ok).toBe(false);
  });

  it("rejects a tiny spec", () => {
    const tiny = portraitCard({ h: 0.08 });
    expect(validateQuad(tiny)).toEqual({ ok: false, reason: "area" });
  });

  it("rejects points that are not finite", () => {
    const bad = portraitCard();
    bad.topLeft = { x: Number.NaN, y: 0.2 };
    expect(validateQuad(bad)).toEqual({ ok: false, reason: "points" });
  });
});

describe("holderSuspected", () => {
  it("flags a card sitting inside a larger outer rectangle", () => {
    const inner = portraitCard({ w: 0.36 });
    const outer = portraitCard({ w: 0.5 });
    expect(quadContains(outer, inner)).toBe(true);
    expect(quadArea(outer) / quadArea(inner)).toBeGreaterThan(HOLDER_AREA_RATIO_MIN);
    expect(holderSuspected(inner, [outer])).toBe(true);
  });

  it("does not flag a lone loose card", () => {
    const card = portraitCard();
    expect(holderSuspected(card, [])).toBe(false);
    expect(holderSuspected(card, [card])).toBe(false);
  });

  it("flags a slab-shaped quad (taller than a 63.5×88.9 card)", () => {
    const h = 0.72;
    const w = h * SLAB_ASPECT;
    const slab: CardQuad = {
      topLeft: point(0.5 - w / 2, 0.5 - h / 2),
      topRight: point(0.5 + w / 2, 0.5 - h / 2),
      bottomRight: point(0.5 + w / 2, 0.5 + h / 2),
      bottomLeft: point(0.5 - w / 2, 0.5 + h / 2),
    };
    expect(aspectErrorPct(quadAspect(slab), CARD_ASPECT)).toBeGreaterThan(8);
    expect(holderSuspected(slab, [])).toBe(true);
  });
});

describe("bestCardObservation", () => {
  it("picks the higher-confidence card-like rectangle", () => {
    const low = obs(portraitCard({ cx: 0.35 }), 0.4);
    const high = obs(portraitCard({ cx: 0.65 }), 0.95);
    const square: RawDetectorObservation = {
      confidence: 1,
      corners: {
        topLeft: point(0.1, 0.1),
        topRight: point(0.9, 0.1),
        bottomRight: point(0.9, 0.9),
        bottomLeft: point(0.1, 0.9),
      },
    };
    const best = bestCardObservation([square, low, high]);
    expect(best?.observation.confidence).toBe(0.95);
  });

  it("skips malformed extras via allQuads", () => {
    expect(allQuads([obs(portraitCard())])).toHaveLength(1);
    expect(
      allQuads([
        {
          confidence: 0.5,
          corners: {
            topLeft: point(Number.NaN, 0),
            topRight: point(1, 0),
            bottomRight: point(1, 1),
            bottomLeft: point(0, 1),
          },
        },
      ]),
    ).toHaveLength(0);
  });
});

describe("geometry helpers", () => {
  it("reports a small frame margin when a corner is near the edge", () => {
    const tight = portraitCard({ cy: 0.32, w: 0.5 });
    expect(minFrameMargin(tight)).toBeLessThan(0.03);
  });

  it("measures corner jitter", () => {
    const a = portraitCard();
    const b = portraitCard();
    b.topLeft = { x: a.topLeft.x + 0.01, y: a.topLeft.y };
    expect(maxCornerDelta(a, b)).toBeCloseTo(0.01, 5);
  });

  it("requires 1800×2400 for the full-photo floor", () => {
    expect(meetsMinPhotoSize(1800, 2400)).toBe(true);
    expect(meetsMinPhotoSize(3024, 4032)).toBe(true);
    expect(meetsMinPhotoSize(1105, 2400)).toBe(false);
    expect(meetsMinPhotoSize(1200, 1600)).toBe(false);
  });
});
