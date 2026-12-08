/**
 * Card vision using OpenCV algorithms (Canny/contour quad, perspective warp,
 * variance of Laplacian, saturated-blob glare) implemented in TypeScript.
 *
 * Why not @techstark/opencv-js / opencv-wasm: both ship ~8MB Emscripten builds
 * that need a DOM/canvas shim in Node and fight the Next.js bundler. The
 * operations we need are a small, testable subset. They run in the Next.js
 * Node runtime and in GitHub Actions with no native GPU deps. Function names
 * and the pipeline match OpenCV so a later swap onto opencv-wasm is localized
 * to this folder.
 */
import { createHash } from "node:crypto";
import {
  GRADE_RULES,
  axisFromBorders,
  combinePrechecks,
  cvPrechecks,
  CARD_LIKE_FRAME_TOUCH_PCT,
  firstFailingReason,
  holderPlasticFails,
  screenMoireFails,
  frameMarginPctFromQuad,
  glareOpeningRuleMm,
  ratioFromLargerPercent,
  retakeRule,
  sleeveBandThreshold,
  type AxisMeasurement,
  type FindingsPrecheck,
  type GradeRulesFile,
  type PhotoQualityImage,
  type QuadSource,
} from "@tencheck/shared";
import { decodeImage, encodePng, lumaAt, toGray, type Raster } from "./image";
import { failClosedPrecheck, measureFindingsPrecheck } from "./prechecks";
import { measureHolderPlastic, measureScreenMoire, rgbFromRaster } from "./precheck-reference";
import {
  recordFaceCvTimings,
  type FaceCvTimingsMs,
  type OutlineFitResidualSides,
  type PrecheckFaceLog,
} from "../../scan-request-log";
import type { Quad } from "./card-locator";
import {
  detectionEdges,
  enclosedVetoFloorActive,
  faintFallbackActive,
  fallbackTableShare,
  FALLBACK_BUDGET_MS,
  FALLBACK_TABLE_MAX_PCT,
  fastCandidatesActive,
  locateCard,
  quadArea,
  quadIoU,
  SAME_OBJECT_IOU,
  sleeveBandHit,
  validateOutline,
} from "./card-locator";

export type { QuadSource };

export type Point = { x: number; y: number };

export type CardQuad = {
  points: [Point, Point, Point, Point];
  coverage: number;
  skewDegrees: number;
  source: QuadSource;
};

export type RegionCrop = {
  id: string;
  png: Buffer;
  width: number;
  height: number;
};

export type CardVisionOk = {
  ok: true;
  warped: Raster;
  warpedPng: Buffer;
  quad: CardQuad;
  photo: PhotoQualityImage;
  centering: { lr: AxisMeasurement; tb: AxisMeasurement };
  crops: RegionCrop[];
  precheck: FindingsPrecheck;
  diagnostics?: VisionDiagnostics;
};

/** Log-only numbers about how the outline was found. No pixels, no personal data. */
export type VisionDiagnostics = {
  image_w: number;
  image_h: number;
  outline_confident: boolean;
  edge_support_min: number | null;
  quad_fit_residual_px?: number | null;
  outline_fit_residual_px?: OutlineFitResidualSides | null;
  /** True when the low-contrast path produced this outline (even if a veto later un-confidenced it). */
  used_fallback?: boolean;
};

export type CardVisionRetake = {
  ok: false;
  reason: string;
  photo: PhotoQualityImage;
  /** Decode/inspect threw — omit findings.precheck (fail closed as precheck_missing). */
  uncomputable?: boolean;
  /** No outline: measurements are fail-closed (quad_detected false). */
  precheck?: FindingsPrecheck;
  diagnostics?: VisionDiagnostics;
};

export type CardVisionResult = CardVisionOk | CardVisionRetake;

/** Standard trading-card millimetres, cited in retake rule `aspect`. */
const CARD_MM = { w: 63.5, h: 88.9 };
/** Standard 1/8" trading-card corner radius. Residual sampling skips these arcs. */
export const STANDARD_CORNER_RADIUS_MM = 3.175;

export function cornerRadiusPx(longSidePx: number): number {
  return (STANDARD_CORNER_RADIUS_MM / CARD_MM.h) * Math.max(longSidePx, 1);
}
/** Foreground/background luma split — image processing, not a grade threshold. */
const SEGMENT_LUMA_DELTA = 22;
/**
 * Heuristics for "the flood-fill background is cream card stock", not grade-rules
 * thresholds. Uncalibrated TenCheck assumptions pending Grading Lead calibration:
 *   luma 160, texture stdev 15, match delta 22 (SEGMENT_LUMA_DELTA), 3 of 4
 *   corners, 4×4 patches (same geometry as backgroundLuma), 3 px outer band,
 *   fills-frame coverage 0.85 / largest-side margin 8%, rescue slack 2 pp.
 * Light + low-texture corners that match a thin outer band are
 * indistinguishable from a T206-style border (or a cream desk of the same luma),
 * so a flood from the frame would eat the card edge. 16:9 screens stay blocked
 * by the unchanged 20% aspect cap (~21.3%). Busy/high-residual surrounds fail
 * the texture or luma checks and keep the existing outline fit.
 */
const CARD_STOCK_LUMA_MIN = 160; // uncalibrated; pending Grading Lead calibration
const CARD_STOCK_TEXTURE_MAX = 15; // uncalibrated; pending Grading Lead calibration
const CARD_STOCK_MATCH_DELTA = SEGMENT_LUMA_DELTA; // uncalibrated; pending Grading Lead calibration
const CARD_STOCK_MIN_CORNERS = 3; // uncalibrated; pending Grading Lead calibration
/** Outer-band thickness in px. Uncalibrated; pending Grading Lead calibration. */
const CARD_STOCK_BAND = 3;
/**
 * Same 4×4 / inset-2 geometry as backgroundLuma. Uncalibrated as a stock-detection
 * patch size; pending Grading Lead calibration. (Previously an 8×8 clamped patch
 * at (0,0); aligned so detection and flood-fill bg look at the same corners.)
 */
const BG_CORNER_INSET = 2;
const BG_CORNER_PATCH = 4;
/**
 * Uncalibrated fills-frame gate; pending Grading Lead calibration. A card that
 * occupies the photo may use the image rectangle. Margin is the *largest*
 * unused side (a tall 2.5×3.5 card in a 16:9 photo is not filling the frame
 * just because it nearly touches the short sides).
 */
const FRAME_FILL_COVERAGE_MIN = 0.85;
const FRAME_FILL_MARGIN_PCT_MAX = 8;
/**
 * Uncalibrated rescue band; pending Grading Lead calibration. Rescue the frame
 * path only when flood-fill ate cream stock and the fitted aspect is just over
 * the cap (T206 on a cream desk is ~20.73). A 53% off-center print or a 27%
 * screenshot crop must not be rescued.
 */
const FRAME_RESCUE_ASPECT_SLACK_PCT = 2;

function retakeNum(id: string): number {
  const t = retakeRule(GRADE_RULES, id)?.threshold;
  if (typeof t !== "number" || !Number.isFinite(t)) {
    throw new Error(`grade-rules.json retake_rules.${id}.threshold is required`);
  }
  return t;
}

/**
 * Rectified card long side. Fixed (not the `resolution` retake threshold) so
 * blur/centering measurements do not move when that threshold is tuned.
 */
export const CANONICAL_LONG_PX = 1600;
const OCCLUSION_RESIDUAL_PX = 3;

/**
 * A located outline that no card-shaped blob agrees with must be this close to 63.5x88.9 mm.
 * Engineer constant, pending Grading Lead calibration. Derivation: the grading aspect retake is
 * 1.5% (retake_rules.aspect), so anything over that never grades anyway; 4% leaves room for mild
 * perspective so such a card gets a specific retake, and stays below 4x6 photos (6.7%), 6x9 books
 * (6.7%) and US letter (8.2%). The 20% card_like cap was far too loose here: an insert printout
 * at 12.2% and a fitted-over-slack page at 17.6% were located as cards.
 */
const LOCATED_ASPECT_MAX_PCT = 4;
/**
 * A legacy fitted outline is trusted directly only if it is this close to 63.5x88.9 mm (the
 * retake_rules.aspect limit). A fitted blob further off (a print window inside a dark border, a
 * T206) is trusted only if the locator finds the same object (IoU >= LOCATED_AGREE_IOU). Round 4.
 */
const FITTED_DIRECT_ASPECT_MAX_PCT = 1.5;
/** A located quad agreeing with a card-shaped (<= card_like cap) blob may use the card_like cap (T206 is ~20%). */
const LOCATED_AGREE_IOU = 0.9;
/** A located quad replaces a whole-photo outline only when it is clearly smaller than the photo. */
const FRAME_LOCATED_AREA_MAX = 0.8;
/** A fitted outline this close to a photo edge is the photo edge, not a verified card edge. */
const FRAME_TOUCH_MARGIN_PCT = CARD_LIKE_FRAME_TOUCH_PCT;
/** CV runs on at most this long edge; the warp samples the full-size upload. */
export const WORK_LONG_PX = 1600;

