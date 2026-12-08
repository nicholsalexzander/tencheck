import { describe, expect, it } from "vitest";
import {
  CAPTURE_CONFIDENCE_MIN,
  CAPTURE_HEIGHT_MIN,
  CAPTURE_MARGIN_MIN,
  CAPTURE_STABLE_MS,
  GUIDANCE_SEARCH_MS,
  MANUAL_FALLBACK_MS,
  isCaptureEligible,
  isCaptureGeometryReady,
  isHeightInCaptureBand,
  isMarginInCaptureBand,
  isShutterEnabled,
} from "./capture-policy";
import { GUIDANCE_COPY, guidanceForDetection } from "./guidance";
import { minFrameMargin, point, portraitCardNormalizedSize, quadHeightFraction } from "./quad";
import { shouldAutoCapture } from "./stability";
import type { CardDetection, CardQuad } from "./types";

/** Centered portrait card in a 3:4 Photo frame. Default height 80% → ~10% top/bottom margin. */
function portraitCard(opts?: { height?: number; cy?: number }): CardQuad {
  const h = opts?.height ?? 0.8;
  const w = portraitCardNormalizedSize(h).width;
  const cx = 0.5;
  const cy = opts?.cy ?? 0.5;
  return {
    topLeft: point(cx - w / 2, cy - h / 2),
    topRight: point(cx + w / 2, cy - h / 2),
    bottomRight: point(cx + w / 2, cy + h / 2),
    bottomLeft: point(cx - w / 2, cy + h / 2),
  };
}

function detection(partial?: Partial<CardDetection>): CardDetection {
  return {
    corners: portraitCard(),
    confidence: 0.9,
    stable: true,
    holderSuspected: false,
    ...partial,
  };
}

describe("capture geometry constants", () => {
  it("keeps margin and size bands in one place", () => {
    expect(CAPTURE_MARGIN_MIN).toBe(0.08);
    expect(CAPTURE_HEIGHT_MIN).toBe(0.6);
    expect(CAPTURE_STABLE_MS).toBe(500);
    expect(MANUAL_FALLBACK_MS).toBe(5000);
    expect(GUIDANCE_SEARCH_MS).toBe(1000);
    expect(CAPTURE_CONFIDENCE_MIN).toBe(0.5);
  });

  it("treats ~10% margin / 80% height as in-band", () => {
    const quad = portraitCard({ height: 0.8 });
    expect(minFrameMargin(quad)).toBeCloseTo(0.1, 5);
    expect(quadHeightFraction(quad)).toBeCloseTo(0.8, 5);
    expect(isMarginInCaptureBand(quad)).toBe(true);
    expect(isHeightInCaptureBand(quad)).toBe(true);
    expect(isCaptureGeometryReady(quad)).toBe(true);
  });

  it("accepts ~15% margin / 70% height (the old 12% cap rejected this)", () => {
    const quad = portraitCard({ height: 0.7 });
    expect(minFrameMargin(quad)).toBeGreaterThan(0.12);
    expect(quadHeightFraction(quad)).toBeCloseTo(0.7, 5);
    expect(isMarginInCaptureBand(quad)).toBe(true);
    expect(isHeightInCaptureBand(quad)).toBe(true);
    expect(isCaptureGeometryReady(quad)).toBe(true);
    expect(isCaptureEligible(detection({ corners: quad }))).toBe(true);
  });

  it("rejects a card that reaches the photo edge (0% margin)", () => {
    const flush = portraitCard({ height: 1, cy: 0.5 });
    expect(minFrameMargin(flush)).toBeLessThan(CAPTURE_MARGIN_MIN);
    expect(isCaptureGeometryReady(flush)).toBe(false);
    expect(isCaptureEligible(detection({ corners: flush }))).toBe(false);
  });

  it("rejects a card with under ~8% margin", () => {
    const tight = portraitCard({ height: 0.9 });
    expect(minFrameMargin(tight)).toBeLessThan(CAPTURE_MARGIN_MIN);
    expect(isMarginInCaptureBand(tight)).toBe(false);
  });
});

describe("isCaptureEligible", () => {
  it("requires a confident, stable, in-band loose card", () => {
    expect(isCaptureEligible(detection())).toBe(true);
    expect(isCaptureEligible(null)).toBe(false);
    expect(isCaptureEligible(detection({ stable: false }))).toBe(false);
    expect(isCaptureEligible(detection({ holderSuspected: true }))).toBe(false);
    expect(isCaptureEligible(detection({ confidence: 0.4 }))).toBe(false);
  });
});

describe("isShutterEnabled", () => {
  it("stays locked until eligible, then unlocks, with a 5s manual fallback", () => {
    expect(isShutterEnabled({ finderLive: false, eligible: false, elapsedMs: 0 })).toBe(true);
    expect(isShutterEnabled({ finderLive: true, eligible: false, elapsedMs: 400 })).toBe(false);
    expect(isShutterEnabled({ finderLive: true, eligible: true, elapsedMs: 400 })).toBe(true);
    expect(isShutterEnabled({ finderLive: true, eligible: false, elapsedMs: 4999 })).toBe(false);
    expect(isShutterEnabled({ finderLive: true, eligible: false, elapsedMs: 5000 })).toBe(true);
  });
});

describe("guidance bands", () => {
  it("asks to move back a little when margin is under ~8%", () => {
    const g = guidanceForDetection(detection({ corners: portraitCard({ height: 0.92 }) }));
    expect(g.id).toBe("move_back");
    expect(g.message).toBe("Move back a little");
  });

  it("asks to move closer when the card is under ~60% of frame height", () => {
    const g = guidanceForDetection(detection({ corners: portraitCard({ height: 0.5 }) }));
    expect(g.id).toBe("move_closer");
    expect(g.message).toBe(GUIDANCE_COPY.move_closer);
    expect(g.message).toMatch(/fills the guide and looks sharp/);
    expect(g.message).not.toMatch(/15–25 cm/);
  });

  it("does not ask to move closer just because margin is above 12%", () => {
    const g = guidanceForDetection(detection({ corners: portraitCard({ height: 0.7 }) }));
    expect(minFrameMargin(portraitCard({ height: 0.7 }))).toBeGreaterThan(0.12);
    expect(g.id).toBe("ready");
  });

  it("swaps searching copy after about 1s", () => {
    expect(guidanceForDetection(null).id).toBe("searching");
    expect(guidanceForDetection(null, { searchingMs: 1000 })).toEqual({
      id: "cant_see_edges",
      message: GUIDANCE_COPY.cant_see_edges,
    });
  });
});

describe("shouldAutoCapture vs 5s fallback", () => {
  it("auto-captures only when eligible, never via the manual fallback", () => {
    expect(
      shouldAutoCapture({
        enabled: true,
        detection: detection(),
        readyToCapture: true,
        alreadyCaptured: false,
      }),
    ).toBe(true);
    expect(
      shouldAutoCapture({
        enabled: true,
        detection: detection({ corners: portraitCard({ height: 0.99 }) }),
        readyToCapture: true,
        alreadyCaptured: false,
      }),
    ).toBe(false);
  });
});
