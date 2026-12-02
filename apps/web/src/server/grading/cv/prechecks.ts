/**
 * Deterministic CV pre-check measurements. Formulas match the
 * `measurement_definitions` on `cv_prechecks` (placeholder until the Grading
 * Lead's JSON lands). No ML. Same numbers on any port that follows those defs.
 */
import {
  emptyCvPrecheckMeasurements,
  type CvPrecheckMeasurements,
} from "@tencheck/shared";
import { lumaAt, toGray, type Raster } from "./image";

export type CardBBox = { minX: number; minY: number; maxX: number; maxY: number };

const INTERIOR_INSET = 0.1;
const PRINT_ENERGY_DELTA = 8;
const SPECULAR_LUMA = 242;
const SPECULAR_CHROMA = 28;
const RGB_MARGIN = 28;
const FFT_SIZE = 64;

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

function populationStd(sum: number, sum2: number, n: number): number {
  if (n < 2) return 0;
  const mean = sum / n;
  const v = sum2 / n - mean * mean;
  return v > 0 ? Math.sqrt(v) : 0;
}

function chromaOf(r: number, g: number, b: number): number {
  const dg = r - g;
  const db = g - b;
  return Math.hypot(dg, db);
}

function interiorStats(warped: Raster): {
  chroma_std: number;
  luma_std: number;
  print_energy: number;
} {
  const w = warped.width;
  const h = warped.height;
  const x0 = Math.floor(w * INTERIOR_INSET);
  const y0 = Math.floor(h * INTERIOR_INSET);
  const x1 = w - x0;
  const y1 = h - y0;
  const d = warped.data;
  let cSum = 0;
  let cSum2 = 0;
  let lSum = 0;
  let lSum2 = 0;
  let energyHits = 0;
  let n = 0;
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const o = (y * w + x) * 4;
      const r = d[o] ?? 0;
      const g = d[o + 1] ?? 0;
      const b = d[o + 2] ?? 0;
      const chroma = chromaOf(r, g, b);
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      cSum += chroma;
      cSum2 += chroma * chroma;
      lSum += luma;
      lSum2 += luma * luma;
      n += 1;
      if (x > x0 && x < x1 - 1 && y > y0 && y < y1 - 1) {
        let local = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            local += lumaAt(warped, x + dx, y + dy);
          }
        }
        if (Math.abs(luma - local / 9) > PRINT_ENERGY_DELTA) energyHits += 1;
      }
    }
  }
  return {
    chroma_std: populationStd(cSum, cSum2, n),
    luma_std: populationStd(lSum, lSum2, n),
    print_energy: n ? energyHits / n : 0,
  };
}

function channelDominant(r: number, g: number, b: number, which: "r" | "g" | "b"): boolean {
  if (which === "r") return r >= g + RGB_MARGIN && r >= b + RGB_MARGIN;
  if (which === "g") return g >= r + RGB_MARGIN && g >= b + RGB_MARGIN;
  return b >= r + RGB_MARGIN && b >= g + RGB_MARGIN;
}

function rgbAt(raster: Raster, x: number, y: number): [number, number, number] {
  const o = (y * raster.width + x) * 4;
  const d = raster.data;
  return [d[o] ?? 0, d[o + 1] ?? 0, d[o + 2] ?? 0];
}

function isRgbTriad(raster: Raster, x: number, y: number, period: number, reverse = false): boolean {
  const step = Math.max(1, Math.round(period / 3));
  const p0 = rgbAt(raster, x, y);
  const p1 = rgbAt(raster, x + step, y);
  const p2 = rgbAt(raster, x + 2 * step, y);
  if (reverse) {
    return channelDominant(...p0, "b") && channelDominant(...p1, "g") && channelDominant(...p2, "r");
  }
  return channelDominant(...p0, "r") && channelDominant(...p1, "g") && channelDominant(...p2, "b");
}

function subpixelStripeScore(warped: Raster): number {
  const w = warped.width;
  const h = warped.height;
  const x0 = Math.floor(w * INTERIOR_INSET);
  const y0 = Math.floor(h * INTERIOR_INSET);
  const x1 = w - x0;
  const y1 = h - y0;
  let best = 0;
  for (const period of [3, 4]) {
    let hits = 0;
    let n = 0;
    const span = Math.max(1, Math.round(period));
    for (let y = y0; y < y1; y += 2) {
      for (let x = x0; x < x1 - span * 2; x += span) {
        n += 1;
        if (isRgbTriad(warped, x, y, period) || isRgbTriad(warped, x, y, period, true)) hits += 1;
      }
    }
    if (n) best = Math.max(best, hits / n);
  }
  return best;
}