function canonicalSize(): { width: number; height: number } {
  const long = CANONICAL_LONG_PX;
  return { width: Math.round((long * CARD_MM.w) / CARD_MM.h), height: long };
}

function downscaleRaster(src: Raster, long: number): Raster {
  const s = long / Math.max(src.width, src.height);
  if (s >= 1) return src;
  const w = Math.max(1, Math.round(src.width * s));
  const h = Math.max(1, Math.round(src.height * s));
  const out = new Uint8ClampedArray(w * h * 4);
  const fx = src.width / w;
  const fy = src.height / h;
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * fy);
    const y1 = Math.max(y0 + 1, Math.floor((y + 1) * fy));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * fx);
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * fx));
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const o = (yy * src.width + xx) * 4;
          r += src.data[o]!;
          g += src.data[o + 1]!;
          b += src.data[o + 2]!;
          n++;
        }
      }
      const o = (y * w + x) * 4;
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
      out[o + 3] = 255;
    }
  }
  return { width: w, height: h, data: out };
}

function emptyPhoto(face: "front" | "back", extra: Partial<PhotoQualityImage> = {}): PhotoQualityImage {
  return {
    face,
    card_long_side_px: 0,
    native_px_per_mm: 0,
    blur_laplacian_var: 0,
    corner_blur_laplacian_var_min: 0,
    glare_fraction: 0,
    glare_in_corner_or_border: false,
    quad_detected: false,
    quad_fit_residual_px: 99,
    max_corner_angle_dev_deg: 0,
    rectified_aspect_error_pct: 99,
    frame_margin_pct: 0,
    occlusion: false,
    ...extra,
  };
}

function reasonOf(id: string, fallback: string): string {
  return retakeRule(GRADE_RULES, id)?.reason ?? fallback;
}

const SHAPE_RETAKE_IDS = ["quad", "aspect", "framing", "occlusion"] as const;

/** Tight photo-quality shape gates. Used later in the engine, not as card_like. */
export function photoShapeRetakeReasons(photo: PhotoQualityImage): string[] {
  const out: string[] = [];
  if (!photo.quad_detected || photo.quad_fit_residual_px > retakeNum("quad")) out.push("quad");
  if (photo.rectified_aspect_error_pct > retakeNum("aspect")) out.push("aspect");
  if (photo.frame_margin_pct < retakeNum("framing")) out.push("framing");
  if (photo.occlusion) out.push("occlusion");
  return [...new Set(out)];
}

export function visionShapeFailed(result: CardVisionResult): boolean {
  return !result.ok || photoShapeRetakeReasons(result.photo).length > 0;
}

/** Combined findings.precheck from faces. Undefined only when every inspect is uncomputable. */
export function visionPrecheckBlock(
  front: CardVisionResult,
  back: CardVisionResult | null,
): FindingsPrecheck | undefined {
  const faces = back ? [front, back] : [front];
  if (faces.every((f) => !f.ok && f.uncomputable)) return undefined;
  const blocks: FindingsPrecheck[] = [];
  for (const f of faces) {
    if (f.ok) blocks.push(f.precheck);
    else if (f.precheck) blocks.push(f.precheck);
  }
  if (!blocks.length) return failClosedPrecheck();
  return combinePrechecks(blocks);
}

const round2 = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) / 100 : null;

function roundSideResidual(v: OutlineFitResidualSides | null | undefined): OutlineFitResidualSides | null {
  if (!v) return null;
  const top = round2(v.top);
  const right = round2(v.right);
  const bottom = round2(v.bottom);
  const left = round2(v.left);
  if (top == null || right == null || bottom == null || left == null) return null;
  return { top, right, bottom, left };
}

/** Per-face numbers for the scans log line (why a photo passed or failed the CV pre-checks). */
export function precheckFaceLog(result: CardVisionResult): PrecheckFaceLog {
  const pre = result.precheck;
  const card = pre?.card_like;
  const holder: Record<string, number | boolean> = {};
  for (const [k, v] of Object.entries(pre?.holder_plastic ?? {})) {
    if (typeof v === "boolean") holder[k] = v;
    else if (typeof v === "number" && Number.isFinite(v)) holder[k] = Math.round(v * 1000) / 1000;
  }
  return {
    face: result.photo.face,
    ok: result.ok,
    quad_source: card?.quad_source ?? result.photo.quad_source ?? null,
    outline_confident: card?.outline_confident ?? result.diagnostics?.outline_confident ?? null,
    edge_support_min: result.diagnostics?.edge_support_min ?? null,
    aspect_error_pct: round2(card?.aspect_error_pct),
    print_energy: round2(card?.print_energy),
    colorfulness: round2(card?.colorfulness),
    grid_score: round2(pre?.screen_moire?.grid_score),
    holder_plastic: pre ? holder : null,
    image_w: result.diagnostics?.image_w ?? null,
    image_h: result.diagnostics?.image_h ?? null,
    card_long_side_px: round2(result.photo.card_long_side_px),
    frame_margin_pct: round2(result.photo.frame_margin_pct),
    quad_fit_residual_px: round2(result.photo.quad_fit_residual_px),
    outline_fit_residual_px: roundSideResidual(result.diagnostics?.outline_fit_residual_px),
  };
}

export function visionPrecheckReason(
  front: CardVisionResult,
  back: CardVisionResult | null,
): string | null {
  return firstFailingReason(visionPrecheckBlock(front, back), { cv_prechecks: cvPrechecks() });
}

export { SHAPE_RETAKE_IDS };

/** OpenCV-style variance of Laplacian (3×3 kernel [0 1 0; 1 -4 1; 0 1 0]). */
export function laplacianVariance(gray: Float64Array, width: number, height: number): number {
  let sum = 0;
  let sum2 = 0;
  let n = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const v =
        (gray[i - 1] ?? 0) +
        (gray[i + 1] ?? 0) +
        (gray[i - width] ?? 0) +
        (gray[i + width] ?? 0) -
        4 * (gray[i] ?? 0);
      sum += v;
      sum2 += v * v;
      n += 1;
    }
  }
  if (!n) return 0;
  const mean = sum / n;
  return sum2 / n - mean * mean;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

function backgroundCornerOrigins(w: number, h: number): Array<[number, number]> {
  const i = BG_CORNER_INSET;
  return [
    [i, i],
    [w - 1 - i, i],
    [i, h - 1 - i],
    [w - 1 - i, h - 1 - i],
  ];
}

function backgroundLuma(raster: Raster): number {
  const samples: number[] = [];
  // Same origins as stock detection; this walk is unclamped (OOB→0), detection clamps — harmless.
  for (const [x, y] of backgroundCornerOrigins(raster.width, raster.height)) {
    for (let dy = 0; dy < BG_CORNER_PATCH; dy++) {
      for (let dx = 0; dx < BG_CORNER_PATCH; dx++) {
        samples.push(lumaAt(raster, x + dx, y + dy));
      }
    }
  }
  return median(samples);
}

function lumaAtClamped(raster: Raster, x: number, y: number): number {
  return lumaAt(raster, Math.max(0, Math.min(raster.width - 1, x)), Math.max(0, Math.min(raster.height - 1, y)));
}

function lumaStdev(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  let sum2 = 0;
  for (const v of values) sum2 += (v - mean) * (v - mean);
  return Math.sqrt(sum2 / values.length);
}

function samplePatchLuma(raster: Raster, x0: number, y0: number, size: number): number[] {
  const samples: number[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) samples.push(lumaAtClamped(raster, x0 + x, y0 + y));
  }
  return samples;
}

function sampleOuterBorderBand(raster: Raster): number[] {
  const w = raster.width;
  const h = raster.height;
  const band = CARD_STOCK_BAND;
  const stride = 2;
  const samples: number[] = [];
  for (let x = 0; x < w; x += stride) {
    for (let t = 0; t < band; t++) {
      samples.push(lumaAtClamped(raster, x, t));
      samples.push(lumaAtClamped(raster, x, h - 1 - t));
    }
  }
  for (let y = band; y < h - band; y += stride) {
    for (let t = 0; t < band; t++) {
      samples.push(lumaAtClamped(raster, t, y));
      samples.push(lumaAtClamped(raster, w - 1 - t, y));
    }
  }
  return samples;
}

/**
 * True when corner samples look like cream card stock: light, low-texture, and
 * matching the outer border band, so they are indistinguishable from the card
 * edge the flood-fill would otherwise mark as exterior.
 *
 * Patches use the same 4×4 inset-2 origins as backgroundLuma so both look at
 * the same corners. Samples are clamped: the unclamped 4×4 walk from (w-3, 2)
 * reads one column/row of OOB zeros, which inflates texture stdev and would
 * miss cream stock on the right/bottom edges. backgroundLuma stays unclamped
 * so the flood-fill bg median is unchanged.
 */
