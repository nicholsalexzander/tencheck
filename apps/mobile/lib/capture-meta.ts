import type {
  CaptureMeta,
  CaptureMetaFace,
  CaptureMetaFraming,
  CaptureMetaLock,
  CaptureMetaPhotoSize,
  CaptureMetaQuadPhoto,
  CaptureMetaZoom,
  CaptureSource,
} from "@tencheck/shared";
import { captureMetaJson, parseCaptureMetaJson } from "@tencheck/shared";
import {
  CAPTURE_HEIGHT_MIN,
  CAPTURE_MARGIN_MIN,
  isHeightInCaptureBand,
  isMarginInCaptureBand,
} from "./card-detector/capture-policy";
import { aspectErrorPct, orderedPoints, quadAspect, quadHeightFraction } from "./card-detector/quad";
import type { CardDetection, CardQuad, NormalizedPoint } from "./card-detector/types";
import type { LiveCardDetectorFocusLog } from "./capture-frame";

export type CaptureTrigger = "auto" | "manual" | "library";

export type PhotoWh = { w: number; h: number };

export type CapturePhotoSizePair = {
  before?: PhotoWh | null;
  after?: PhotoWh | null;
};

export function captureSourceFrom(input: {
  trigger: CaptureTrigger;
  finderLive: boolean;
}): CaptureSource {
  if (input.trigger === "library") return "library";
  if (input.finderLive) return input.trigger === "auto" ? "live_finder_auto" : "live_finder_manual";
  return "expo_camera_fallback";
}