function fft1d(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]!;
      re[i] = re[j]!;
      re[j] = tr;
      const ti = im[i]!;
      im[i] = im[j]!;
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      const half = len >> 1;
      for (let j = 0; j < half; j++) {
        const ur = re[i + j]!;
        const ui = im[i + j]!;
        const vr = re[i + j + half]! * wRe - im[i + j + half]! * wIm;
        const vi = re[i + j + half]! * wIm + im[i + j + half]! * wRe;
        re[i + j] = ur + vr;
        im[i + j] = ui + vi;
        re[i + j + half] = ur - vr;
        im[i + j + half] = ui - vi;
        const nWRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nWRe;
      }
    }
  }
}

function downsampleGray(gray: Float64Array, srcW: number, srcH: number, dst: number): Float64Array {
  const out = new Float64Array(dst * dst);
  for (let y = 0; y < dst; y++) {
    const sy = Math.min(srcH - 1, Math.floor(((y + 0.5) * srcH) / dst));
    for (let x = 0; x < dst; x++) {
      const sx = Math.min(srcW - 1, Math.floor(((x + 0.5) * srcW) / dst));
      out[y * dst + x] = gray[sy * srcW + sx] ?? 0;
    }
  }
  return out;
}

function fftPeakRatio(warped: Raster): number {
  const w = warped.width;
  const h = warped.height;
  const x0 = Math.floor(w * INTERIOR_INSET);
  const y0 = Math.floor(h * INTERIOR_INSET);
  const iw = Math.max(8, w - 2 * x0);
  const ih = Math.max(8, h - 2 * y0);
  const grayFull = toGray(warped);
  const interior = new Float64Array(iw * ih);
  for (let y = 0; y < ih; y++) {
    for (let x = 0; x < iw; x++) {
      interior[y * iw + x] = grayFull[(y0 + y) * w + (x0 + x)] ?? 0;
    }
  }
  const n = FFT_SIZE;
  const small = downsampleGray(interior, iw, ih, n);
  const re = new Float64Array(n * n);
  const im = new Float64Array(n * n);
  re.set(small);
  const rowRe = new Float64Array(n);
  const rowIm = new Float64Array(n);
  for (let y = 0; y < n; y++) {
    rowRe.set(re.subarray(y * n, y * n + n));
    rowIm.fill(0);
    fft1d(rowRe, rowIm);
    re.set(rowRe, y * n);
    im.set(rowIm, y * n);
  }
  const colRe = new Float64Array(n);
  const colIm = new Float64Array(n);
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) {
      colRe[y] = re[y * n + x]!;
      colIm[y] = im[y * n + x]!;
    }
    fft1d(colRe, colIm);
    for (let y = 0; y < n; y++) {
      re[y * n + x] = colRe[y]!;
      im[y * n + x] = colIm[y]!;
    }
  }
  const mags: number[] = [];
  let peak = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (x <= 1 && y <= 1) continue;
      const mag = Math.hypot(re[y * n + x]!, im[y * n + x]!);
      mags.push(mag);
      if (mag > peak) peak = mag;
    }
  }
  if (!mags.length) return 0;
  mags.sort((a, b) => a - b);
  const median = mags[Math.floor(mags.length / 2)]!;
  if (median <= 1e-9) return peak > 0 ? 1e6 : 0;
  return peak / median;
}

function perimeterJump(raster: Raster, box: CardBBox, expand: number, inset: number): number {
  const w = raster.width;
  const h = raster.height;
  const x0 = Math.max(0, box.minX - expand);
  const y0 = Math.max(0, box.minY - expand);
  const x1 = Math.min(w - 1, box.maxX + expand);
  const y1 = Math.min(h - 1, box.maxY + expand);
  const ix0 = Math.max(0, box.minX - expand + inset);
  const iy0 = Math.max(0, box.minY - expand + inset);
  const ix1 = Math.min(w - 1, box.maxX + expand - inset);
  const iy1 = Math.min(h - 1, box.maxY + expand - inset);
  const samples: number[] = [];
  const push = (ox: number, oy: number, ix: number, iy: number) => {
    samples.push(Math.abs(lumaAt(raster, ox, oy) - lumaAt(raster, ix, iy)));
  };
  for (let x = x0; x <= x1; x += 2) {
    push(x, y0, x, iy0);
    push(x, y1, x, iy1);
  }
  for (let y = y0; y <= y1; y += 2) {
    push(x0, y, ix0, y);
    push(x1, y, ix1, y);
  }
  if (!samples.length) return 0;
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length * 0.75)] ?? 0;
}