export function looksLikeCardStockBackground(raster: Raster): boolean {
  const patches = backgroundCornerOrigins(raster.width, raster.height).map(([x, y]) =>
    samplePatchLuma(raster, x, y, BG_CORNER_PATCH),
  );
  const stockCorners = patches.filter(
    (p) => median(p) >= CARD_STOCK_LUMA_MIN && lumaStdev(p) <= CARD_STOCK_TEXTURE_MAX,
  );
  if (stockCorners.length < CARD_STOCK_MIN_CORNERS) return false;
  const cornerLuma = median(patches.flat());
  if (cornerLuma < CARD_STOCK_LUMA_MIN) return false;
  const bandLuma = median(sampleOuterBorderBand(raster));
  return Math.abs(cornerLuma - bandLuma) <= CARD_STOCK_MATCH_DELTA;
}

function foregroundBBox(
  raster: Raster,
  bg: number,
  delta: number,
): { minX: number; minY: number; maxX: number; maxY: number; count: number } | null {
  const w = raster.width;
  const h = raster.height;
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  let count = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (Math.abs(lumaAt(raster, x, y) - bg) > delta) {
        count += 1;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (count < w * h * 0.02) return null;
  return { minX, minY, maxX, maxY, count };
}

function blobSkewDegrees(raster: Raster, bg: number, delta: number): number {
  const w = raster.width;
  const h = raster.height;
  let n = 0;
  let sx = 0;
  let sy = 0;
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      if (Math.abs(lumaAt(raster, x, y) - bg) > delta) {
        sx += x;
        sy += y;
        n += 1;
      }
    }
  }
  if (n < 20) return 0;
  const mx = sx / n;
  const my = sy / n;
  let cxx = 0;
  let cyy = 0;
  let cxy = 0;
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      if (Math.abs(lumaAt(raster, x, y) - bg) > delta) {
        const dx = x - mx;
        const dy = y - my;
        cxx += dx * dx;
        cyy += dy * dy;
        cxy += dx * dy;
      }
    }
  }
  const theta = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  const deg = (theta * 180) / Math.PI;
  const folded = Math.abs(deg) % 90;
  return Math.min(folded, 90 - folded);
}

function angleOf(a: Point, b: Point): number {
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
}

function skewFromQuad(points: [Point, Point, Point, Point]): number {
  const edges = [
    [points[0], points[1]],
    [points[1], points[2]],
    [points[2], points[3]],
    [points[3], points[0]],
  ] as const;
  let maxDev = 0;
  for (const [a, b] of edges) {
    const deg = angleOf(a, b);
    const snapped = Math.round(deg / 90) * 90;
    maxDev = Math.max(maxDev, Math.abs(deg - snapped));
  }
  return maxDev;
}

/**
 * Inverse bilinear sampling through a homography estimated from 4 point pairs
 * (OpenCV getPerspectiveTransform + warpPerspective).
 */
export function warpPerspective(src: Raster, quad: [Point, Point, Point, Point], dw: number, dh: number): Raster {
  const dst: Point[] = [
    { x: 0, y: 0 },
    { x: dw - 1, y: 0 },
    { x: dw - 1, y: dh - 1 },
    { x: 0, y: dh - 1 },
  ];
  const H = homography(dst, quad);
  const out = new Uint8ClampedArray(dw * dh * 4);
  for (let y = 0; y < dh; y++) {
    for (let x = 0; x < dw; x++) {
      const p = applyH(H, x, y);
      sampleBilinear(src, p.x, p.y, out, (y * dw + x) * 4);
    }
  }
  return { width: dw, height: dh, data: out };
}

function homography(src: Point[], dst: Point[]): Float64Array {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i]!;
    const u = dst[i]!.x;
    const v = dst[i]!.y;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solve8(A, b);
  return new Float64Array([...h, 1]);
}

function applyH(H: Float64Array, x: number, y: number): Point {
  const w = H[6]! * x + H[7]! * y + H[8]!;
  return {
    x: (H[0]! * x + H[1]! * y + H[2]!) / w,
    y: (H[3]! * x + H[4]! * y + H[5]!) / w,
  };
}

function solve8(A: number[][], b: number[]): number[] {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r]![col]!) > Math.abs(M[pivot]![col]!)) pivot = r;
    }
    const tmp = M[col]!;
    M[col] = M[pivot]!;
    M[pivot] = tmp;
    const div = M[col]![col]!;
    if (Math.abs(div) < 1e-12) continue;
    for (let c = col; c <= n; c++) M[col]![c]! /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r]![col]!;
      for (let c = col; c <= n; c++) M[r]![c]! -= f * M[col]![c]!;
    }
  }
  return M.map((row) => row[n]!);
}

function sampleBilinear(src: Raster, x: number, y: number, out: Uint8ClampedArray, o: number): void {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  if (x0 < 0 || y0 < 0 || x0 >= src.width - 1 || y0 >= src.height - 1) {
    out[o] = 0;
    out[o + 1] = 0;
    out[o + 2] = 0;
    out[o + 3] = 255;
    return;
  }
  const dx = x - x0;
  const dy = y - y0;
  const w = src.width;
  const d = src.data;
  for (let c = 0; c < 3; c++) {
    const i00 = (y0 * w + x0) * 4 + c;
    const i10 = (y0 * w + x0 + 1) * 4 + c;
    const i01 = ((y0 + 1) * w + x0) * 4 + c;
    const i11 = ((y0 + 1) * w + x0 + 1) * 4 + c;
    const v =
      (d[i00] ?? 0) * (1 - dx) * (1 - dy) +
      (d[i10] ?? 0) * dx * (1 - dy) +
      (d[i01] ?? 0) * (1 - dx) * dy +
      (d[i11] ?? 0) * dx * dy;
    out[o + c] = v;
  }
  out[o + 3] = 255;
}

function stripJump(
  gray: Float64Array,
  width: number,
  axis: "x" | "y",
  pos: number,
  inner: number,
  outer: number,
  edgeLuma: number,
): number {
  const diffs: number[] = [];
  for (let c = inner; c < outer; c++) {
    const idx = axis === "x" ? c * width + pos : pos * width + c;
    diffs.push(Math.abs((gray[idx] ?? 0) - edgeLuma));
  }
  diffs.sort((a, b) => a - b);
  return diffs.length ? diffs[Math.floor(diffs.length * 0.75)]! : 0;
}

function walkBorder(
  gray: Float64Array,
  width: number,
  height: number,
  axis: "x" | "y",
  fromStart: boolean,
  edgeLuma: number,
  delta: number,
): { width: number; jump: number } | null {
  const long = axis === "x" ? width : height;
  const cross = axis === "x" ? height : width;
  const maxWalk = Math.floor(long * 0.4);
  const step = fromStart ? 1 : -1;
  let pos = fromStart ? 0 : long - 1;
  const inner = Math.floor(cross * 0.2);
  const outer = cross - inner;
  for (let i = 0; i < maxWalk; i++) {
    const jump = stripJump(gray, width, axis, pos, inner, outer, edgeLuma);
    if (jump > delta) {
      const inward = fromStart ? Math.min(long - 1, pos + 6) : Math.max(0, pos - 6);
      return {
        width: fromStart ? pos : long - 1 - pos,
        jump: stripJump(gray, width, axis, inward, inner, outer, edgeLuma),
      };
    }
    pos += step;
  }
  return null;
}

function axisConfidence(jumps: number[]): number {
  if (!jumps.length) return 0;
  const minJump = Math.min(...jumps);
  return Math.max(0, Math.min(1, Math.round((minJump / 80) * 100) / 100));
}

export function measureCentering(warped: Raster): { lr: AxisMeasurement; tb: AxisMeasurement } {
  const gray = toGray(warped);
  const w = warped.width;
  const h = warped.height;
  const edgeLuma = median([
    gray[0] ?? 0,
    gray[w - 1] ?? 0,
    gray[(h - 1) * w] ?? 0,
    gray[h * w - 1] ?? 0,
    gray[2] ?? 0,
    gray[w * 2 + 2] ?? 0,
  ]);
  const left = walkBorder(gray, w, h, "x", true, edgeLuma, SEGMENT_LUMA_DELTA);
  const right = walkBorder(gray, w, h, "x", false, edgeLuma, SEGMENT_LUMA_DELTA);
  const top = walkBorder(gray, w, h, "y", true, edgeLuma, SEGMENT_LUMA_DELTA);
  const bottom = walkBorder(gray, w, h, "y", false, edgeLuma, SEGMENT_LUMA_DELTA);
  return {
    lr:
      left && right
        ? axisFromBorders(left.width, right.width, axisConfidence([left.jump, right.jump]))
        : { larger_percent: null, ratio: null, confidence: 0 },
    tb:
      top && bottom
        ? axisFromBorders(top.width, bottom.width, axisConfidence([top.jump, bottom.jump]))
        : { larger_percent: null, ratio: null, confidence: 0 },
  };
}

