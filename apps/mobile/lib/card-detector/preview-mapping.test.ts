import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  PORTRAIT_VIDEO_CONNECTION_ORIENTATION,
  PORTRAIT_VISION_IMAGE_ORIENTATION,
  rotateNormalized90Cw,
  visionPointToPreview,
} from "./preview-mapping";

const SWIFT = fileURLToPath(
  new URL("../../modules/live-card-detector/ios/LiveCardDetectorView.swift", import.meta.url),
);

describe("portrait frame → preview mapping", () => {
  it("keeps a top-of-frame Vision point at the top of the portrait preview", () => {
    // Vision lower-left origin: y = 0.88 is near the top of a portrait buffer.
    const topLeft = visionPointToPreview({ x: 0.3, y: 0.88 });
    const topRight = visionPointToPreview({ x: 0.7, y: 0.88 });
    expect(topLeft.y).toBeCloseTo(0.12);
    expect(topRight.y).toBeCloseTo(0.12);
    expect(topLeft.x).toBeLessThan(topRight.x);
    expect(topLeft.y).toBeLessThan(0.5);
  });

  it("does not apply a second 90° rotation on top of a portrait video connection", () => {
    expect(PORTRAIT_VIDEO_CONNECTION_ORIENTATION).toBe("portrait");
    expect(PORTRAIT_VISION_IMAGE_ORIENTATION).toBe("up");

    const previewTop = visionPointToPreview({ x: 0.5, y: 0.9 });
    const twisted = rotateNormalized90Cw(previewTop);
    expect(previewTop.y).toBeCloseTo(0.1);
    expect(Math.abs(twisted.y - previewTop.y)).toBeGreaterThan(0.3);
    expect(twisted.x).not.toBeCloseTo(previewTop.x, 1);
  });

  it("LiveCardDetectorView uses .up when the connection is already portrait", () => {
    const src = readFileSync(SWIFT, "utf8");
    expect(src).toContain("connection.videoOrientation = .portrait");
    expect(src).toContain("connection.videoOrientation == .portrait ? .up : .right");
    expect(src).not.toMatch(/VNImageRequestHandler\(cmSampleBuffer: sampleBuffer, orientation: \.right/);
  });
});

describe("native still capture must reject instead of crashing", () => {
  it("raises the photo output max to .quality and clamps the per-photo setting", () => {
    const src = readFileSync(SWIFT, "utf8");
    expect(src).toContain("photoOutput.maxPhotoQualityPrioritization = .quality");
    expect(src).toContain("settings.photoQualityPrioritization = maxQ.rawValue >=");
    expect(src).toContain("SESSION_NOT_RUNNING");
    expect(src).toContain("CONNECTION_INACTIVE");
    expect(src).toContain("CAPTURE_TIMEOUT");
    expect(src).toContain("NO_PHOTO");
    expect(src).toContain("connection.isEnabled, connection.isActive");
  });
});