function nestedOutlineScore(source: Raster, box: CardBBox): number {
  const maxExpand = Math.min(40, box.minX, box.minY, source.width - 1 - box.maxX, source.height - 1 - box.maxY);
  if (maxExpand < 8) return 0;
  let best = 0;
  for (let d = 6; d <= maxExpand; d += 2) {
    best = Math.max(best, perimeterJump(source, box, d, 3) / 255);
  }
  return clamp01(best);
}

function specularRingScore(source: Raster, box: CardBBox): number {
  const bw = box.maxX - box.minX + 1;
  const bh = box.maxY - box.minY + 1;
  const innerRim = Math.max(4, Math.round(Math.min(bw, bh) * 0.05));
  const maxExpand = Math.min(40, box.minX, box.minY, source.width - 1 - box.maxX, source.height - 1 - box.maxY);
  const w = source.width;
  const d = source.data;
  const sides = { top: 0, bottom: 0, left: 0, right: 0, nTop: 0, nBottom: 0, nLeft: 0, nRight: 0 };
  const consider = (x: number, y: number, side: "top" | "bottom" | "left" | "right") => {
    if (x < 0 || y < 0 || x >= w || y >= source.height) return;
    const o = (y * w + x) * 4;
    const r = d[o] ?? 0;
    const g = d[o + 1] ?? 0;
    const b = d[o + 2] ?? 0;
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    const chroma = chromaOf(r, g, b);
    if (side === "top") sides.nTop += 1;
    else if (side === "bottom") sides.nBottom += 1;
    else if (side === "left") sides.nLeft += 1;
    else sides.nRight += 1;
    if (luma >= SPECULAR_LUMA && chroma <= SPECULAR_CHROMA) {
      if (side === "top") sides.top += 1;
      else if (side === "bottom") sides.bottom += 1;
      else if (side === "left") sides.left += 1;
      else sides.right += 1;
    }
  };
  for (let y = Math.max(0, box.minY - maxExpand); y < box.minY + innerRim; y++) {
    for (let x = Math.max(0, box.minX - 4); x <= Math.min(w - 1, box.maxX + 4); x++) consider(x, y, "top");
  }
  for (let y = box.maxY - innerRim + 1; y <= Math.min(source.height - 1, box.maxY + maxExpand); y++) {
    for (let x = Math.max(0, box.minX - 4); x <= Math.min(w - 1, box.maxX + 4); x++) consider(x, y, "bottom");
  }
  for (let x = Math.max(0, box.minX - maxExpand); x < box.minX + innerRim; x++) {
    for (let y = Math.max(0, box.minY - 4); y <= Math.min(source.height - 1, box.maxY + 4); y++) consider(x, y, "left");
  }
  for (let x = box.maxX - innerRim + 1; x <= Math.min(w - 1, box.maxX + maxExpand); x++) {
    for (let y = Math.max(0, box.minY - 4); y <= Math.min(source.height - 1, box.maxY + 4); y++) consider(x, y, "right");
  }
  const lit = [sides.top, sides.bottom, sides.left, sides.right].filter((c) => c > 4).length;
  const total = sides.nTop + sides.nBottom + sides.nLeft + sides.nRight;
  const hits = sides.top + sides.bottom + sides.left + sides.right;
  if (lit < 3 || !total) return 0;
  return clamp01((hits / total) * 8);
}

export function measureCvPrechecks(warped: Raster, source: Raster, box: CardBBox): CvPrecheckMeasurements {
  const { chroma_std, luma_std, print_energy } = interiorStats(warped);
  const card_like_score = clamp01((chroma_std / 40 + luma_std / 40 + print_energy) / 3);
  const subpixel_stripe_score = subpixelStripeScore(warped);
  const fft_peak_ratio = fftPeakRatio(warped);
  // Luma-periodic print (hatch, etched foil) must not count as a screen.
  const screen_score = subpixel_stripe_score;
  const nested_outline_score = nestedOutlineScore(source, box);
  const specular_ring_score = specularRingScore(source, box);
  const holder_score = Math.max(nested_outline_score, specular_ring_score);
  return {
    chroma_std,
    luma_std,
    print_energy,
    card_like_score,
    fft_peak_ratio,
    subpixel_stripe_score,
    screen_score,
    nested_outline_score,
    specular_ring_score,
    holder_score,
  };
}

export { emptyCvPrecheckMeasurements };
