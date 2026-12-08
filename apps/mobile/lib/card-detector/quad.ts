import type { CardQuad, NormalizedPoint, RawDetectorObservation } from "./types";

/** Standard trading-card millimetres (same 63.5×88.9 used in capture-frame tests). */
export const CARD_MM = { width: 63.5, height: 88.9 } as const;
export const CARD_ASPECT = CARD_MM.width / CARD_MM.height;

/**
 * Live preview / Photo-preset frame. Portrait 3:4 (e.g. 1440×1920, 1800×2400,
 * 3024×4032). Aspect of a card must be computed in this pixel space — normalized
 * x/y are fractions of width vs height, so a 3:4 frame makes a flat 0.714 card
 * look like 0.952 and fail {@link LIVE_ASPECT_ERROR_PCT_MAX}.
 */
export const PORTRAIT_FRAME = { width: 3024, height: 4032 } as const;
export const PORTRAIT_FRAME_ASPECT = PORTRAIT_FRAME.width / PORTRAIT_FRAME.height;

export type FrameSize = { width: number; height: number };

/** Normalized width/height of a millimetre-correct portrait card in `frame`. */
export function portraitCardNormalizedSize(
  heightFraction: number,
  frame: FrameSize = PORTRAIT_FRAME,
): { width: number; height: number } {
  if (frame.width <= 0) return { width: 0, height: heightFraction };
  return {
    width: (heightFraction * frame.height * CARD_ASPECT) / frame.width,
    height: heightFraction,
  };
}

/**
 * Typical PSA-style slab outer aspect (about 3.25×5.375 in). Capture guidance
 * only — not a grading threshold.
 */
export const SLAB_ASPECT = 3.25 / 5.375;

/**
 * Live-preview aspect window, as a percent of {@link CARD_ASPECT}. Wider than
 * a tight ID check so a slightly perspective-tilted card still outlines.
 * Not a server retake rule and not a grade.
 */
export const LIVE_ASPECT_ERROR_PCT_MAX = 22;

/** Minimum quad area (normalized image) to count as a card-shaped hit. */
export const LIVE_AREA_MIN = 0.02;
/** Maximum quad area. Almost filling the frame is still a hit; guidance asks for margin. */
export const LIVE_AREA_MAX = 0.96;

/** Outer/inner area ratio that looks like a holder around a card. Guidance only. */
export const HOLDER_AREA_RATIO_MIN = 1.15;

export type QuadRejectReason =
  | "points"
  | "convex"
  | "area"
  | "aspect"
  | "degenerate";

export type QuadValidation =
  | { ok: true; corners: CardQuad; area: number; aspect: number; aspectErrorPct: number }
  | { ok: false; reason: QuadRejectReason };

function finite01(n: number, pad = 0.03): boolean {
  return Number.isFinite(n) && n >= -pad && n <= 1 + pad;
}

export function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

export function point(x: number, y: number): NormalizedPoint {
  return { x, y };
}

export function orderedPoints(q: CardQuad): NormalizedPoint[] {
  return [q.topLeft, q.topRight, q.bottomRight, q.bottomLeft];
}

/** Canonical TL/TR/BR/BL from four unordered image points. */
export function orderCorners(points: readonly NormalizedPoint[]): CardQuad | null {
  if (points.length !== 4) return null;
  const sorted = [...points].sort((a, b) => a.y - b.y || a.x - b.x);
  const top = [sorted[0]!, sorted[1]!].sort((a, b) => a.x - b.x);
  const bottom = [sorted[2]!, sorted[3]!].sort((a, b) => a.x - b.x);
  return {
    topLeft: top[0]!,
    topRight: top[1]!,
    bottomLeft: bottom[0]!,
    bottomRight: bottom[1]!,
  };
}

export function dist(a: NormalizedPoint, b: NormalizedPoint): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

export function quadArea(q: CardQuad): number {
  const pts = orderedPoints(q);
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % 4]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

function cross(o: NormalizedPoint, a: NormalizedPoint, b: NormalizedPoint): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

