import { describe, expect, it } from "vitest";
import { parseCaptureMetaJson } from "@tencheck/shared";
import { CAPTURE_HEIGHT_MIN, CAPTURE_MARGIN_MIN } from "./card-detector/capture-policy";
import { minFrameMargin, point, portraitCardNormalizedSize, quadHeightFraction } from "./card-detector/quad";
import type { CardDetection, CardQuad } from "./card-detector/types";
import {
  attachPreparePhotoSize,
  buildCaptureMetaFace,
  buildUploadCaptureMeta,
  captureLockReadings,
  captureSourceFrom,
  frameEdgeMargins,
  mapPreviewPointToPhoto,
  serializeCaptureMeta,
  zoomFromFocusLog,
} from "./capture-meta";

function portraitCard(height = 0.8): CardQuad {
  const w = portraitCardNormalizedSize(height).width;
  return {
    topLeft: point(0.5 - w / 2, 0.5 - height / 2),
    topRight: point(0.5 + w / 2, 0.5 - height / 2),
    bottomRight: point(0.5 + w / 2, 0.5 + height / 2),
    bottomLeft: point(0.5 - w / 2, 0.5 + height / 2),
  };
}

function detection(partial?: Partial<CardDetection>): CardDetection {
  return {
    corners: portraitCard(),
    confidence: 0.91,
    stable: true,
    holderSuspected: false,
    ...partial,
  };
}

describe("captureSourceFrom", () => {
  it("maps finder auto/manual, expo fallback, and library", () => {
    expect(captureSourceFrom({ trigger: "auto", finderLive: true })).toBe("live_finder_auto");
    expect(captureSourceFrom({ trigger: "manual", finderLive: true })).toBe("live_finder_manual");
    expect(captureSourceFrom({ trigger: "manual", finderLive: false })).toBe("expo_camera_fallback");
    expect(captureSourceFrom({ trigger: "library", finderLive: true })).toBe("library");
  });
});

describe("captureLockReadings", () => {
  it("records per-edge margins, height, aspect error, confidence, and 8%/60% flags", () => {
    const quad = portraitCard(0.8);
    const lock = captureLockReadings(detection({ corners: quad }));
    expect(lock).toBeTruthy();
    expect(lock!.margin_ok).toBe(true);
    expect(lock!.height_ok).toBe(true);
    expect(lock!.confidence).toBe(0.91);
    expect(lock!.card_height_pct).toBeCloseTo(quadHeightFraction(quad) * 100, 1);
    expect(lock!.margin_left_pct).toBeCloseTo(frameEdgeMargins(quad).left * 100, 1);
    expect(lock!.margin_top_pct).toBeGreaterThan(CAPTURE_MARGIN_MIN * 100);
    expect(lock!.card_height_pct).toBeGreaterThan(CAPTURE_HEIGHT_MIN * 100);
    expect(minFrameMargin(quad)).toBeGreaterThanOrEqual(CAPTURE_MARGIN_MIN);

    const flush = captureLockReadings(detection({ corners: portraitCard(1) }));
    expect(flush?.margin_ok).toBe(false);
    expect(flush?.height_ok).toBe(true);

    const small = captureLockReadings(detection({ corners: portraitCard(0.5) }));
    expect(small?.height_ok).toBe(false);
    expect(small?.margin_ok).toBe(true);
  });
});

describe("zoomFromFocusLog", () => {
  it("copies applied/computed/clamped zoom, lens, min focus, and hardware model", () => {
    expect(
      zoomFromFocusLog({
        lens: "builtInWideAngleCamera",
        model: "iPhone14,5",
        min_focus_distance_mm: 150,
        computed_zoom: 2.8,
        clamped_zoom: 2.5,
        video_zoom_factor: 2.5,
      }),
    ).toEqual({
      applied: 2.5,
      computed: 2.8,
      clamped: 2.5,
      lens: "builtInWideAngleCamera",
      min_focus_distance_mm: 150,
      model: "iPhone14,5",
    });
  });
});

describe("mapPreviewPointToPhoto", () => {
  it("is identity when preview and photo share a 3:4 aspect", () => {
    const p = { x: 0.2, y: 0.1 };
    expect(mapPreviewPointToPhoto(p, { w: 393, h: 524 }, { w: 3024, h: 4032 })).toEqual(p);
  });

  it("pushes preview-edge x outside 0–1 when the still is cropped tighter", () => {
    const mapped = mapPreviewPointToPhoto({ x: 0, y: 0.5 }, { w: 393, h: 524 }, { w: 1105, h: 2400 });
    expect(mapped.x).toBeLessThan(0);
    expect(mapped.y).toBe(0.5);
    const center = mapPreviewPointToPhoto({ x: 0.5, y: 0.5 }, { w: 393, h: 524 }, { w: 1105, h: 2400 });
    expect(center.x).toBeCloseTo(0.5);
  });
});

describe("buildCaptureMetaFace", () => {
  it("builds finder telemetry without images, user ids, or capture-hint corners", () => {
    const face = buildCaptureMetaFace({
      source: "live_finder_auto",
      detection: detection(),
      focus: {
        model: "iPhone14,5",
        minFocusDistanceMm: 150,
        computedZoom: 2.8,
        clampedZoom: 2.5,
        videoZoomFactor: 2.5,
      },
      preview: { width: 393, height: 524 },
      photo: { width: 3024, height: 4032 },
    });
    expect(face.source).toBe("live_finder_auto");
    expect(face.zoom?.model).toBe("iPhone14,5");
    expect(face.lock?.margin_ok).toBe(true);
    expect(face.framing?.quad_photo?.tl).toMatchObject({ x: expect.any(Number), y: expect.any(Number) });
    expect(face.photo_size?.before).toEqual({ w: 3024, h: 4032 });
    const json = JSON.stringify(face);
    expect(json).not.toMatch(/user_id|device_id|file:\/\/|data:image|capture_hint/);
  });

  it("omits lock and zoom for library captures", () => {
    const face = buildCaptureMetaFace({
      source: "library",
      detection: detection(),
      focus: { model: "iPhone14,5", minFocusDistanceMm: 150, computedZoom: 2, clampedZoom: 2 },
      photo: { width: 3024, height: 4032 },
    });
    expect(face.source).toBe("library");
    expect(face.lock).toBeUndefined();
    expect(face.zoom).toBeUndefined();
    expect(face.framing?.quad_photo).toBeUndefined();
  });
});

describe("buildUploadCaptureMeta", () => {
  it("merges prepare-photo sizes and strips unknown keys", () => {
    const face = buildCaptureMetaFace({
      source: "live_finder_manual",
      detection: detection(),
      preview: { width: 393, height: 524 },
      photo: { width: 3024, height: 4032 },
    });
    const merged = attachPreparePhotoSize(face, { before: { w: 3024, h: 4032 }, after: { w: 1800, h: 2400 } });
    expect(merged?.photo_size).toEqual({ before: { w: 3024, h: 4032 }, after: { w: 1800, h: 2400 } });

    const meta = buildUploadCaptureMeta({
      front: face,
      frontPhotoSize: { before: { w: 3024, h: 4032 }, after: { w: 1800, h: 2400 } },
      appVersion: "0.1.0",
      appBuild: "20",
    });
    expect(meta?.front?.photo_size?.after).toEqual({ w: 1800, h: 2400 });
    expect(meta?.app_build).toBe("20");
    const json = serializeCaptureMeta(meta);
    expect(json).toBeTruthy();
    expect(parseCaptureMetaJson(json)).toEqual(meta);
    expect(json).not.toMatch(/user_id|corners":|"hint"/);
  });
});
