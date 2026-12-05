import { describe, expect, it } from "vitest";
import { cvPrechecks, firstFailingReason } from "@tencheck/shared";
import { locateCard, quadIoU } from "./card-locator";
import { cardOnWood, fillRect, woodRaster } from "./card-locator.test.helpers";
import { inspectCardImage } from "./card-vision";
import { decodeImage, encodePng } from "./image";
import { syntheticCardPng } from "./synthetic";

const reasonOf = (precheck: unknown) => firstFailingReason(precheck, { cv_prechecks: cvPrechecks() });

describe("card locator", () => {
  it("finds a card filling about half the frame on wood grain and measures it from the located outline", () => {
    const { png, gt } = cardOnWood();
    const work = decodeImage(png);
    const located = locateCard(work);
    expect(located).not.toBeNull();
    expect(quadIoU(located!.quad, gt)).toBeGreaterThan(0.93);

    const result = inspectCardImage(png, "front");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.precheck.card_like.outline_confident).toBe(true);
    expect(quadIoU(result.quad.points, gt)).toBeGreaterThan(0.93);
    expect(result.precheck.card_like.aspect_error_pct).toBeLessThan(3);
    expect(reasonOf(result.precheck)).toBeNull();
  });

  it("returns no card on empty wood, and the photo is retaken as card-not-found (never graded)", () => {
    const png = encodePng(woodRaster());
    expect(locateCard(decodeImage(png))).toBeNull();
    const result = inspectCardImage(png, "front");
    expect(result.ok).toBe(false);
    expect(result.precheck?.card_like.outline_confident).toBe(false);
    expect(reasonOf(result.precheck)).toBe("precheck_card_not_found");
  });

  it("still rejects a blank card-shaped sheet as not card-like", () => {
    const png = syntheticCardPng({ variant: "reject_not_card_like" });
    const result = inspectCardImage(png, "front");
    expect(result.precheck).toBeDefined();
    expect(["precheck_not_card_like", "precheck_card_not_found"]).toContain(reasonOf(result.precheck));
  });

  it("never grades a card whose bottom edge is hidden by a stand lip that runs past both corners", () => {
    const { png: woodPng, gt } = cardOnWood();
    const img = decodeImage(woodPng);
    // Dark acrylic/plastic stand lip across the bottom 12% of the card, wider than the card.
    const lipTop = Math.round(gt[3].y - (gt[3].y - gt[0].y) * 0.12);
    fillRect(img, gt[0].x - 120, lipTop, gt[1].x + 120, gt[3].y + 40, [38, 40, 44]);
    const result = inspectCardImage(encodePng(img), "front");
    if (!result.ok) {
      expect(reasonOf(result.precheck)).toBe("precheck_card_not_found");
      return;
    }
    // If an outline is accepted it must be the visible part, which is not card-shaped: aspect retake.
    expect(result.photo.rectified_aspect_error_pct).toBeGreaterThan(1.5);
  });
});
