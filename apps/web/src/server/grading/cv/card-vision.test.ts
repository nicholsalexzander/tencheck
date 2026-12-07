import { describe, expect, it } from "vitest";
import { GRADE_RULES, retakeThreshold } from "@tencheck/shared";
import { inspectCardImage, laplacianVariance, measureCentering } from "./card-vision";
import { decodeImage, toGray } from "./image";
import { syntheticCardPng } from "./synthetic";

// These tests measure the card (aspect, skew, centering). The standard synthetic card has a flat
// white border, which the sleeve-band rule flags like a sleeve (CALIBRATION-TODO.md item 3), so the
// rule is turned off here; card-locator-sleeve*.test.ts cover the rule itself.
process.env.TENCHECK_SLEEVE_BAND = "0";

describe("card vision", () => {
  it("detects a sharp synthetic card and measures ~58/42 left/right centering", () => {
    const png = syntheticCardPng({ left: 58, right: 42, top: 52, bottom: 48 });
    const result = inspectCardImage(png, "front");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.centering.lr.larger_percent).not.toBeNull();
    expect(result.centering.lr.larger_percent!).toBeGreaterThanOrEqual(56);
    expect(result.centering.lr.larger_percent!).toBeLessThanOrEqual(60);
    expect(result.centering.lr.ratio).toMatch(/^\d+(\.\d)?\/\d+(\.\d)?$/);
    expect(result.crops).toHaveLength(9);
    expect(result.photo.quad_detected).toBe(true);
  });

  it("returns quad_detected false when no card is in the frame", () => {
    const png = syntheticCardPng({ empty: true });
    const result = inspectCardImage(png, "front");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.photo.quad_detected).toBe(false);
    expect(result.reason).toBe(GRADE_RULES.retake_rules.find((r) => r.id === "quad")?.reason);
  });

  it("reports a low Laplacian on a blurry photo (engine retake floor is blur_global)", () => {
    const sharp = syntheticCardPng({ left: 55, right: 45 });
    const blurry = syntheticCardPng({ left: 55, right: 45, blurRadius: 6 });
    const sharpImg = decodeImage(sharp);
    const blurImg = decodeImage(blurry);
    const sharpVar = laplacianVariance(toGray(sharpImg), sharpImg.width, sharpImg.height);
    const blurVar = laplacianVariance(toGray(blurImg), blurImg.width, blurImg.height);
    expect(sharpVar).toBeGreaterThan(blurVar);
    const result = inspectCardImage(blurry, "front");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.photo.blur_laplacian_var).toBeLessThan(Number(retakeThreshold(GRADE_RULES, "blur_global")));
  });

  it("flags glare on a corner", () => {
    const png = syntheticCardPng({
      left: 55,
      right: 45,
      glare: { x: 40, y: 40, r: 28 },
    });
    const result = inspectCardImage(png, "front");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.photo.glare_in_corner_or_border).toBe(true);
  });

  it("reports skew above the rules-file skew threshold", () => {
    const png = syntheticCardPng({
      width: 900,
      height: 1200,
      margin: 160,
      left: 55,
      right: 45,
      rotateDeg: 20,
    });
    const result = inspectCardImage(png, "front");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.photo.max_corner_angle_dev_deg).toBeGreaterThan(Number(retakeThreshold(GRADE_RULES, "skew")));
  });

  it("measures aspect from the detected quad before the canonical warp", () => {
    const cardH = 1760;
    const cardW = Math.round((cardH * 63.5) / 88.9);
    const margin = 80;
    const standard = inspectCardImage(
      syntheticCardPng({ width: cardW + margin * 2, height: cardH + margin * 2, margin }),
      "front",
    );
    expect(standard.ok).toBe(true);
    if (!standard.ok) return;
    expect(standard.photo.rectified_aspect_error_pct).toBeLessThan(
      Number(retakeThreshold(GRADE_RULES, "aspect")),
    );
    expect(standard.photo.quad_fit_residual_px).not.toBe(0.8);
    expect(standard.centering.lr.confidence).not.toBe(0.9);

    // A squat 16:9 "card" is over the 20% card_like cap: not a confident card outline, so it is
    // retaken (card not found) and never measured. Under the cap it would be an aspect retake.
    const squat = inspectCardImage(syntheticCardPng({ width: 1600, height: 900, margin: 40 }), "front");
    if (squat.ok) {
      expect(squat.photo.rectified_aspect_error_pct).toBeGreaterThan(Number(retakeThreshold(GRADE_RULES, "aspect")));
    } else {
      expect(squat.precheck?.card_like.outline_confident).not.toBe(true);
      expect(squat.precheck?.card_like.aspect_error_pct).toBeGreaterThan(Number(retakeThreshold(GRADE_RULES, "aspect")));
    }
  });

  it("returns a null axis when a border walk fails instead of 50/50 at confidence 0", () => {
    const raster = decodeImage(syntheticCardPng({ empty: true }));
    const { lr, tb } = measureCentering(raster);
    expect(lr.larger_percent).toBeNull();
    expect(lr.ratio).toBeNull();
    expect(lr.confidence).toBe(0);
    expect(tb.larger_percent).toBeNull();
    expect(tb.ratio).toBeNull();
    expect(tb.confidence).toBe(0);
  });
});
