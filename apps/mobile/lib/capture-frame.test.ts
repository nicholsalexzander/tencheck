import { describe, expect, it } from "vitest";
import { SCAN_MAX_LONG_EDGE_PX, downscaleSize } from "@tencheck/shared";
import {
  CAPTURE_PHOTO_SIZE_EVENT,
  LIVE_CARD_DETECTOR_FOCUS_EVENT,
  IOS_AVCAPTURE_PICTURE_PRESETS,
  MIN_GUIDE_LONG_FRACTION,
  MIN_NUMERIC_PICTURE_LONG_SIDE,
  cameraPreviewSize,
  cameraPreviewTop,
  captureFrameWidth,
  capturePhotoSizeLogLine,
  liveCardDetectorFocusLogLine,
  choosePictureSize,
  guideLongFraction,
  largestFourByThreePictureSize,
  liveDetectorPictureSize,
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
  it("picks the largest 4:3 WxH at or above 3024 and ignores 16:9 and named presets", () => {
    expect(MIN_NUMERIC_PICTURE_LONG_SIDE).toBe(3024);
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

  it("accepts portrait 3:4 labels at or above 3024", () => {
    expect(largestFourByThreePictureSize(["3024x4032", "640x480"])).toBe("3024x4032");
  });

  it("returns undefined when no numeric 4:3 size exists", () => {
    expect(largestFourByThreePictureSize(["3840x2160", "Photo", "High"])).toBeUndefined();
  });

  it("never chooses iOS VGA 640x480 from the real AVCaptureSession preset list", () => {
    expect([...IOS_AVCAPTURE_PICTURE_PRESETS]).toEqual([
      "3840x2160",
      "1920x1080",
      "1280x720",
      "640x480",
      "352x288",
      "Photo",
      "High",
      "Medium",
      "Low",
    ]);
    expect(largestFourByThreePictureSize(IOS_AVCAPTURE_PICTURE_PRESETS)).toBeUndefined();
    expect(choosePictureSize(IOS_AVCAPTURE_PICTURE_PRESETS, "ios")).toBe("Photo");
    expect(choosePictureSize(IOS_AVCAPTURE_PICTURE_PRESETS, "ios")).not.toBe("640x480");
  });

  it("on Android keeps the largest 4:3 size only when the long side is >= 3024", () => {
    expect(choosePictureSize(["4032x3024", "1920x1440", "640x480"], "android")).toBe("4032x3024");
    expect(choosePictureSize(["640x480", "1920x1080", "Photo"], "android")).toBeUndefined();
  });

  it("on iOS allows a numeric size only when the long side is >= 3024, else Photo", () => {
    expect(choosePictureSize(["4032x3024", "640x480", "Photo"], "ios")).toBe("4032x3024");
    expect(choosePictureSize(["640x480", "High"], "ios")).toBeUndefined();
  });

  it("labels the native live-detector still as Photo / max_quality (full-size, not a crop)", () => {
    expect(liveDetectorPictureSize("ios")).toBe("Photo");
    expect(liveDetectorPictureSize("android")).toBe("max_quality");
  });

  it("emits one capture_photo_size line with pictureSize, available sizes, WxH, and refusal", () => {
    const line = capturePhotoSizeLogLine({
      stage: "raw",
      face: "front",
      pictureSize: "Photo",
      availablePictureSizes: IOS_AVCAPTURE_PICTURE_PRESETS,
      width: 3024,
      height: 4032,
      refused: false,
    });
    const logged = JSON.parse(line) as Record<string, unknown>;
    expect(logged.event).toBe(CAPTURE_PHOTO_SIZE_EVENT);
    expect(logged.event).toBe("capture_photo_size");
    expect(logged.picture_size).toBe("Photo");
    expect(logged.available_picture_sizes).toEqual([...IOS_AVCAPTURE_PICTURE_PRESETS]);
    expect(logged.width).toBe(3024);
    expect(logged.height).toBe(4032);
    expect(logged.face).toBe("front");
    expect(logged.refused).toBe(false);
    const refused = JSON.parse(
      capturePhotoSizeLogLine({
        stage: "raw",
        face: "front",
        pictureSize: "640x480",
        availablePictureSizes: IOS_AVCAPTURE_PICTURE_PRESETS,
        width: 480,
        height: 640,
        refused: true,
      }),
    ) as Record<string, unknown>;
    expect(refused.refused).toBe(true);
    expect(refused.width).toBe(480);
    expect(refused.height).toBe(640);
  });

  it("emits a Release live_card_detector_focus line with model, min focus, and both zoom values", () => {
    const line = liveCardDetectorFocusLogLine({
      model: "iPhone14,5",
      minFocusDistanceMm: 150,
      computedZoom: 2.8,
      clampedZoom: 2.5,
      videoZoomFactor: 2.5,
    });
    const logged = JSON.parse(line) as Record<string, unknown>;
    expect(logged.event).toBe(LIVE_CARD_DETECTOR_FOCUS_EVENT);
    expect(logged.event).toBe("live_card_detector_focus");
    expect(logged.lens).toBe("builtInWideAngleCamera");
    expect(logged.model).toBe("iPhone14,5");
    expect(logged.min_focus_distance_mm).toBe(150);
    expect(logged.computed_zoom).toBe(2.8);
    expect(logged.clamped_zoom).toBe(2.5);
    expect(logged.video_zoom_factor).toBe(2.5);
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
