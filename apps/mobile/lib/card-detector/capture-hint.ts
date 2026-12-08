import type { CaptureHint, CardDetection } from "./types";

/**
 * Pack a live detection as optional metadata. The JPEG is still the original
 * uncropped still; this JSON must never be used as the grade outline.
 *
 * Do not attach this to the scan upload. Corner-hint or crop use is a future,
 * gated change — today's server still finds edges itself.
 */
export function captureHintFromDetection(detection: CardDetection): CaptureHint {
  return {
    version: 1,
    corners: detection.corners,
    confidence: detection.confidence,
    holderSuspected: detection.holderSuspected,
    stable: detection.stable,
  };
}

export function serializeCaptureHint(hint: CaptureHint): string {
  return JSON.stringify(hint);
}