function isFg(raster: Raster, x: number, y: number, bg: number, delta: number): boolean {
  if (x < 0 || y < 0 || x >= raster.width || y >= raster.height) return false;
  return Math.abs(lumaAt(raster, x, y) - bg) > delta;
}

function fitLine(pts: Point[]): { x: number; y: number; dx: number; dy: number } | null {
  if (pts.length < 2) return null;
  let mx = 0;
  let my = 0;
  for (const p of pts) {
    mx += p.x;
    my += p.y;
  }
  mx /= pts.length;
  my /= pts.length;
  let cxx = 0;
  let cyy = 0;
  let cxy = 0;
  for (const p of pts) {
    const dx = p.x - mx;
    const dy = p.y - my;
    cxx += dx * dx;
    cyy += dy * dy;
    cxy += dx * dy;
  }
  const theta = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  return { x: mx, y: my, dx: Math.cos(theta), dy: Math.sin(theta) };
}

function distToFitLine(p: Point, line: { x: number; y: number; dx: number; dy: number }): number {
  return Math.abs(line.dx * (p.y - line.y) - line.dy * (p.x - line.x));
}

function projectT(p: Point, a: Point, b: Point): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const len2 = vx * vx + vy * vy;
  if (len2 < 1e-9) return 0;
  return ((p.x - a.x) * vx + (p.y - a.y) * vy) / len2;
}

function distToLine(p: Point, a: Point, b: Point): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const len = Math.hypot(vx, vy);
  if (len < 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
  return Math.abs(vx * (p.y - a.y) - vy * (p.x - a.x)) / len;
}

function lineFromSegment(a: Point, b: Point): { x: number; y: number; dx: number; dy: number } {
  const len = Math.max(Math.hypot(b.x - a.x, b.y - a.y), 1e-9);
  return { x: a.x, y: a.y, dx: (b.x - a.x) / len, dy: (b.y - a.y) / len };
}

function intersectLines(
  a: { x: number; y: number; dx: number; dy: number },
  b: { x: number; y: number; dx: number; dy: number },
): Point | null {
  const det = a.dx * b.dy - a.dy * b.dx;
  if (Math.abs(det) < 1e-12) return null;
  const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / det;
  return { x: a.x + t * a.dx, y: a.y + t * a.dy };
}

function distPts(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** TL, TR, BR, BL in image coordinates (y down). */
function orderQuad(pts: Point[]): [Point, Point, Point, Point] {
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const ordered = [...pts].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  let start = 0;
  for (let i = 1; i < ordered.length; i++) {
    if (ordered[i]!.x + ordered[i]!.y < ordered[start]!.x + ordered[start]!.y) start = i;
  }
  return [0, 1, 2, 3].map((i) => ordered[(start + i) % ordered.length]!) as [Point, Point, Point, Point];
}

export type OutlineFit = {
  residualPx: number;
  /** Per-side RMS residual, TL-TR / TR-BR / BR-BL / BL-TL of the fitted quad. */
  residualPxBySide?: [number, number, number, number];
  fittedQuad: [Point, Point, Point, Point];
  width: number;
  height: number;
};

/** Full-image rectangle used when flood-filling the border would eat card stock. */
function sideResidualRecord(v: [number, number, number, number] | undefined): OutlineFitResidualSides | null {
  if (!v) return null;
  return { top: v[0], right: v[1], bottom: v[2], left: v[3] };
}

function rmsOf(samples: number[]): number {
  if (!samples.length) return 99;
  return Math.round(Math.sqrt(samples.reduce((s, v) => s + v * v, 0) / samples.length) * 100) / 100;
}

/** Per-side RMS distance of contour samples to the ordered (TL,TR,BR,BL) quad. */
function residualPxByOrderedSide(
  quad: [Point, Point, Point, Point],
  points: Point[],
  cornerSkipPx: number,
): [number, number, number, number] {
  const grouped: number[][] = [[], [], [], []];
  for (const p of points) {
    let best = 0;
    let bestD = Infinity;
    let bestT = 0;
    let bestLen = 1;
    for (let i = 0; i < 4; i++) {
      const a = quad[i]!;
      const b = quad[(i + 1) % 4]!;
      const d = distToLine(p, a, b);
      if (d < bestD) {
        bestD = d;
        best = i;
        bestT = projectT(p, a, b);
        bestLen = Math.hypot(b.x - a.x, b.y - a.y);
      }
    }
    const t0 = bestLen > 0 ? cornerSkipPx / bestLen : 0;
    if (bestT < t0 || bestT > 1 - t0) continue;
    grouped[best]!.push(bestD);
  }
  return grouped.map((s) => rmsOf(s)) as [number, number, number, number];
}

export function frameOutlineFit(raster: Raster): OutlineFit {
  const w = raster.width;
  const h = raster.height;
  return {
    residualPx: 0,
    residualPxBySide: [0, 0, 0, 0],
    fittedQuad: [
      { x: 0, y: 0 },
      { x: w - 1, y: 0 },
      { x: w - 1, y: h - 1 },
      { x: 0, y: h - 1 },
    ],
    width: Math.min(w, h),
    height: Math.max(w, h),
  };
}

function markExteriorBackground(raster: Raster, bg: number, delta: number): Uint8Array {
  const w = raster.width;
  const h = raster.height;
  const ext = new Uint8Array(w * h);
  const qx: number[] = [];
  const qy: number[] = [];
  const seed = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = y * w + x;
    if (ext[i]) return;
    if (isFg(raster, x, y, bg, delta)) return;
    ext[i] = 1;
    qx.push(x);
    qy.push(y);
  };
  for (let x = 0; x < w; x++) {
    seed(x, 0);
    seed(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    seed(0, y);
    seed(w - 1, y);
  }
  for (let n = 0; n < qx.length; n++) {
    const x = qx[n]!;
    const y = qy[n]!;
    seed(x - 1, y);
    seed(x + 1, y);
    seed(x, y - 1);
    seed(x, y + 1);
  }
  return ext;
}

/**
 * Outer-contour fit: covariance-aligned rotated rect to assign points to
 * sides, least-squares line on each straight segment (corner arcs excluded),
 * residual vs those lines, and a quad from the fitted-line intersections.
 * Never an AABB inset. Interior holes (print vs border) are ignored.
 * Frame-vs-fitted choice happens in chooseCardOutline after this fit, so a
 * 16:9 cream-desk photo can still lock onto the card.
 */
export function fitCardOutline(raster: Raster, bg: number, delta: number, longSidePx: number): OutlineFit | null {
  const w = raster.width;
  const h = raster.height;
  const exterior = markExteriorBackground(raster, bg, delta);
  const xs: number[] = [];
  const ys: number[] = [];
  const contour: Point[] = [];
  const touchesExterior = (x: number, y: number): boolean => {
    const n = [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1],
    ] as const;
    for (const [nx, ny] of n) {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) return true;
      if (exterior[ny * w + nx]) return true;
    }
    return false;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!isFg(raster, x, y, bg, delta)) continue;
      xs.push(x);
      ys.push(y);
      if (touchesExterior(x, y)) contour.push({ x, y });
    }
  }
  if (xs.length < 20 || contour.length < 16) return null;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < xs.length; i++) {
    mx += xs[i]!;
    my += ys[i]!;
  }
  mx /= xs.length;
  my /= ys.length;
  let cxx = 0;
  let cyy = 0;
  let cxy = 0;
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i]! - mx;
    const dy = ys[i]! - my;
    cxx += dx * dx;
    cyy += dy * dy;
    cxy += dx * dy;
  }
  const theta = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  const ux = Math.cos(theta);
  const uy = Math.sin(theta);
  const vx = -uy;
  const vy = ux;
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (let i = 0; i < xs.length; i++) {
    const du = (xs[i]! - mx) * ux + (ys[i]! - my) * uy;
    const dv = (xs[i]! - mx) * vx + (ys[i]! - my) * vy;
    if (du < minU) minU = du;
    if (du > maxU) maxU = du;
    if (dv < minV) minV = dv;
    if (dv > maxV) maxV = dv;
  }
  const corners: [Point, Point, Point, Point] = [
    { x: mx + ux * minU + vx * minV, y: my + uy * minU + vy * minV },
    { x: mx + ux * maxU + vx * minV, y: my + uy * maxU + vy * minV },
    { x: mx + ux * maxU + vx * maxV, y: my + uy * maxU + vy * maxV },
    { x: mx + ux * minU + vx * maxV, y: my + uy * minU + vy * maxV },
  ];
  const sides: Array<[Point, Point]> = [
    [corners[0], corners[1]],
    [corners[1], corners[2]],
    [corners[2], corners[3]],
    [corners[3], corners[0]],
  ];
  const r = cornerRadiusPx(longSidePx);
  const grouped: Point[][] = [[], [], [], []];
  for (const p of contour) {
    let best = 0;
    let bestD = Infinity;
    let bestT = 0;
    let bestLen = 1;
    for (let i = 0; i < 4; i++) {
      const [a, b] = sides[i]!;
      const d = distToLine(p, a, b);
      if (d < bestD) {
        bestD = d;
        best = i;
        bestT = projectT(p, a, b);
        bestLen = Math.hypot(b.x - a.x, b.y - a.y);
      }
    }
    const t0 = bestLen > 0 ? r / bestLen : 0;
    if (bestT < t0 || bestT > 1 - t0) continue;
    grouped[best]!.push(p);
  }
  const lines = grouped.map((pts, i) => fitLine(pts) ?? lineFromSegment(sides[i]![0], sides[i]![1]));
  const samples: number[] = [];
  for (let i = 0; i < grouped.length; i++) {
    const line = lines[i]!;
    for (const p of grouped[i]!) samples.push(distToFitLine(p, line));
  }
  const residualPx = samples.length
    ? Math.round(Math.sqrt(samples.reduce((s, v) => s + v * v, 0) / samples.length) * 100) / 100
    : 99;
  const rawCorners: Point[] = [];
  for (let i = 0; i < 4; i++) {
    const hit = intersectLines(lines[i]!, lines[(i + 1) % 4]!);
    rawCorners.push(hit ?? corners[(i + 1) % 4]!);
  }
  const fittedQuad = orderQuad(rawCorners);
  const residualPxBySide = residualPxByOrderedSide(fittedQuad, contour, r);
  const top = distPts(fittedQuad[0], fittedQuad[1]);
  const right = distPts(fittedQuad[1], fittedQuad[2]);
  const bottom = distPts(fittedQuad[2], fittedQuad[3]);
  const left = distPts(fittedQuad[3], fittedQuad[0]);
  const a = (top + bottom) / 2;
  const b = (left + right) / 2;
  return {
    residualPx,
    residualPxBySide,
    fittedQuad,
    width: Math.min(a, b),
    height: Math.max(a, b),
  };
}

