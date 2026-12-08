import { minFrameMargin, quadHeightFraction } from "./quad";
import type { CardDetection, CardQuad } from "./types";

/**
 * In-camera capture geometry. Guidance, shutter enable, and auto-capture
 * all read these values — do not fork a second band in the UI or native code.
 *
 * Prod evidence: failing scans had the card outline on the photo edge (0%
 * margin). Capture therefore requires about 8–12% margin on every frame
 * edge, and a card that is at least ~60% of frame height.
 *
 * Corner-hint / crop of the uploaded JPEG is a future, gated change. Today's
 * still is the full uncropped photo; these numbers only gate the shutter.
 */
export const CAPTURE_MARGIN_MIN = 0.08;
export const CAPTURE_MARGIN_MAX = 0.12;
export const CAPTURE_HEIGHT_MIN = 0.6;
/** Max height that still leaves {@link CAPTURE_MARGIN_MIN} on top and bottom. */
export const CAPTURE_HEIGHT_MAX = 1 - 2 * CAPTURE_MARGIN_MIN;

/** Native confidence floor for a "confident" quad (Vision/Canny both use 0–1). */
export const CAPTURE_CONFIDENCE_MIN = 0.5;

/** Four corners must stay put this long before the outline is "stable". */
export const CAPTURE_STABLE_MS = 500;
/** Extra dwell after stable before auto-capture. 0 = fire as soon as stable. */
export const CAPTURE_AUTO_EXTRA_MS = 0;
/** Manual shutter unlock if the finder never becomes eligible. */
export const MANUAL_FALLBACK_MS = 5000;
/** Empty-finder copy swaps to the "can't see edges" line after this. */
export const GUIDANCE_SEARCH_MS = 1000;

export function isMarginInCaptureBand(quad: CardQuad): boolean {
  const margin = minFrameMargin(quad);
  return margin >= CAPTURE_MARGIN_MIN && margin <= CAPTURE_MARGIN_MAX;
}

export function isHeightInCaptureBand(quad: CardQuad): boolean {
  const height = quadHeightFraction(quad);
  return height >= CAPTURE_HEIGHT_MIN && height <= CAPTURE_HEIGHT_MAX;
}

export function isCaptureGeometryReady(quad: CardQuad): boolean {
  return isMarginInCaptureBand(quad) && isHeightInCaptureBand(quad);
}

/**
 * Auto-capture and (before the 5s fallback) the shutter require a confident,
 * stable, loose-card quad in the margin/size band.
 */
export function isCaptureEligible(detection: CardDetection | null): boolean {
  if (!detection) return false;
  if (!detection.stable) return false;
  if (detection.holderSuspected) return false;
  if (detection.confidence < CAPTURE_CONFIDENCE_MIN) return false;
  return isCaptureGeometryReady(detection.corners);
}

export function isShutterEnabled(input: {
  finderLive: boolean;
  eligible: boolean;
  elapsedMs: number;
}): boolean {
  if (!input.finderLive) return true;
  if (input.eligible) return true;
  return input.elapsedMs >= MANUAL_FALLBACK_MS;
}
