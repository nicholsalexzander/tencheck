/**
 * Scan camera is a 3:4 portrait preview (width = screen width, height = width * 4/3).
 * expo-camera on iOS scales the captured photo to the preview view's aspect, so a
 * full-screen CameraView on a tall phone cropped 12MP 3:4 down to ~0.46 and produced
 * 1105x2400 uploads. Matching the view to 3:4 keeps ~1800x2400 after the 2400 long-edge
 * downscale. The card guide is sized inside that 3:4 view, not the full screen.
 */
export const PORTRAIT_PHOTO_ASPECT = 3 / 4;
export const MIN_GUIDE_LONG_FRACTION = 0.6;
/** Horizontal inset of the guide inside the 3:4 preview. */
export const GUIDE_INSET_X = 48;
/** Vertical inset of the guide inside the 3:4 preview. */
export const GUIDE_INSET_Y = 80;

export function cameraPreviewSize(screenWidth: number): { width: number; height: number } {
  return { width: screenWidth, height: (screenWidth * 4) / 3 };
}

export function cameraPreviewTop(screenHeight: number, previewHeight: number): number {
  return Math.max(0, (screenHeight - previewHeight) / 2);
}

/**
 * Width of the card guide inside the 3:4 camera preview. A card filling the guide
 * is at least ~60% of the photo's long side, so a 2400 px long-edge upload has a
 * card long side of at least ~1440 px (above the 1200 px server floor).
 */
export function captureFrameWidth(opts: {
  previewWidth: number;
  previewHeight: number;
  cardAspect: number;
}): number {
  const maxW = opts.previewWidth - GUIDE_INSET_X;
  const maxH = opts.previewHeight - GUIDE_INSET_Y;
  let w = maxW;
  if (opts.cardAspect > 0 && w / opts.cardAspect > maxH) w = maxH * opts.cardAspect;
  return Math.max(0, w);
}

/** Guide long side (card height) as a fraction of the 3:4 preview's long side. */
export function guideLongFraction(opts: {
  frameWidth: number;
  previewHeight: number;
  cardAspect: number;
}): number {
  if (opts.previewHeight <= 0 || opts.cardAspect <= 0) return 0;
  return opts.frameWidth / opts.cardAspect / opts.previewHeight;
}

/**
 * iOS expo-camera `getAvailablePictureSizesAsync` returns AVCaptureSession
 * presets, not sensor pixel sizes. The only numeric 4:3 entry is VGA.
 */
export const IOS_AVCAPTURE_PICTURE_PRESETS = [
  "3840x2160",
  "1920x1080",
  "1280x720",
  "640x480",
  "352x288",
  "Photo",
  "High",
  "Medium",
  "Low",
] as const;

/** Ignore numeric presets smaller than a 12MP 3:4 still (3024 long side). */
export const MIN_NUMERIC_PICTURE_LONG_SIDE = 3024;

/** Native live-detector still: iOS Photo preset / Android max-quality ImageCapture. */
export function liveDetectorPictureSize(platform: string): string {
  return platform === "ios" ? "Photo" : "max_quality";
}

function parseNumericPictureSize(size: string): { a: number; b: number; long: number; short: number } | null {
  const match = /^(\d+)\s*x\s*(\d+)$/i.exec(size.trim());
  if (!match) return null;
  const a = Number(match[1]);
  const b = Number(match[2]);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a < 1 || b < 1) return null;
  return { a, b, long: Math.max(a, b), short: Math.min(a, b) };
}

function namedPhotoPreset(sizes: readonly string[]): string | undefined {
  return sizes.find((size) => size.trim().toLowerCase() === "photo");
}

/**
 * Pick the largest WxH size whose aspect is 4:3 (or 3:4). Labels like "Photo" /
 * "High" are ignored. Numeric sizes below `minLongSide` are skipped so iOS VGA
 * (`640x480`) is never chosen.
 */
export function largestFourByThreePictureSize(
  sizes: readonly string[],
  minLongSide = MIN_NUMERIC_PICTURE_LONG_SIDE,
): string | undefined {
  let best: { size: string; pixels: number } | undefined;
  for (const size of sizes) {
    const parsed = parseNumericPictureSize(size);
    if (!parsed) continue;
    if (parsed.long < minLongSide) continue;
    if (Math.abs(parsed.long / parsed.short - 4 / 3) > 0.04) continue;
    const pixels = parsed.a * parsed.b;
    if (!best || pixels > best.pixels) best = { size, pixels };
  }
  return best?.size;
}