export function quadFitResidualPx(raster: Raster, bg: number, delta: number, longSidePx: number): number {
  return fitCardOutline(raster, bg, delta, longSidePx)?.residualPx ?? 99;
}

/** Aspect error of the detected quad vs 63.5×88.9 mm, measured BEFORE the canonical warp. */
export function aspectErrorPct(quadWidth: number, quadHeight: number): number {
  const aspect = quadWidth / Math.max(quadHeight, 1);
  const target = CARD_MM.w / CARD_MM.h;
  return (Math.abs(aspect - target) / target) * 100;
}

/** Read the existing card_like cap; do not change grade-rules.json. */
function cardLikeAspectCap(): number {
  const raw = cvPrechecks().checks.find((c) => c.id === "card_like")?.threshold;
  const n = typeof raw === "object" && raw ? Number(raw.aspect_error_pct_max) : Number.NaN;
  return Number.isFinite(n) ? n : 20;
}

function bboxFillStats(
  box: { minX: number; minY: number; maxX: number; maxY: number },
  raster: Raster,
): { coverage: number; marginPct: number; fills: boolean } {
  const w = raster.width;
  const h = raster.height;
  const coverage = ((box.maxX - box.minX + 1) * (box.maxY - box.minY + 1)) / (w * h);
  const marginPx = Math.max(box.minX, box.minY, w - 1 - box.maxX, h - 1 - box.maxY);
  const marginPct = (marginPx / Math.min(w, h)) * 100;
  return {
    coverage,
    marginPct,
    // High bbox coverage *or* every side of the photo is nearly the card.
    // Print bbox of a cream-bordered card that fills the photo can sit just
    // under 0.85 while the largest unused side is still a few percent.
    fills: coverage >= FRAME_FILL_COVERAGE_MIN || marginPct <= FRAME_FILL_MARGIN_PCT_MAX,
  };
}

function aabbOutline(box: { minX: number; minY: number; maxX: number; maxY: number }): OutlineFit {
  const cardW = box.maxX - box.minX + 1;
  const cardH = box.maxY - box.minY + 1;
  return {
    residualPx: 99,
    residualPxBySide: [99, 99, 99, 99],
    fittedQuad: [
      { x: box.minX, y: box.minY },
      { x: box.maxX, y: box.minY },
      { x: box.maxX, y: box.maxY },
      { x: box.minX, y: box.maxY },
    ],
    width: cardW,
    height: cardH,
  };
}

/**
 * Pick the image rectangle only when the card actually fills the frame (or when
 * flood-fill ate cream stock so the fitted outline is just over the cap while
 * the photo rectangle would still pass). Never take the frame path when the
 * frame aspect would fail the cap and the fitted outline would pass.
 */
export function chooseCardOutline(
  raster: Raster,
  fitted: OutlineFit | null,
  box: { minX: number; minY: number; maxX: number; maxY: number },
): { outline: OutlineFit; source: QuadSource } {
  const fittedOutline = fitted ?? aabbOutline(box);
  const frame = frameOutlineFit(raster);
  const cap = cardLikeAspectCap();
  const frameAspect = aspectErrorPct(frame.width, frame.height);
  const fittedAspect = aspectErrorPct(fittedOutline.width, fittedOutline.height);

  if (frameAspect > cap && fittedAspect <= cap) {
    return { outline: fittedOutline, source: "fitted" };
  }

  const stock = looksLikeCardStockBackground(raster);
  const farOver = fittedAspect > cap + FRAME_RESCUE_ASPECT_SLACK_PCT;
  // Don't pass a card-shaped photo of a non-card: fitted is far over the cap
  // and the image rectangle would sneak under it (off-center print, screenshot crop).
  // 16:9 screens still take the frame when the frame itself fails the cap.
  if (stock && farOver && frameAspect <= cap) {
    return { outline: fittedOutline, source: "fitted" };
  }
  if (stock && bboxFillStats(box, raster).fills) {
    return { outline: frame, source: "frame" };
  }
  // Cream stock was eaten (fitted just over the cap) but the photo is still
  // card-shaped — e.g. T206 on a matching cream desk with ~12% margin (~20.73).
  // Slack is uncalibrated; pending Grading Lead calibration.
  if (stock && fittedAspect > cap && !farOver && frameAspect <= cap) {
    return { outline: frame, source: "frame" };
  }
  return { outline: fittedOutline, source: "fitted" };
}

export function isGlarePixel(raster: Raster, x: number, y: number): boolean {
  const o = (y * raster.width + x) * 4;
  const r = raster.data[o] ?? 0;
  const g = raster.data[o + 1] ?? 0;
  const b = raster.data[o + 2] ?? 0;
  const v = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const s = v === 0 ? 0 : ((v - min) / v) * 100;
  return v >= 250 && s <= 25;
}

/**
 * Glare-peak opening (PR #27 round 4; ON by default, enabled per Alex 2026-12-06). The radius comes
 * from grade-rules.json `glare_opening` (1.5 mm, a dated assumption). A clipped pixel (V>=250, S<=25)
 * counts as glare only if it survives a morphological opening with a disk of that radius in mm, i.e.
 * it is part of a solid bright patch about 2r mm wide. Printed white text, chrome and holo sparkle
 * are thinner and drop out.
 * Testing override: TENCHECK_GLARE_OPENING_MM = a positive mm value uses that radius; "0", "off",
 * "false" or "none" turns the opening off (every clipped pixel counts, the old rule). Unset, empty or
 * unparseable: the rules value.
 */
export const GLARE_OPENING_ENV = "TENCHECK_GLARE_OPENING_MM";
const CARD_LONG_MM = 88.9;

export function glareOpeningRadiusMm(
  env: Record<string, string | undefined> = process.env,
  rules: GradeRulesFile = GRADE_RULES,
): number | null {
  const raw = env[GLARE_OPENING_ENV]?.trim().toLowerCase();
  if (raw === "0" || raw === "off" || raw === "false" || raw === "none") return null;
  const mm = raw ? Number(raw) : NaN;
  if (Number.isFinite(mm) && mm > 0) return mm;
  return glareOpeningRuleMm(rules);
}

/**
 * Sleeve-band rule (PR #27 round 5). ON by default: grade-rules.json `sleeve_band.enabled` (enabled
 * per Alex 2026-12-06). Testing override: TENCHECK_SLEEVE_BAND = "1", "on", "true" or "yes" turns it
 * on; "0", "off", "false" or "no" turns it off; unset or anything else uses the rules value.
 */
export const SLEEVE_BAND_ENV = "TENCHECK_SLEEVE_BAND";

export function sleeveBandActive(
  env: Record<string, string | undefined> = process.env,
  rules: GradeRulesFile = GRADE_RULES,
): boolean {
  const raw = env[SLEEVE_BAND_ENV]?.trim().toLowerCase();
  if (raw === "1" || raw === "on" || raw === "true" || raw === "yes") return sleeveBandThreshold(rules) != null;
  if (raw === "0" || raw === "off" || raw === "false" || raw === "no") return false;
  return rules.sleeve_band?.enabled === true && sleeveBandThreshold(rules) != null;
}

