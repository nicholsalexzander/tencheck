import { describe, expect, it } from "vitest";
import { GRADE_RULES, retakeThreshold } from "@tencheck/shared";
import { inspectCardImage } from "./card-vision";
import { syntheticCardPng } from "./synthetic";
import { roundedCard, photoRetakeReasons } from "./card-vision-test-cards";
// Split from card-vision.test.ts (PR #27 round 5) to stay under Vitest's 60 s worker RPC limit
// ("Timeout calling onTaskUpdate", 80.5 s on CI). Tests unchanged.
describe("card vision", () => {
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
});
