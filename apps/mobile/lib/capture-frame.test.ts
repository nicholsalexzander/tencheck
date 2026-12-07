import { describe, expect, it } from "vitest";
import { SCAN_MAX_LONG_EDGE_PX, downscaleSize } from "@tencheck/shared";
import {
  MIN_GUIDE_LONG_FRACTION,
  cameraPreviewSize,
  cameraPreviewTop,
  captureFrameWidth,
  guideLongFraction,
  largestFourByThreePictureSize,
} from "./capture-frame";

const ASPECT = 63.5 / 88.9;

const PHONES = [
  { name: "iPhone SE", width: 375, height: 667 },
  { name: "iPhone 15", width: 393, height: 852 },
  { name: "iPhone 15 Pro Max", width: 430, height: 932 },
] as const;

function layout(screenWidth: number, cardAspect = ASPECT) {
  const preview = cameraPreviewSize(screenWidth);
  const frameWidth = captureFrameWidth({
    previewWidth: preview.width,
    previewHeight: preview.height,
    cardAspect,
  });
  return {
    preview,
    frameWidth,
    longFraction: guideLongFraction({
      frameWidth,
      previewHeight: preview.height,
      cardAspect,
    }),
  };
}

describe("3:4 camera preview geometry", () => {
  it("is always 3:4 portrait: height = width * 4/3", () => {
    for (const phone of PHONES) {
      const preview = cameraPreviewSize(phone.width);
      expect(preview.width).toBe(phone.width);
      expect(preview.height).toBeCloseTo((phone.width * 4) / 3);
      expect(preview.width / preview.height).toBeCloseTo(3 / 4);
    }
  });

  it("centers the 3:4 view on the screen so the dark surround sits outside it", () => {
    for (const phone of PHONES) {
      const preview = cameraPreviewSize(phone.width);
      const top = cameraPreviewTop(phone.height, preview.height);
      expect(top).toBeCloseTo((phone.height - preview.height) / 2);
      expect(top + preview.height).toBeLessThanOrEqual(phone.height + 1e-6);
    }
  });

  it("sizes the card guide inside the 3:4 view, not the full screen", () => {
    for (const phone of PHONES) {
      const { preview, frameWidth } = layout(phone.width);
      const guideHeight = frameWidth / ASPECT;
      expect(frameWidth).toBeLessThanOrEqual(preview.width);
      expect(guideHeight).toBeLessThanOrEqual(preview.height);
      // Full-screen height is taller than 4/3; the guide must not use that extra space.
      expect(guideHeight).toBeLessThan(phone.height - 80);
    }
  });

  it("keeps the guide long side at least ~60% of the 3:4 photo so 1200 px is comfortable", () => {
    for (const phone of PHONES) {
      const { longFraction } = layout(phone.width);
      expect(longFraction).toBeGreaterThanOrEqual(MIN_GUIDE_LONG_FRACTION);
      const cardLongPx = longFraction * SCAN_MAX_LONG_EDGE_PX;
      expect(cardLongPx).toBeGreaterThanOrEqual(1440);
      expect(cardLongPx).toBeGreaterThan(1200);
    }
  });

  it("fits the whole guide on a short 3:4 preview", () => {
    const w = captureFrameWidth({ previewWidth: 430, previewHeight: 400, cardAspect: ASPECT });
    expect(w / ASPECT).toBeLessThanOrEqual(400 - 80 + 1e-6);
  });

  it("is limited by preview width minus 24 pt margins when height allows", () => {
    const w = captureFrameWidth({ previewWidth: 320, previewHeight: 900, cardAspect: ASPECT });
    expect(w).toBe(320 - 48);
  });

  it("never goes negative on a tiny preview", () => {
    expect(
      captureFrameWidth({ previewWidth: 100, previewHeight: 50, cardAspect: ASPECT }),
    ).toBeGreaterThanOrEqual(0);
  });
});

describe("largestFourByThreePictureSize", () => {
  it("picks the largest 4:3 WxH and ignores 16:9 and named presets", () => {
    expect(
      largestFourByThreePictureSize([
        "3840x2160",
        "1920x1080",
        "4032x3024",
        "1920x1440",
        "Photo",
        "High",
      ]),
    ).toBe("4032x3024");
  });

  it("accepts portrait 3:4 labels", () => {
    expect(largestFourByThreePictureSize(["3024x4032", "640x480"])).toBe("3024x4032");
  });

  it("returns undefined when no numeric 4:3 size exists", () => {
    expect(largestFourByThreePictureSize(["3840x2160", "Photo", "High"])).toBeUndefined();
  });
});

describe("upload dimensions after the 2400 long-edge downscale", () => {
  it("keeps a 3:4 capture at 1800x2400", () => {
    expect(downscaleSize(3024, 4032)).toEqual({ width: 1800, height: 2400, didScale: true });
  });

  it("the old tall iOS crop stayed well under 1200 px wide", () => {
    const old = downscaleSize(1860, 4032);
    expect(old.height).toBe(2400);
    expect(old.width).toBeLessThan(1200);
    expect(old).toEqual({ width: 1107, height: 2400, didScale: true });
  });
});
