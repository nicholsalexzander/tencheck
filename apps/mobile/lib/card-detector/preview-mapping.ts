import type { NormalizedPoint } from "./types";

/**
 * Native portrait contract in LiveCardDetectorView.swift:
 * - video / photo / preview connections: `.portrait` when supported, so the
 *   sample buffer is already upright against the 3:4 preview.
 * - VNImageRequestHandler orientation: `.up` in that case. Passing `.right`
 *   on an already-portrait buffer double-rotates the outline vs the preview.
 * - Vision origin is lower-left; JS overlay is top-left: `y' = 1 - y`.
 */
export const PORTRAIT_VIDEO_CONNECTION_ORIENTATION = "portrait" as const;
export const PORTRAIT_VISION_IMAGE_ORIENTATION = "up" as const;

/** Vision observation point (lower-left, oriented image) → preview (top-left). */
export function visionPointToPreview(p: NormalizedPoint): NormalizedPoint {
  return { x: p.x, y: 1 - p.y };
}

/** 90° clockwise in top-left normalized space — the build-20 double-rotation. */
export function rotateNormalized90Cw(p: NormalizedPoint): NormalizedPoint {
  return { x: 1 - p.y, y: p.x };
}