function round(n: number, digits: number): number {
  if (!Number.isFinite(n)) return 0;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

function roundPoint(p: NormalizedPoint): { x: number; y: number } {
  return { x: round(p.x, 4), y: round(p.y, 4) };
}

function aspectOf(w: number, h: number): number | null {
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  return round(w / h, 4);
}

function asPhotoWh(width?: number, height?: number): PhotoWh | null {
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
  if (!width || !height || width <= 0 || height <= 0) return null;
  return { w: Math.round(width), h: Math.round(height) };
}

/** Per-edge gap from the quad to the frame, as a 0–1 fraction of the frame. */
export function frameEdgeMargins(quad: CardQuad): {
  left: number;
  right: number;
  top: number;
  bottom: number;
} {
  const pts = orderedPoints(quad);
  let left = 1;
  let right = 1;
  let top = 1;
  let bottom = 1;
  for (const p of pts) {
    left = Math.min(left, p.x);
    right = Math.min(right, 1 - p.x);
    top = Math.min(top, p.y);
    bottom = Math.min(bottom, 1 - p.y);
  }
  return { left, right, top, bottom };
}

export function captureLockReadings(detection: CardDetection | null): CaptureMetaLock | null {
  if (!detection) return null;
  const { corners } = detection;
  const margins = frameEdgeMargins(corners);
  const height = quadHeightFraction(corners);
  return {
    margin_left_pct: round(margins.left * 100, 2),
    margin_right_pct: round(margins.right * 100, 2),
    margin_top_pct: round(margins.top * 100, 2),
    margin_bottom_pct: round(margins.bottom * 100, 2),
    card_height_pct: round(height * 100, 2),
    aspect_error_pct: round(aspectErrorPct(quadAspect(corners)), 2),
    confidence: round(detection.confidence, 3),
    margin_ok: isMarginInCaptureBand(corners),
    height_ok: isHeightInCaptureBand(corners),
  };
}

export function zoomFromFocusLog(
  log:
    | LiveCardDetectorFocusLog
    | {
        lens?: string;
        model?: string;
        min_focus_distance_mm?: number;
        minFocusDistanceMm?: number;
        computed_zoom?: number;
        computedZoom?: number;
        clamped_zoom?: number;
        clampedZoom?: number;
        video_zoom_factor?: number;
        videoZoomFactor?: number;
      }
    | null
    | undefined,
): CaptureMetaZoom | null {
  if (!log) return null;
  const rec = log as Record<string, unknown>;
  const model = typeof rec.model === "string" ? rec.model : "";
  const computed = Number(rec.computed_zoom ?? rec.computedZoom);
  const clamped = Number(rec.clamped_zoom ?? rec.clampedZoom);
  const applied = Number(rec.video_zoom_factor ?? rec.videoZoomFactor ?? clamped);
  const minFocus = Number(rec.min_focus_distance_mm ?? rec.minFocusDistanceMm);
  const lens = typeof rec.lens === "string" && rec.lens.trim() ? rec.lens : "builtInWideAngleCamera";
  if (!model.trim() || !Number.isFinite(computed) || !Number.isFinite(clamped) || !Number.isFinite(minFocus)) {
    return null;
  }
  return {
    applied: round(Number.isFinite(applied) ? applied : clamped, 3),
    computed: round(computed, 3),
    clamped: round(clamped, 3),
    lens,
    min_focus_distance_mm: round(minFocus, 2),
    model,
  };
}

/**
 * Map a preview-normalized point into the captured photo. When the still is a
 * center crop of the preview (tighter aspect), edge points go outside 0–1.
 */
export function mapPreviewPointToPhoto(
  p: NormalizedPoint,
  preview: PhotoWh,
  photo: PhotoWh,
): { x: number; y: number } {
  const previewAspect = preview.w / preview.h;
  const photoAspect = photo.w / photo.h;
  if (!Number.isFinite(previewAspect) || !Number.isFinite(photoAspect) || previewAspect <= 0 || photoAspect <= 0) {
    return { x: p.x, y: p.y };
  }
  if (Math.abs(previewAspect - photoAspect) < 0.005) return { x: p.x, y: p.y };
  if (photoAspect < previewAspect) {
    const visible = photoAspect / previewAspect;
    return { x: (p.x - 0.5) / visible + 0.5, y: p.y };
  }
  const visible = previewAspect / photoAspect;
  return { x: p.x, y: (p.y - 0.5) / visible + 0.5 };
}

export function mapQuadToPhoto(
  quad: CardQuad,
  preview: PhotoWh,
  photo: PhotoWh,
): CaptureMetaQuadPhoto {
  return {
    tl: roundPoint(mapPreviewPointToPhoto(quad.topLeft, preview, photo)),
    tr: roundPoint(mapPreviewPointToPhoto(quad.topRight, preview, photo)),
    br: roundPoint(mapPreviewPointToPhoto(quad.bottomRight, preview, photo)),
    bl: roundPoint(mapPreviewPointToPhoto(quad.bottomLeft, preview, photo)),
  };
}

export function captureFraming(input: {
  preview?: { width?: number; height?: number } | null;
  photo?: { width?: number; height?: number } | null;
  quad?: CardQuad | null;
}): CaptureMetaFraming | null {
  const preview = asPhotoWh(input.preview?.width, input.preview?.height);
  const photo = asPhotoWh(input.photo?.width, input.photo?.height);
  const previewAspect = preview ? aspectOf(preview.w, preview.h) : null;
  const photoAspect = photo ? aspectOf(photo.w, photo.h) : null;
  if (!preview || !photo || previewAspect == null || photoAspect == null) return null;
  const framing: CaptureMetaFraming = {
    preview_w: preview.w,
    preview_h: preview.h,
    preview_aspect: previewAspect,
    photo_w: photo.w,
    photo_h: photo.h,
    photo_aspect: photoAspect,
  };
  if (input.quad) framing.quad_photo = mapQuadToPhoto(input.quad, preview, photo);
  return framing;
}

export function attachPreparePhotoSize(
  face: CaptureMetaFace | undefined,
  size: CapturePhotoSizePair | null | undefined,
): CaptureMetaFace | undefined {
  if (!face) return undefined;
  const before = size?.before ?? face.photo_size?.before ?? null;
  const after = size?.after ?? face.photo_size?.after ?? null;
  if (!before && !after) return face;
  const photo_size: CaptureMetaPhotoSize = {
    ...(before ? { before } : { before: null }),
    ...(after ? { after } : { after: null }),
  };
  return { ...face, photo_size };
}

export function buildCaptureMetaFace(input: {
  source: CaptureSource;
  detection?: CardDetection | null;
  focus?: Parameters<typeof zoomFromFocusLog>[0];
  preview?: { width?: number; height?: number } | null;
  photo?: { width?: number; height?: number } | null;
}): CaptureMetaFace {
  const finder = input.source === "live_finder_auto" || input.source === "live_finder_manual";
  const face: CaptureMetaFace = { source: input.source };
  if (finder) {
    const zoom = zoomFromFocusLog(input.focus);
    if (zoom) face.zoom = zoom;
    const lock = captureLockReadings(input.detection ?? null);
    if (lock) face.lock = lock;
  }
  const framing = captureFraming({
    preview: input.preview,
    photo: input.photo,
    quad: finder ? input.detection?.corners ?? null : null,
  });
  if (framing) face.framing = framing;
  const before = asPhotoWh(input.photo?.width, input.photo?.height);
  if (before) face.photo_size = { before, after: null };
  return face;
}

export function buildUploadCaptureMeta(input: {
  front?: CaptureMetaFace;
  back?: CaptureMetaFace | null;
  frontPhotoSize?: CapturePhotoSizePair | null;
  backPhotoSize?: CapturePhotoSizePair | null;
  appVersion?: string | null;
  appBuild?: string | null;
}): CaptureMeta | null {
  const front = attachPreparePhotoSize(input.front, input.frontPhotoSize ?? undefined);
  const back = attachPreparePhotoSize(input.back ?? undefined, input.backPhotoSize ?? undefined);
  const meta: CaptureMeta = {
    ...(front ? { front } : {}),
    ...(back ? { back } : {}),
    ...(input.appVersion ? { app_version: input.appVersion } : {}),
    ...(input.appBuild ? { app_build: input.appBuild } : {}),
  };
  return parseCaptureMetaJson(meta);
}

export function serializeCaptureMeta(meta: CaptureMeta | null | undefined): string | null {
  if (!meta) return null;
  return captureMetaJson(meta);
}

export { CAPTURE_HEIGHT_MIN, CAPTURE_MARGIN_MIN };