/** Exact squared Euclidean distance (Felzenszwalb) from each pixel to the nearest pixel where `seed` is 1. */
function squaredDistanceTo(seed: Uint8Array, w: number, h: number): Float64Array {
  const INF = 1e20;
  const d = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) d[i] = seed[i] ? 0 : INF;
  const n = Math.max(w, h);
  const f = new Float64Array(n);
  const out = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const pass = (len: number) => {
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < len; q++) {
      let sx = (f[q]! + q * q - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!);
      while (sx <= z[k]!) {
        k--;
        sx = (f[q]! + q * q - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!);
      }
      k++;
      v[k] = q;
      z[k] = sx;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1]! < q) k++;
      out[q] = (q - v[k]!) * (q - v[k]!) + f[v[k]!]!;
    }
  };
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = d[y * w + x]!;
    pass(h);
    for (let y = 0; y < h; y++) d[y * w + x] = out[y]!;
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = d[y * w + x]!;
    pass(w);
    for (let x = 0; x < w; x++) d[y * w + x] = out[x]!;
  }
  return d;
}

/** Opening of a binary mask with a disk of radius r px (erode, then dilate), via two distance transforms. */
export function openMask(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const bg = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) bg[i] = mask[i] ? 0 : 1;
  // Pixels outside the raster count as background, so a patch touching the card edge is not inflated.
  const W = w + 2;
  const H = h + 2;
  const bgPad = new Uint8Array(W * H).fill(1);
  for (let y = 0; y < h; y++) bgPad.set(bg.subarray(y * w, y * w + w), (y + 1) * W + 1);
  const toBg = squaredDistanceTo(bgPad, W, H);
  const r2 = r * r;
  const eroded = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) eroded[i] = toBg[i]! > r2 ? 1 : 0;
  const toEroded = squaredDistanceTo(eroded, W, H);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) out[y * w + x] = mask[y * w + x] && toEroded[(y + 1) * W + x + 1]! <= r2 ? 1 : 0;
  }
  return out;
}

export function glareOnCornersOrEdges(
  warped: Raster,
  openingRadiusMm: number | null = glareOpeningRadiusMm(),
): { fraction: number; onCornerOrBorder: boolean } {
  const w = warped.width;
  const h = warped.height;
  const bandX = Math.max(8, Math.floor(w * 0.12));
  const bandY = Math.max(8, Math.floor(h * 0.12));
  let mask: Uint8Array | null = null;
  if (openingRadiusMm != null) {
    const raw = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw[y * w + x] = isGlarePixel(warped, x, y) ? 1 : 0;
    const rPx = (openingRadiusMm * Math.max(w, h)) / CARD_LONG_MM;
    mask = openMask(raw, w, h, rPx);
  }
  let hot = 0;
  let total = 0;
  let borderHot = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      total += 1;
      if (mask ? !mask[y * w + x] : !isGlarePixel(warped, x, y)) continue;
      hot += 1;
      if (x < bandX || x >= w - bandX || y < bandY || y >= h - bandY) borderHot += 1;
    }
  }
  return { fraction: total ? hot / total : 0, onCornerOrBorder: borderHot > 0 };
}

function cropRect(src: Raster, x: number, y: number, w: number, h: number): Raster {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(src.width, x0 + w);
  const y1 = Math.min(src.height, y0 + h);
  const cw = Math.max(1, x1 - x0);
  const ch = Math.max(1, y1 - y0);
  const data = new Uint8ClampedArray(cw * ch * 4);
  for (let yy = 0; yy < ch; yy++) {
    const srcOff = ((y0 + yy) * src.width + x0) * 4;
    data.set(src.data.subarray(srcOff, srcOff + cw * 4), yy * cw * 4);
  }
  return { width: cw, height: ch, data };
}

function makeCropRasters(warped: Raster, face: "front" | "back"): Array<{ id: string; raster: Raster }> {
  const w = warped.width;
  const h = warped.height;
  const c = Math.round(Math.min(w, h) * 0.22);
  const e = Math.round(Math.min(w, h) * 0.12);
  const specs: Array<{ id: string; x: number; y: number; w: number; h: number }> = [
    { id: `${face}_tl`, x: 0, y: 0, w: c, h: c },
    { id: `${face}_tr`, x: w - c, y: 0, w: c, h: c },
    { id: `${face}_bl`, x: 0, y: h - c, w: c, h: c },
    { id: `${face}_br`, x: w - c, y: h - c, w: c, h: c },
    { id: `${face}_top`, x: c, y: 0, w: w - 2 * c, h: e },
    { id: `${face}_bottom`, x: c, y: h - e, w: w - 2 * c, h: e },
    { id: `${face}_left`, x: 0, y: c, w: e, h: h - 2 * c },
    { id: `${face}_right`, x: w - e, y: c, w: e, h: h - 2 * c },
    {
      id: `${face}_surface`,
      x: Math.round(w * 0.18),
      y: Math.round(h * 0.18),
      w: Math.round(w * 0.64),
      h: Math.round(h * 0.64),
    },
  ];
  return specs.map((spec) => ({ id: spec.id, raster: cropRect(warped, spec.x, spec.y, spec.w, spec.h) }));
}

export function makeCrops(warped: Raster, face: "front" | "back"): RegionCrop[] {
  return makeCropRasters(warped, face).map((c) => ({
    id: c.id,
    png: encodePng(c.raster),
    width: c.raster.width,
    height: c.raster.height,
  }));
}

const INSPECT_CACHE_MAX = 32;
const inspectCache = new Map<string, CardVisionResult>();

export type InspectOptions = {
  /** Other face's confident outline long side, in working-raster pixels (≤ WORK_LONG_PX). */
  expectedLongSidePx?: number;
  /**
   * Pair first pass is main-only. Fallback runs on the retry when the other face is confident,
   * or on a single-face pair call. Default true (single-face inspect).
   */
  allowFallback?: boolean;
  /** Pair retry: main already ran and failed; skip a second identical main Hough. */
  skipMainLocate?: boolean;
  /** Cap outline work from tOutline (pair retry). Fallback-only search uses FALLBACK_BUDGET_MS when unset. */
  timeBudgetMs?: number;
};

export function inspectCacheKey(
  buf: Buffer,
  face: string,
  env: Record<string, string | undefined> = process.env,
  rules: GradeRulesFile = GRADE_RULES,
  expectedLongSidePx?: number,
  allowFallback = true,
  skipMainLocate = false,
): string {
  // The glare-peak, sleeve-band, enclosing-veto, faint-fallback, fast-candidates flags, size prior,
  // and pair-pass fallback switch change the result.
  const prior = expectedLongSidePx != null && expectedLongSidePx > 0 ? `sp${Math.round(expectedLongSidePx)}` : "-";
  const faint = faintFallbackActive(env) && allowFallback ? "ff" : "-";
  const fast = fastCandidatesActive(env) ? "fc" : "-";
  const skip = skipMainLocate ? "sm" : "-";
  return `${face}:${glareOpeningRadiusMm(env, rules) ?? "-"}:${sleeveBandActive(env, rules) ? "sb" : "-"}:${enclosedVetoFloorActive(env, rules) ? "evf" : "-"}:${faint}:${fast}:${prior}:${skip}:${createHash("sha256").update(buf).digest("hex")}`;
}

export function inspectCardImage(
  buf: Buffer,
  face: "front" | "back" = "front",
  opts?: InspectOptions,
): CardVisionResult {
  const key = inspectCacheKey(
    buf,
    face,
    process.env,
    GRADE_RULES,
    opts?.expectedLongSidePx,
    opts?.allowFallback !== false,
    opts?.skipMainLocate === true,
  );
  const hit = inspectCache.get(key);
  if (hit) return hit;
  const result = inspectCardImageUncached(buf, face, opts);
  if (inspectCache.size >= INSPECT_CACHE_MAX) {
    const oldest = inspectCache.keys().next().value;
    if (oldest !== undefined) inspectCache.delete(oldest);
  }
  inspectCache.set(key, result);
  return result;
}