export function isConvexQuad(q: CardQuad): boolean {
  const pts = orderedPoints(q);
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const z = cross(pts[i]!, pts[(i + 1) % 4]!, pts[(i + 2) % 4]!);
    if (Math.abs(z) < 1e-12) return false;
    const s = z > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

function pixelPoint(p: NormalizedPoint, frame: FrameSize): { x: number; y: number } {
  return { x: p.x * frame.width, y: p.y * frame.height };
}

function pixelDist(a: NormalizedPoint, b: NormalizedPoint, frame: FrameSize): number {
  const pa = pixelPoint(a, frame);
  const pb = pixelPoint(b, frame);
  return Math.hypot(pa.x - pb.x, pa.y - pb.y);
}

/**
 * Mean opposite-side lengths → short/long aspect of the quad itself
 * (portrait and landscape both compare to {@link CARD_ASPECT}).
 *
 * Distances are in pixel space of `frame` (default {@link PORTRAIT_FRAME}).
 * Do not use normalized 0–1 distances: a 3:4 frame stretches x vs y.
 */
export function quadAspect(q: CardQuad, frame: FrameSize = PORTRAIT_FRAME): number {
  const top = pixelDist(q.topLeft, q.topRight, frame);
  const bottom = pixelDist(q.bottomLeft, q.bottomRight, frame);
  const left = pixelDist(q.topLeft, q.bottomLeft, frame);
  const right = pixelDist(q.topRight, q.bottomRight, frame);
  const width = (top + bottom) / 2;
  const height = (left + right) / 2;
  const short = Math.min(width, height);
  const long = Math.max(width, height);
  if (long <= 0) return 0;
  return short / long;
}

export function aspectErrorPct(aspect: number, target = CARD_ASPECT): number {
  if (target <= 0) return 999;
  return (Math.abs(aspect - target) / target) * 100;
}

export function minFrameMargin(q: CardQuad): number {
  const pts = orderedPoints(q);
  let m = 1;
  for (const p of pts) {
    m = Math.min(m, p.x, p.y, 1 - p.x, 1 - p.y);
  }
  return m;
}

/**
 * Mean of the left/right sides in full-image 0–1 space — card height as a
 * fraction of frame height. Capture policy (CAPTURE_HEIGHT_MIN / MAX) reads this.
 */
export function quadHeightFraction(q: CardQuad): number {
  return (dist(q.topLeft, q.bottomLeft) + dist(q.topRight, q.bottomRight)) / 2;
}

export function maxCornerDelta(a: CardQuad, b: CardQuad): number {
  const pa = orderedPoints(a);
  const pb = orderedPoints(b);
  let max = 0;
  for (let i = 0; i < 4; i++) max = Math.max(max, dist(pa[i]!, pb[i]!));
  return max;
}

export function clampQuad(q: CardQuad): CardQuad {
  return {
    topLeft: { x: clamp01(q.topLeft.x), y: clamp01(q.topLeft.y) },
    topRight: { x: clamp01(q.topRight.x), y: clamp01(q.topRight.y) },
    bottomRight: { x: clamp01(q.bottomRight.x), y: clamp01(q.bottomRight.y) },
    bottomLeft: { x: clamp01(q.bottomLeft.x), y: clamp01(q.bottomLeft.y) },
  };
}

export function validateQuad(
  q: CardQuad,
  opts?: { aspectErrorPctMax?: number; areaMin?: number; areaMax?: number },
): QuadValidation {
  const pts = orderedPoints(q);
  if (pts.some((p) => !finite01(p.x) || !finite01(p.y))) {
    return { ok: false, reason: "points" };
  }
  const corners = clampQuad(q);
  if (!isConvexQuad(corners)) return { ok: false, reason: "convex" };
  const area = quadArea(corners);
  const areaMin = opts?.areaMin ?? LIVE_AREA_MIN;
  const areaMax = opts?.areaMax ?? LIVE_AREA_MAX;
  if (area < areaMin || area > areaMax) return { ok: false, reason: "area" };
  const aspect = quadAspect(corners);
  if (aspect <= 0) return { ok: false, reason: "degenerate" };
  const err = aspectErrorPct(aspect);
  const maxErr = opts?.aspectErrorPctMax ?? LIVE_ASPECT_ERROR_PCT_MAX;
  if (err > maxErr) return { ok: false, reason: "aspect" };
  return { ok: true, corners, area, aspect, aspectErrorPct: err };
}

function pointInConvexQuad(p: NormalizedPoint, q: CardQuad): boolean {
  const pts = orderedPoints(q);
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const z = cross(pts[i]!, pts[(i + 1) % 4]!, p);
    if (Math.abs(z) < 1e-12) continue;
    const s = z > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

export function quadContains(outer: CardQuad, inner: CardQuad): boolean {
  return orderedPoints(inner).every((p) => pointInConvexQuad(p, outer));
}

/**
 * Holder / slab / framed-card heuristic for on-camera copy only.
 * Nested rectangles or a slab-like aspect — not a grade, not a server precheck.
 */
export function holderSuspected(card: CardQuad, others: readonly CardQuad[]): boolean {
  const cardArea = quadArea(card);
  if (cardArea <= 0) return false;
  for (const outer of others) {
    if (outer === card) continue;
    const outerArea = quadArea(outer);
    if (outerArea < cardArea * HOLDER_AREA_RATIO_MIN) continue;
    if (quadContains(outer, card)) return true;
  }
  const cardErr = aspectErrorPct(quadAspect(card), CARD_ASPECT);
  const slabErr = aspectErrorPct(quadAspect(card), SLAB_ASPECT);
  return cardErr > 8 && slabErr + 1 < cardErr;
}

export function bestCardObservation(
  observations: readonly RawDetectorObservation[],
): { observation: RawDetectorObservation; validation: Extract<QuadValidation, { ok: true }> } | null {
  let best: { observation: RawDetectorObservation; validation: Extract<QuadValidation, { ok: true }> } | null =
    null;
  for (const observation of observations) {
    const ordered = orderCorners(orderedPoints(observation.corners)) ?? observation.corners;
    const validation = validateQuad(ordered);
    if (!validation.ok) continue;
    if (
      !best ||
      observation.confidence > best.observation.confidence ||
      (observation.confidence === best.observation.confidence && validation.area > best.validation.area)
    ) {
      best = { observation: { ...observation, corners: validation.corners }, validation };
    }
  }
  return best;
}

export function allQuads(observations: readonly RawDetectorObservation[]): CardQuad[] {
  const out: CardQuad[] = [];
  for (const observation of observations) {
    const ordered = orderCorners(orderedPoints(observation.corners)) ?? observation.corners;
    const pts = orderedPoints(ordered);
    if (pts.some((p) => !finite01(p.x) || !finite01(p.y))) continue;
    if (!isConvexQuad(ordered)) continue;
    out.push(clampQuad(ordered));
  }
  return out;
}

/** True when a still is at least iPhone-Photo class for this pipeline (1800×2400). */
export function meetsMinPhotoSize(width: number, height: number): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height)) return false;
  return Math.max(width, height) >= 2400 && Math.min(width, height) >= 1800;
}
