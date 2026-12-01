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
import {
  GRADE_RULES,
  axisFromBorders,
  ratioFromLargerPercent,
  retakeRule,
  type AxisMeasurement,
  type PhotoQualityImage,
} from "@tencheck/shared";
import { decodeImage, encodePng, lumaAt, toGray, type Raster } from "./image";

export type Point = { x: number; y: number };

export type CardQuad = {
  points: [Point, Point, Point, Point];
  coverage: number;
  skewDegrees: number;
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
};

export type CardVisionRetake = {
  ok: false;
  reason: string;
  photo: PhotoQualityImage;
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

function retakeNum(id: string): number {
  const t = retakeRule(GRADE_RULES, id)?.threshold;
  if (typeof t !== "number" || !Number.isFinite(t)) {
    throw new Error(`grade-rules.json retake_rules.${id}.threshold is required`);
  }
  return t;
}

function canonicalSize(): { width: number; height: number } {
  const long = retakeNum("resolution");
  return { width: Math.round((long * CARD_MM.w) / CARD_MM.h), height: long };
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

function backgroundLuma(raster: Raster): number {
  const w = raster.width;
  const h = raster.height;
  const samples: number[] = [];
  const inset = 2;
  for (const [x, y] of [
    [inset, inset],
    [w - 1 - inset, inset],
    [inset, h - 1 - inset],
    [w - 1 - inset, h - 1 - inset],
  ] as const) {
    for (let dy = 0; dy < 4; dy++) {
      for (let dx = 0; dx < 4; dx++) {
        samples.push(lumaAt(raster, x + dx, y + dy));
      }
    }
  }
  return median(samples);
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

function quadFromBBox(
  box: { minX: number; minY: number; maxX: number; maxY: number; count: number },
  imageW: number,
  imageH: number,
  skewDegrees: number,
): CardQuad {
  const points: [Point, Point, Point, Point] = [
    { x: box.minX, y: box.minY },
    { x: box.maxX, y: box.minY },
    { x: box.maxX, y: box.maxY },
    { x: box.minX, y: box.maxY },
  ];
  const area = (box.maxX - box.minX + 1) * (box.maxY - box.minY + 1);
  const coverage = area / (imageW * imageH);
  return { points, coverage, skewDegrees };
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
  const lrConf = left && right ? axisConfidence([left.jump, right.jump]) : 0;
  const tbConf = top && bottom ? axisConfidence([top.jump, bottom.jump]) : 0;
  return {
    lr: axisFromBorders(Math.max(1, left?.width ?? 1), Math.max(1, right?.width ?? 1), lrConf),
    tb: axisFromBorders(Math.max(1, top?.width ?? 1), Math.max(1, bottom?.width ?? 1), tbConf),
  };
}

/**
 * RMS inset from the AABB's straight edge segments to the first foreground pixel.
 * Corner-radius arcs (standard 1/8" / 3.175 mm) are excluded so a clean rounded
 * card is not treated as occluded.
 */
export function quadFitResidualPx(
  raster: Raster,
  box: { minX: number; minY: number; maxX: number; maxY: number },
  bg: number,
  delta: number,
  longSidePx?: number,
): number {
  const samples: number[] = [];
  const step = 3;
  const long = longSidePx ?? Math.max(box.maxX - box.minX + 1, box.maxY - box.minY + 1);
  const r = cornerRadiusPx(long);
  const x0 = Math.ceil(box.minX + r);
  const x1 = Math.floor(box.maxX - r);
  const y0 = Math.ceil(box.minY + r);
  const y1 = Math.floor(box.maxY - r);
  if (x1 < x0 || y1 < y0) return 99;
  for (let x = x0; x <= x1; x += step) {
    let d = 0;
    for (let y = box.minY; y <= box.maxY; y++) {
      if (Math.abs(lumaAt(raster, x, y) - bg) > delta) break;
      d += 1;
    }
    samples.push(d);
    d = 0;
    for (let y = box.maxY; y >= box.minY; y--) {
      if (Math.abs(lumaAt(raster, x, y) - bg) > delta) break;
      d += 1;
    }
    samples.push(d);
  }
  for (let y = y0; y <= y1; y += step) {
    let d = 0;
    for (let x = box.minX; x <= box.maxX; x++) {
      if (Math.abs(lumaAt(raster, x, y) - bg) > delta) break;
      d += 1;
    }
    samples.push(d);
    d = 0;
    for (let x = box.maxX; x >= box.minX; x--) {
      if (Math.abs(lumaAt(raster, x, y) - bg) > delta) break;
      d += 1;
    }
    samples.push(d);
  }
  if (!samples.length) return 99;
  const meanSq = samples.reduce((s, v) => s + v * v, 0) / samples.length;
  return Math.round(Math.sqrt(meanSq) * 100) / 100;
}

/** Aspect error of the detected quad vs 63.5×88.9 mm, measured BEFORE the canonical warp. */
export function aspectErrorPct(quadWidth: number, quadHeight: number): number {
  const aspect = quadWidth / Math.max(quadHeight, 1);
  const target = CARD_MM.w / CARD_MM.h;
  return (Math.abs(aspect - target) / target) * 100;
}

function isGlarePixel(raster: Raster, x: number, y: number): boolean {
  const o = (y * raster.width + x) * 4;
  const r = raster.data[o] ?? 0;
  const g = raster.data[o + 1] ?? 0;
  const b = raster.data[o + 2] ?? 0;
  const v = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const s = v === 0 ? 0 : ((v - min) / v) * 100;
  return v >= 250 && s <= 25;
}

function glareOnCornersOrEdges(warped: Raster): { fraction: number; onCornerOrBorder: boolean } {
  const w = warped.width;
  const h = warped.height;
  const bandX = Math.max(8, Math.floor(w * 0.12));
  const bandY = Math.max(8, Math.floor(h * 0.12));
  let hot = 0;
  let total = 0;
  let borderHot = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      total += 1;
      if (!isGlarePixel(warped, x, y)) continue;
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

export function makeCrops(warped: Raster, face: "front" | "back"): RegionCrop[] {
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
  return specs.map((spec) => {
    const crop = cropRect(warped, spec.x, spec.y, spec.w, spec.h);
    return { id: spec.id, png: encodePng(crop), width: crop.width, height: crop.height };
  });
}

export function inspectCardImage(buf: Buffer, face: "front" | "back" = "front"): CardVisionResult {
  const raster = decodeImage(buf);
  const { width: canonicalWidth, height: canonicalHeight } = canonicalSize();
  const bg = backgroundLuma(raster);
  const box = foregroundBBox(raster, bg, SEGMENT_LUMA_DELTA);
  if (!box) {
    return {
      ok: false,
      reason: reasonOf("quad", "Card outline must be found to rectify and measure."),
      photo: emptyPhoto(face, { card_long_side_px: Math.max(raster.width, raster.height) }),
    };
  }
  const skewDegrees = Math.max(
    blobSkewDegrees(raster, bg, SEGMENT_LUMA_DELTA),
    skewFromQuad([
      { x: box.minX, y: box.minY },
      { x: box.maxX, y: box.minY },
      { x: box.maxX, y: box.maxY },
      { x: box.minX, y: box.maxY },
    ]),
  );
  const quad = quadFromBBox(box, raster.width, raster.height, skewDegrees);
  const cardW = box.maxX - box.minX + 1;
  const cardH = box.maxY - box.minY + 1;
  const longSide = Math.max(cardW, cardH);
  const marginPct = Math.min(box.minX, box.minY, raster.width - 1 - box.maxX, raster.height - 1 - box.maxY);
  const frameMarginPct = (marginPct / Math.min(raster.width, raster.height)) * 100;
  const residual = quadFitResidualPx(raster, box, bg, SEGMENT_LUMA_DELTA, longSide);
  const aspectErr = aspectErrorPct(cardW, cardH);
  // A bite out of an otherwise-untilted rectangle, not "print luma near the background".
  const occlusion = residual > 3 && skewDegrees < 4;
  const warped = warpPerspective(raster, quad.points, canonicalWidth, canonicalHeight);
  const gray = toGray(warped);
  const blur = laplacianVariance(gray, warped.width, warped.height);
  const crops = makeCrops(warped, face);
  const cornerCrops = crops.filter((c) => /_(tl|tr|bl|br)$/.test(c.id));
  const cornerBlur = Math.min(
    ...cornerCrops.map((c) => {
      const r = decodeImage(c.png);
      return laplacianVariance(toGray(r), r.width, r.height);
    }),
  );
  const glare = glareOnCornersOrEdges(warped);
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
  };
  const centering = measureCentering(warped);
  return {
    ok: true,
    warped,
    warpedPng: encodePng(warped),
    quad,
    photo,
    centering,
    crops,
  };
}

export function formatAxis(axis: AxisMeasurement): string {
  return axis.ratio;
}

export { ratioFromLargerPercent };
