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
 * Pick the largest WxH size whose aspect is 4:3 (or 3:4). Labels like "Photo" /
 * "High" are ignored — pictureSize is optional and the 3:4 preview is the real fix.
 */
export function largestFourByThreePictureSize(sizes: readonly string[]): string | undefined {
  let best: { size: string; pixels: number } | undefined;
  for (const size of sizes) {
    const match = /^(\d+)\s*x\s*(\d+)$/i.exec(size.trim());
    if (!match) continue;
    const a = Number(match[1]);
    const b = Number(match[2]);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < 1 || b < 1) continue;
    const short = Math.min(a, b);
    const long = Math.max(a, b);
    if (Math.abs(long / short - 4 / 3) > 0.04) continue;
    const pixels = a * b;
    if (!best || pixels > best.pixels) best = { size, pixels };
  }
  return best?.size;
}
