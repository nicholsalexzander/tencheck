import { describe, expect, it } from "vitest";
import { GRADE_RULES, retakeThreshold } from "@tencheck/shared";
import { inspectCardImage, laplacianVariance } from "./card-vision";
import { decodeImage, toGray } from "./image";
import { syntheticCardPng } from "./synthetic";

describe("card vision", () => {
  it("detects a sharp synthetic card and measures ~58/42 left/right centering", () => {
    const png = syntheticCardPng({ left: 58, right: 42, top: 52, bottom: 48 });
    const result = inspectCardImage(png, "front");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.centering.lr.larger_percent).toBeGreaterThanOrEqual(56);
    expect(result.centering.lr.larger_percent).toBeLessThanOrEqual(60);
    expect(result.centering.lr.ratio).toMatch(/^\d+\/\d+$/);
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
});