/** Source-pixel long side of a confirmed outline, or undefined (do not seed from a flood-fill blob). */
export function confidentLongSidePx(result: CardVisionResult): number | undefined {
  if (!result.ok) return undefined;
  if (result.precheck.card_like.outline_confident !== true) return undefined;
  const n = result.photo.card_long_side_px;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Working-raster long side of a confirmed outline (both faces share WORK_LONG_PX). */
export function confidentWorkLongSidePx(result: CardVisionResult): number | undefined {
  const src = confidentLongSidePx(result);
  if (src == null) return undefined;
  const w = result.diagnostics?.image_w;
  const h = result.diagnostics?.image_h;
  if (typeof w !== "number" || typeof h !== "number" || w <= 0 || h <= 0) return src;
  return src * Math.min(1, WORK_LONG_PX / Math.max(w, h));
}

/**
 * Inspect both faces, then retry a failing face with the other face's confident long side (±8%).
 * Front can seed the back, and the back can seed the front. No prior when neither is confident.
 */
export function inspectCardPair(
  frontBuf: Buffer,
  backBuf: Buffer | null,
): { front: CardVisionResult; back: CardVisionResult | null; inspectFrontMs: number; inspectBackMs: number | null } {
  const tFront = Date.now();
  let front = inspectCardImageSafe(frontBuf, "front", { allowFallback: false });
  let inspectFrontMs = Date.now() - tFront;
  let back: CardVisionResult | null = null;
  let inspectBackMs: number | null = null;
  if (backBuf) {
    const tBack = Date.now();
    back = inspectCardImageSafe(backBuf, "back", { allowFallback: false });
    inspectBackMs = Date.now() - tBack;
  }
  const frontLong = confidentWorkLongSidePx(front);
  const backLong = back ? confidentWorkLongSidePx(back) : undefined;
  // Pair retry (b) only when the other face is already confident. Fallback is part of that retry
  // and shares FALLBACK_BUDGET_MS with the seeded main locate. Two failing faces stay main-only.
  const retryOpts = { timeBudgetMs: FALLBACK_BUDGET_MS };
  if (frontLong == null && backLong != null) {
    const t = Date.now();
    front = inspectCardImageSafe(frontBuf, "front", { ...retryOpts, expectedLongSidePx: backLong });
    inspectFrontMs += Date.now() - t;
  } else if (back && backBuf && backLong == null && frontLong != null) {
    const t = Date.now();
    back = inspectCardImageSafe(backBuf, "back", { ...retryOpts, expectedLongSidePx: frontLong });
    inspectBackMs = (inspectBackMs ?? 0) + (Date.now() - t);
  } else if (!backBuf && frontLong == null) {
    const t = Date.now();
    front = inspectCardImageSafe(frontBuf, "front", { ...retryOpts, skipMainLocate: true });
    inspectFrontMs += Date.now() - t;
  }
  return { front, back, inspectFrontMs, inspectBackMs };
}

/**
 * Map a working-raster quad onto the full-size upload. Working pixels on the card edge are a
 * blend of card and background, so pull each corner in by one working pixel (a sub-mm inset)
 * to keep the warp's outer rows on the card.
 */
function toSourceQuad(q: [Point, Point, Point, Point], toSource: number): [Point, Point, Point, Point] {
  const cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4;
  const cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
  const inset = toSource > 1 ? 1 : 0;
  return q.map((p) => {
    const x = (p.x + 0.5) * toSource - 0.5;
    const y = (p.y + 0.5) * toSource - 0.5;
    return { x: x + Math.sign(cx * toSource - x) * inset * toSource, y: y + Math.sign(cy * toSource - y) * inset * toSource };
  }) as [Point, Point, Point, Point];
}

function fallbackPrecheckVeto(
  raster: Raster,
  chosen: { outline: OutlineFit; source: QuadSource } | null,
  frameLike: boolean,
): boolean {
  const checks = cvPrechecks();
  const photo = rgbFromRaster(raster);
  const screenCheck = checks.checks.find((c) => c.id === "screen_moire");
  if (screenCheck && screenMoireFails(measureScreenMoire(photo), screenCheck)) return true;
  if (!chosen || frameLike) return false;
  const holderCheck = checks.checks.find((c) => c.id === "holder_plastic");
  if (holderCheck) {
    const quad = chosen.outline.fittedQuad.map((p) => [p.x, p.y] as [number, number]);
    if (holderPlasticFails(measureHolderPlastic(photo, quad), holderCheck)) return true;
  }
  if (aspectErrorPct(chosen.outline.width, chosen.outline.height) > cardLikeAspectCap()) return true;
  return false;
}

/**
 * Locator result that may be trusted for scoring, or null.
 * - tight: a quad within LOCATED_ASPECT_MAX_PCT whose sides stop at its corners (not a window cut
 *   from a bigger printed object). When the legacy outline is the photo edge it must also be
 *   clearly smaller than the photo.
 * - agree: a quad within the card_like cap that coincides with a card-shaped legacy blob.
 */
function locateConfident(
  raster: Raster,
  det: ReturnType<typeof detectionEdges>,
  legacy: { outline: OutlineFit; source: QuadSource } | null,
  ctx: {
    frameLike: boolean;
    legacyCardShaped: boolean;
    cap: number;
    expectedLongSidePx?: number;
    innerBorderLock?: boolean;
    /** Fallback: never the 20% card_like-cap agree path (4x6 prints, off-aspect bands). */
    tightOnly?: boolean;
  },
): ReturnType<typeof locateCard> {
  const imgArea = raster.width * raster.height;
  const prior = { expectedLongSidePx: ctx.expectedLongSidePx, innerBorderLock: ctx.innerBorderLock };
  const tight = locateCard(raster, det, { maxAspectPct: LOCATED_ASPECT_MAX_PCT, cleanCorners: true, ...prior });
  if (
    tight &&
    aspectErrorPct(tight.width, tight.height) <= LOCATED_ASPECT_MAX_PCT &&
    !(ctx.frameLike && quadArea(tight.quad) > FRAME_LOCATED_AREA_MAX * imgArea)
  ) {
    return tight;
  }
  if (ctx.tightOnly || !legacy || ctx.frameLike || !ctx.legacyCardShaped) return null;
  const wide = locateCard(raster, det, prior);
  if (!wide || aspectErrorPct(wide.width, wide.height) > ctx.cap) return null;
  return quadIoU(wide.quad, legacy.outline.fittedQuad) >= LOCATED_AGREE_IOU ? wide : null;
}

function inspectCardImageUncached(buf: Buffer, face: "front" | "back", opts?: InspectOptions): CardVisionResult {
  const timings: FaceCvTimingsMs = {};
  const stamp = (extra?: FaceCvTimingsMs): void => {
    recordFaceCvTimings(face, extra ? { ...timings, ...extra } : timings);
  };
  const tDecode = Date.now();
  const source = decodeImage(buf);
  timings.decode = Date.now() - tDecode;
  // CV runs on a <=1600 px working copy; the rectified card is sampled from the full upload.
  const tDownscale = Date.now();
  const raster = downscaleRaster(source, WORK_LONG_PX);
  timings.downscale = Date.now() - tDownscale;
  const toSource = source.width / raster.width;
  const { width: canonicalWidth, height: canonicalHeight } = canonicalSize();
  const tOutline = Date.now();
  const bg = backgroundLuma(raster);
  const box = foregroundBBox(raster, bg, SEGMENT_LUMA_DELTA);
  const cap = cardLikeAspectCap();
  // Size prior is fallback-only: the main path must match 505ee487 even when the other face is known.
  const expectedWork =
    opts?.expectedLongSidePx != null && opts.expectedLongSidePx > 0 ? opts.expectedLongSidePx : undefined;
  const seededRetry = expectedWork != null;
  const detMain = detectionEdges(raster, "main");
  let detUsed = detMain;
  let usedFallback = false;

  let chosen: { outline: OutlineFit; source: QuadSource } | null = null;
  let confident = false;
  // A card-shaped blob whose edges are not straight (a bite). If the locator then confirms a quad
  // on the same object, the bite is still there: report occlusion instead of grading.
  let biteBlob: OutlineFit | null = null;
  let edgeSupportMin: number | null = null;
  // The legacy outline is the photo rectangle, or a fitted blob that runs into the photo edge.
  // Its sides are the photo's edges, which no edge check can verify: never confident.
  let frameLike = false;
  let legacyCardShaped = false;
  if (box) {
    const cardW = box.maxX - box.minX + 1;
    const cardH = box.maxY - box.minY + 1;
    const fittedOutline = fitCardOutline(raster, bg, SEGMENT_LUMA_DELTA, Math.max(cardW, cardH));
    chosen = chooseCardOutline(raster, fittedOutline, box);
    const legacyAspect = aspectErrorPct(chosen.outline.width, chosen.outline.height);
    legacyCardShaped = legacyAspect <= cap;
    if (chosen.source === "frame") {
      frameLike = true;
    } else {
      const check = validateOutline(detMain, chosen.outline.fittedQuad);
      edgeSupportMin = check.support.min;
      const touchesFrame =
        frameMarginPctFromQuad(chosen.outline.fittedQuad, raster.width, raster.height) < FRAME_TOUCH_MARGIN_PCT;
      confident = check.ok && legacyCardShaped && !touchesFrame;
      if (confident && legacyAspect > FITTED_DIRECT_ASPECT_MAX_PCT) {
        // Off-shape fitted blob (a print window, a T206): trust it only if the locator finds the same
        // object; otherwise it is not confident and the locator gets its normal turn below.
        const wide = locateCard(raster, detMain);
        confident = wide != null && quadIoU(wide.quad, chosen.outline.fittedQuad) >= LOCATED_AGREE_IOU;
      }
      if (!confident && legacyCardShaped && touchesFrame) frameLike = true;
      if (!confident && legacyCardShaped && chosen.outline.residualPx > OCCLUSION_RESIDUAL_PX) biteBlob = chosen.outline;
    }
  }
  const applyLocated = (located: NonNullable<ReturnType<typeof locateCard>>): void => {
    const bitten = biteBlob != null && quadIoU(biteBlob.fittedQuad, located.quad) >= SAME_OBJECT_IOU;
    chosen = {
      outline: {
        residualPx: bitten ? Math.max(located.residualPx, biteBlob!.residualPx) : located.residualPx,
        residualPxBySide: located.residualPxBySide,
        fittedQuad: located.quad as [Point, Point, Point, Point],
        width: located.width,
        height: located.height,
      },
      source: "located",
    };
    confident = true;
    frameLike = false;
    edgeSupportMin = located.support.min;
  };
  // Main path first, identical to 505ee487 when there is no size prior. A pair retry
  // that already ran main skips this Hough (`skipMainLocate`).
  const budgetDeadline = tOutline + (opts?.timeBudgetMs ?? Number.POSITIVE_INFINITY);
  if (!confident && !opts?.skipMainLocate && Date.now() < budgetDeadline) {
    const located = locateConfident(raster, detMain, chosen, {
      frameLike,
      legacyCardShaped,
      cap,
      expectedLongSidePx: seededRetry ? expectedWork : undefined,
    });
    if (located) applyLocated(located);
  }
  // Low-contrast edges only when main found no confident quad, the pair pass allows it,
  // a precheck has not already vetoed the face, and the 1.5 s budget remains.
  const allowFallback = opts?.allowFallback !== false;
  if (!confident && allowFallback && faintFallbackActive() && !fallbackPrecheckVeto(raster, chosen, frameLike)) {
    const tFb = Date.now();
    const leftover = Math.min(FALLBACK_BUDGET_MS, budgetDeadline - tFb);
    if (leftover > 0) {
      const detLow = detectionEdges(raster, "lowContrast");
      const located = locateConfident(raster, detLow, chosen, {
        frameLike,
        legacyCardShaped,
        cap,
        expectedLongSidePx: expectedWork,
        innerBorderLock: true,
        tightOnly: true,
      });
      if (
        located &&
        Date.now() - tFb <= leftover &&
        fallbackTableShare(raster, located.quad) * 100 <= FALLBACK_TABLE_MAX_PCT
      ) {
        applyLocated(located);
        detUsed = detLow;
        usedFallback = true;
      }
    }
  }
  // Sleeve-band rule (on by default): a trusted outline with a uniform light band to a clean
  // card-shaped quad inside it is a sleeve, toploader or very light border, never graded.
  // Run on the det that produced the quad, and on main's edges so a fallback outline can still be vetoed.
  let sleeveBand = false;
  if (confident && chosen && sleeveBandActive()) {
    const params = sleeveBandThreshold();
    const quad = chosen.outline.fittedQuad as unknown as Quad;
    if (
      params &&
      (sleeveBandHit(raster, detUsed, quad, params) ||
        (usedFallback && sleeveBandHit(raster, detMain, quad, params)))
    ) {
      sleeveBand = true;
      confident = false;
    }
  }
  timings.outline = Date.now() - tOutline;
  if (!chosen) {
    // Nothing card-shaped and no edges: same fail-closed precheck as before (not card-like).
    stamp();
    return {
      ok: false,
      reason: reasonOf("quad", "Card outline must be found to rectify and measure."),
      photo: emptyPhoto(face, { card_long_side_px: Math.max(source.width, source.height) }),
      precheck: failClosedPrecheck(),
      diagnostics: {
        image_w: source.width,
        image_h: source.height,
        outline_confident: false,
        edge_support_min: null,
        quad_fit_residual_px: 99,
        outline_fit_residual_px: { top: 99, right: 99, bottom: 99, left: 99 },
        used_fallback: false,
      },
    };
  }
  const { outline, source: quadSource } = chosen;
  const fittedQuad = outline.fittedQuad;
  const skewDegrees =
    quadSource === "located"
      ? skewFromQuad(fittedQuad)
      : Math.max(blobSkewDegrees(raster, bg, SEGMENT_LUMA_DELTA), skewFromQuad(fittedQuad));
  const coverage = box
    ? ((box.maxX - box.minX + 1) * (box.maxY - box.minY + 1)) / (raster.width * raster.height)
    : 0;
  const quad = { points: fittedQuad, coverage, skewDegrees, source: quadSource };
  const longSide = Math.max(outline.width, outline.height) * toSource;
  const frameMarginPct = frameMarginPctFromQuad(fittedQuad, raster.width, raster.height);
  const residual = outline.residualPx;
  const aspectErr = aspectErrorPct(outline.width, outline.height);
  // Residual, not skew: a bite on a card tilted 4°+ is still occlusion.
  const occlusion = residual > OCCLUSION_RESIDUAL_PX;
  const sourceQuad = toSourceQuad(fittedQuad, toSource);
  const tWarp = Date.now();
  const warped = warpPerspective(source, sourceQuad, canonicalWidth, canonicalHeight);
  const gray = toGray(warped);
  const blur = laplacianVariance(gray, warped.width, warped.height);
  timings.warp = Date.now() - tWarp;
  const tCrops = Date.now();
  const cropRasters = makeCropRasters(warped, face);
  const crops = cropRasters.map((c) => ({ id: c.id, png: encodePng(c.raster), width: c.raster.width, height: c.raster.height }));
  const cornerBlur = Math.min(
    ...cropRasters
      .filter((c) => /_(tl|tr|bl|br)$/.test(c.id))
      .map((c) => laplacianVariance(toGray(c.raster), c.raster.width, c.raster.height)),
  );
  timings.crops = Date.now() - tCrops;
  const tGlare = Date.now();
  const glare = glareOnCornersOrEdges(warped);
  timings.glare = Date.now() - tGlare;
  const photo: PhotoQualityImage = {
    face,
    card_long_side_px: longSide,
    native_px_per_mm: longSide / CARD_MM.h,
    blur_laplacian_var: blur,
    corner_blur_laplacian_var_min: cornerBlur,
    glare_fraction: glare.fraction,
    glare_in_corner_or_border: glare.onCornerOrBorder,
    quad_detected: true,
    quad_fit_residual_px: residual,
    max_corner_angle_dev_deg: skewDegrees,
    rectified_aspect_error_pct: aspectErr,
    frame_margin_pct: frameMarginPct,
    occlusion,
    quad_source: quadSource,
  };
  const centering = measureCentering(warped);
  const tPrecheck = Date.now();
  const precheck = measureFindingsPrecheck({
    cardRegion: warped,
    source: raster,
    quad: fittedQuad,
    quadWidth: outline.width,
    quadHeight: outline.height,
    quadDetected: true,
    quadSource,
    screenSource: usedFallback,
  });
  timings.precheck = Date.now() - tPrecheck;
  // The precheck still answers "is this a card-shaped printed object?" from the best outline we
  // have. A non-confident outline never grades: ok:false below stops findings and the Gemini call.
  // Edges wording (card_not_found) only when that outline also runs to the frame (margin < 1%).
  precheck.card_like.outline_confident = confident;
  precheck.card_like.frame_margin_pct = frameMarginPct;
  if (sleeveBand) precheck.card_like.sleeve_band = true;
  if (usedFallback && confident) {
    const probe = { ...precheck, card_like: { ...precheck.card_like, outline_confident: true } };
    const reason = firstFailingReason(probe, { cv_prechecks: cvPrechecks() });
    if (reason === "precheck_screen" || reason === "precheck_holder" || reason === "precheck_not_card_like") {
      confident = false;
      precheck.card_like.outline_confident = false;
    }
  }
  const diagnostics = {
    image_w: source.width,
    image_h: source.height,
    outline_confident: confident,
    edge_support_min: edgeSupportMin == null ? null : Math.round(edgeSupportMin * 100) / 100,
    quad_fit_residual_px: residual,
    outline_fit_residual_px: sideResidualRecord(outline.residualPxBySide),
    used_fallback: usedFallback,
  };
  if (!confident) {
    // Never measure or grade from an outline that image edges do not confirm (this includes
    // every whole-photo outline).
    stamp();
    return {
      ok: false,
      reason: reasonOf("quad", "Card outline must be found to rectify and measure."),
      photo: { ...photo, quad_detected: false },
      precheck,
      diagnostics,
    };
  }
  const tEncode = Date.now();
  const warpedPng = encodePng(warped);
  timings.encode = Date.now() - tEncode;
  stamp();
  return {
    ok: true,
    warped,
    warpedPng,
    quad,
    photo,
    centering,
    crops,
    precheck,
    diagnostics,
  };
}

export function inspectCardImageSafe(
  buf: Buffer,
  face: "front" | "back",
  opts?: InspectOptions,
): CardVisionResult {
  try {
    return inspectCardImage(buf, face, opts);
  } catch {
    return {
      ok: false,
      reason: reasonOf("quad", "Card outline must be found to rectify and measure."),
      photo: emptyPhoto(face),
      uncomputable: true,
    };
  }
}

export function formatAxis(axis: AxisMeasurement): string {
  return axis.ratio ?? "not measured";
}

export { ratioFromLargerPercent };
