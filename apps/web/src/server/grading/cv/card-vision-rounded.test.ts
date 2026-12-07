import { describe, expect, it } from "vitest";
import { GRADE_RULES, retakeThreshold } from "@tencheck/shared";
import { inspectCardImage } from "./card-vision";
import { syntheticCardPng } from "./synthetic";
import { roundedCard, photoRetakeReasons } from "./card-vision-test-cards";

// Split from card-vision.test.ts (PR #27 round 5): that file ran 80.5 s on CI and hit Vitest's
// "Timeout calling onTaskUpdate". Tests unchanged.
describe("card vision", () => {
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

});