/**
 * iOS: never select a numeric preset unless its long side is >= 3024; otherwise
 * use the "Photo" preset (or omit so the default Photo preset is used).
 * Android: keep the largest 4:3 size, with the same 3024 floor, else default.
 */
export function choosePictureSize(
  sizes: readonly string[],
  platform: "ios" | "android" | string,
): string | undefined {
  const numeric = largestFourByThreePictureSize(sizes);
  if (numeric) return numeric;
  if (platform === "ios") return namedPhotoPreset(sizes);
  return undefined;
}

/** Device-console event that proves the real capture size. Grep this name. */
export const CAPTURE_PHOTO_SIZE_EVENT = "capture_photo_size";

export type CapturePhotoSizeLog = {
  /** `picture_size` = camera ready; `raw` = takePictureAsync; `upload` = after downscale. */
  stage?: "picture_size" | "raw" | "upload";
  face?: "front" | "back";
  pictureSize?: string;
  availablePictureSizes?: readonly string[];
  width?: number;
  height?: number;
  refused?: boolean;
};

/** Canonical JSON line for Metro / Xcode / Expo device logs. */
export function capturePhotoSizeLogLine(input: CapturePhotoSizeLog): string {
  return JSON.stringify({
    event: CAPTURE_PHOTO_SIZE_EVENT,
    stage: input.stage ?? "raw",
    face: input.face ?? null,
    picture_size: input.pictureSize ?? null,
    available_picture_sizes: [...(input.availablePictureSizes ?? [])],
    width: input.width ?? null,
    height: input.height ?? null,
    refused: input.refused === true,
  });
}

export function logCapturePhotoSize(input: CapturePhotoSizeLog): void {
  console.info(capturePhotoSizeLogLine(input));
}

/** Device-console event for finder zoom. Grep this name in Release Metro / Xcode logs. */
export const LIVE_CARD_DETECTOR_FOCUS_EVENT = "live_card_detector_focus";

export type LiveCardDetectorFocusLog = {
  lens?: string;
  model: string;
  minFocusDistanceMm: number;
  computedZoom: number;
  clampedZoom: number;
  videoZoomFactor?: number;
};

export function liveCardDetectorFocusLogLine(input: LiveCardDetectorFocusLog): string {
  return JSON.stringify({
    event: LIVE_CARD_DETECTOR_FOCUS_EVENT,
    lens: input.lens ?? "builtInWideAngleCamera",
    model: input.model,
    min_focus_distance_mm: input.minFocusDistanceMm,
    computed_zoom: input.computedZoom,
    clamped_zoom: input.clampedZoom,
    video_zoom_factor: input.videoZoomFactor ?? input.clampedZoom,
  });
}

/** Same console.info JSON path as {@link logCapturePhotoSize}; visible in Release. */
export function logLiveCardDetectorFocus(
  input: LiveCardDetectorFocusLog | {
    event?: string;
    lens?: string;
    model?: string;
    min_focus_distance_mm?: number;
    computed_zoom?: number;
    clamped_zoom?: number;
    video_zoom_factor?: number;
  },
): void {
  const rec = input as Record<string, unknown>;
  console.info(
    JSON.stringify({
      event: LIVE_CARD_DETECTOR_FOCUS_EVENT,
      lens: rec.lens ?? "builtInWideAngleCamera",
      model: rec.model ?? "",
      min_focus_distance_mm: rec.min_focus_distance_mm ?? rec.minFocusDistanceMm ?? null,
      computed_zoom: rec.computed_zoom ?? rec.computedZoom ?? null,
      clamped_zoom: rec.clamped_zoom ?? rec.clampedZoom ?? null,
      video_zoom_factor: rec.video_zoom_factor ?? rec.videoZoomFactor ?? rec.clamped_zoom ?? rec.clampedZoom ?? null,
    }),
  );
}

export function logPictureSizeChoice(input: {
  platform: string;
  available: readonly string[];
  chosen?: string;
}): void {
  logCapturePhotoSize({
    stage: "picture_size",
    pictureSize: input.chosen,
    availablePictureSizes: input.available,
  });
}
