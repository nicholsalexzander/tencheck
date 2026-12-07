import type { CaptureHint, CardDetection } from "./types";

/**
 * Pack a live detection as optional metadata. The JPEG is still the original
 * uncropped still; this JSON must never be used as the grade outline.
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
