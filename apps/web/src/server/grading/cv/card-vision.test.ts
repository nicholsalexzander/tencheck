import { describe, expect, it } from "vitest";
import { GRADE_RULES, RULES_ENGINE, defaultFindings, retakeThreshold, type PhotoQualityImage } from "@tencheck/shared";
import { inspectCardImage, laplacianVariance, measureCentering } from "./card-vision";
import { decodeImage, toGray } from "./image";
import { syntheticCardPng } from "./synthetic";

const CARD_MM = { w: 63.5, h: 88.9 };
const CARD_H = 1760;
const CARD_W = Math.round((CARD_H * CARD_MM.w) / CARD_MM.h);

function roundedCard(opts: { rotateDeg?: number; keystonePct?: number; occlude?: { edge: "left" | "right" | "top" | "bottom"; depthPx: number; spanFrac?: number }; margin?: number }) {
  const margin = opts.margin ?? 240;
  return syntheticCardPng({
    width: CARD_W + margin * 2,
    height: CARD_H + margin * 2,
    margin,
    left: 55,
    right: 45,
    cornerRadiusMm: 3.175,
    rotateDeg: opts.rotateDeg,
    keystonePct: opts.keystonePct,
    occlude: opts.occlude,
  });
}

/** Photo-quality retake reasons only — complete findings otherwise so missing_finding cannot fire. */
function photoRetakeReasons(photo: PhotoQualityImage): string[] {
  return RULES_ENGINE.retakeReasons(
    defaultFindings({
      photo_quality: [
        { ...photo, face: "front" },
        { ...photo, face: "back" },
      ],
    }),
  );
}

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

  it("fits residual to straight edges so a clean rounded card passes and an occluded edge fails", () => {
    const cardH = 1760;
    const cardW = Math.round((cardH * 63.5) / 88.9);
    const margin = 80;
    const large = { width: cardW + margin * 2, height: cardH + margin * 2, margin };
    const rounded = inspectCardImage(
      syntheticCardPng({ ...large, left: 55, right: 45, cornerRadiusMm: 3.175 }),
      "front",
    );
    expect(rounded.ok).toBe(true);
    if (!rounded.ok) return;
    console.info(`rounded residual 0deg = ${rounded.photo.quad_fit_residual_px}`);
    expect(rounded.photo.quad_fit_residual_px).toBeLessThanOrEqual(2);
    expect(rounded.photo.occlusion).toBe(false);

    const occluded = inspectCardImage(
      syntheticCardPng({
        ...large,
        left: 55,
        right: 45,
        cornerRadiusMm: 3.175,
        occlude: { edge: "right", depthPx: 36, spanFrac: 0.4 },
      }),
      "front",
    );
    expect(occluded.ok).toBe(true);
    if (!occluded.ok) return;
    console.info(`occluded residual = ${occluded.photo.quad_fit_residual_px}`);
    expect(occluded.photo.quad_fit_residual_px).toBeGreaterThan(2);
    expect(occluded.photo.occlusion).toBe(true);
  });

  it.each([
    { name: "0.25° rotation", rotateDeg: 0.25 },
    { name: "1° rotation", rotateDeg: 1 },
    { name: "2° rotation", rotateDeg: 2 },
    { name: "3° rotation", rotateDeg: 3 },
    { name: "5° rotation", rotateDeg: 5 },
    { name: "1% keystone", keystonePct: 1 },
    { name: "2% keystone", keystonePct: 2 },
  ])("rounded card $name has empty retake_reasons (aspect from fitted quad, not AABB)", ({ rotateDeg, keystonePct }) => {
    const result = inspectCardImage(roundedCard({ rotateDeg, keystonePct }), "front");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { rectified_aspect_error_pct: aspect, max_corner_angle_dev_deg: skew, quad_fit_residual_px: residual } =
      result.photo;
    const reasons = photoRetakeReasons(result.photo);
    console.info(
      `tilt ${rotateDeg ?? 0}deg keystone ${keystonePct ?? 0}% aspect=${aspect} skew=${skew} residual=${residual} reasons=${JSON.stringify(reasons)}`,
    );
    expect(residual).toBeLessThanOrEqual(2);
    expect(aspect).toBeLessThanOrEqual(Number(retakeThreshold(GRADE_RULES, "aspect")));
    expect(result.photo.occlusion).toBe(false);
    expect(reasons, `${rotateDeg ?? 0}deg ${keystonePct ?? 0}% reasons ${reasons.join(",")}`).toEqual([]);
  });

  it("reports ~3° skew from the fitted quad on a 3° tilt", () => {
    const result = inspectCardImage(roundedCard({ rotateDeg: 3 }), "front");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    console.info(`3deg skew = ${result.photo.max_corner_angle_dev_deg}`);
    expect(result.photo.max_corner_angle_dev_deg).toBeGreaterThan(2);
    expect(result.photo.max_corner_angle_dev_deg).toBeLessThan(4);
  });

  it("flags an occluded edge on a 4.5° tilt from residual, not a skew gate", () => {
    const result = inspectCardImage(
      roundedCard({
        rotateDeg: 4.5,
        occlude: { edge: "right", depthPx: 36, spanFrac: 0.4 },
      }),
      "front",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    console.info(
      `4.5deg occluded residual=${result.photo.quad_fit_residual_px} skew=${result.photo.max_corner_angle_dev_deg} occlusion=${result.photo.occlusion}`,
    );
    expect(result.photo.quad_fit_residual_px).toBeGreaterThan(3);
    expect(result.photo.max_corner_angle_dev_deg).toBeGreaterThan(4);
    expect(result.photo.occlusion).toBe(true);
    expect(photoRetakeReasons(result.photo)).toContain("occlusion");
  });

  it("retakes on aspect for a genuinely wrong 2.5×3.0 card", () => {
    const margin = 80;
    const result = inspectCardImage(
      syntheticCardPng({
        width: 1250 + margin * 2,
        height: 1500 + margin * 2,
        margin,
        left: 55,
        right: 45,
        cornerRadiusMm: 3.175,
      }),
      "front",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.photo.rectified_aspect_error_pct).toBeGreaterThan(Number(retakeThreshold(GRADE_RULES, "aspect")));
    expect(photoRetakeReasons(result.photo)).toContain("aspect");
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
