/**
 * Port of grading-eval/rules/precheck_reference.py.
 * Web and a later mobile port must compute identical numbers.
 */
import {
  FAIL_CLOSED_CARD_LIKE,
  FAIL_CLOSED_HOLDER,
  FAIL_CLOSED_SCREEN,
  cvPrechecks,
  type PrecheckCardLike,
  type PrecheckHolderPlastic,
  type PrecheckScreenMoire,
} from "@tencheck/shared";
import type { Raster } from "./image";

export const LONG_EDGE_PX = 512;
export const LUMA_WEIGHTS = [0.299, 0.587, 0.114] as const;
export const CARD_MM = [63.5, 88.9] as const;
export const TARGET_ASPECT = CARD_MM[0] / CARD_MM[1];
export const INTERIOR_INSET_FRAC = 0.05;
export const MOIRE_R_LOW = 16.0;
export const MOIRE_R_HIGH_FRAC = 0.9;
export const MOIRE_MIN_ANGLE_DEG = 60.0;
export const MOIRE_MAX_ANGLE_DEG = 120.0;
export const HOLDER_SCALE_LONG_PX = 512;
export const HOLDER_N_SAMPLES = 16;
export const HOLDER_CORNER_INSET = 0.12;
export const HOLDER_MIN_SAMPLE_FRAC = 0.5;
export const HOLDER_OUTER_OFFSET_STD_PX = 1.5;
export const HOLDER_BAND_EDGE_TRIM_FRAC = 0.15;
/** Walk this fraction of the side past each outer-segment end looking for the photo frame. */
export const HOLDER_FRAME_WALK_FRAC = 0.3;
/** Continuing outer-edge samples (luma step >= peak_grad_min) needed to call the line a real edge. */
export const HOLDER_FRAME_EDGE_FRAC = 0.5;
export const HOLDER_FRAME_STEP_PX = 2;
/** Consecutive non-edge samples that mean the rim turned or ended (a holder corner). */
export const HOLDER_FRAME_END_RUN = 3;
/** How far to look inward from a frame-hit for a perpendicular holder rim. */
export const HOLDER_FRAME_CORNER_PX = 16;
export const ROUND_ASPECT = 4;
export const ROUND_SCORE = 6;

export type HolderMeasurementParams = {
  inner_peak_abs_frac: number;
  gap_frac_min: number;
  gap_frac_max: number;
  gap_std_max_frac: number;
  min_sides: number;
  band_print_energy_max: number;
  band_colorfulness_max: number;
  peak_grad_min: number;
};

export const DEFAULT_HOLDER_PARAMS: HolderMeasurementParams = {
  inner_peak_abs_frac: 0.01,
  gap_frac_min: 0.018,
  gap_frac_max: 0.25,
  gap_std_max_frac: 0.04,
  min_sides: 3,
  band_print_energy_max: 12.0,
  band_colorfulness_max: 15.0,
  peak_grad_min: 4.0,
};

/** Read holder measurement numbers from grade-rules.json `cv_prechecks.checks[holder_plastic].threshold`. */
export function holderMeasurementParams(): HolderMeasurementParams {
  const params = { ...DEFAULT_HOLDER_PARAMS };
  try {
    const check = cvPrechecks().checks.find((c) => c.id === "holder_plastic");
    const t = check?.threshold;
    if (t && typeof t === "object") {
      const rec = t as Record<string, number>;
      for (const key of Object.keys(params) as Array<keyof HolderMeasurementParams>) {
        if (rec[key] != null && Number.isFinite(Number(rec[key]))) {
          params[key] = key === "min_sides" ? Math.trunc(Number(rec[key])) : Number(rec[key]);
        }
      }
    }
  } catch {
    /* keep defaults */
  }
  return params;
}

export type RgbF64 = {
  h: number;
  w: number;
  /** Row-major HxWx3 float64 in 0–255 sRGB. */
  data: Float64Array;
};

export type QuadPoint = [number, number];

export function rgbFromNested(arr: number[][][]): RgbF64 {
  const h = arr.length;
  const w = arr[0]?.length ?? 0;
  const data = new Float64Array(h * w * 3);
  for (let y = 0; y < h; y++) {
    const row = arr[y]!;
    for (let x = 0; x < w; x++) {
      const px = row[x]!;
      const o = (y * w + x) * 3;
      data[o] = px[0] ?? 0;
      data[o + 1] = px[1] ?? 0;
      data[o + 2] = px[2] ?? 0;
    }
  }
  return { h, w, data };
}

export function rgbFromRaster(raster: Raster): RgbF64 {
  const { width: w, height: h, data: src } = raster;
  const data = new Float64Array(h * w * 3);
  for (let i = 0; i < h * w; i++) {
    const s = i * 4;
    const d = i * 3;
    data[d] = src[s] ?? 0;
    data[d + 1] = src[s + 1] ?? 0;
    data[d + 2] = src[s + 2] ?? 0;
  }
  return { h, w, data };
}

export function luma(rgb: RgbF64): Float64Array {
  const n = rgb.h * rgb.w;
  const out = new Float64Array(n);
  const [wr, wg, wb] = LUMA_WEIGHTS;
  const d = rgb.data;
  for (let i = 0; i < n; i++) {
    const o = i * 3;
    out[i] = wr * (d[o] ?? 0) + wg * (d[o + 1] ?? 0) + wb * (d[o + 2] ?? 0);
  }
  return out;
}

function samplePrefix(c: Float64Array, a: Float64Array, n: number, rest: number, x: number, r: number): number {
  const xx = x < 0 ? 0 : x > n ? n : x;
  const i = Math.floor(xx);
  const f = xx - i;
  const base = c[i * rest + r] ?? 0;
  const extra = i < n ? f : 0;
  const ic = i < n ? i : Math.max(n - 1, 0);
  return base + extra * (a[ic * rest + r] ?? 0);
}

/** Area-average resize along axis 0 of a packed [n, rest] float64 buffer. */
export function resize1d(a: Float64Array, n: number, rest: number, nOut: number): Float64Array {
  if (nOut === n) return new Float64Array(a);
  const c = new Float64Array((n + 1) * rest);
  for (let i = 0; i < n; i++) {
    const src = i * rest;
    const dst = (i + 1) * rest;
    for (let r = 0; r < rest; r++) c[dst + r] = (c[src + r] ?? 0) + (a[src + r] ?? 0);
  }
  const out = new Float64Array(nOut * rest);
  const scale = n / nOut;
  for (let k = 0; k < nOut; k++) {
    const left = k * scale;
    const right = (k + 1) * scale;
    const width = right - left;
    const denom = width > 1e-12 ? width : 1e-12;
    for (let r = 0; r < rest; r++) {
      const rv = samplePrefix(c, a, n, rest, right, r) - samplePrefix(c, a, n, rest, left, r);
      out[k * rest + r] = rv / denom;
    }
  }
  return out;
}

export function resizeArea(rgb: RgbF64, outW: number, outH: number): RgbF64 {
  const { h, w, data } = rgb;
  if (outW === w && outH === h) return { h, w, data: new Float64Array(data) };
  // Width first: move axis 1 (w) to 0 → [w, h, 3]
  const moved = new Float64Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const s = (y * w + x) * 3;
      const d = (x * h + y) * 3;
      moved[d] = data[s] ?? 0;
      moved[d + 1] = data[s + 1] ?? 0;
      moved[d + 2] = data[s + 2] ?? 0;
    }
  }
  const resizedW = resize1d(moved, w, h * 3, outW);
  // back to [h, outW, 3]
  const tmp = new Float64Array(h * outW * 3);
  for (let x = 0; x < outW; x++) {
    for (let y = 0; y < h; y++) {
      const s = (x * h + y) * 3;
      const d = (y * outW + x) * 3;
      tmp[d] = resizedW[s] ?? 0;
      tmp[d + 1] = resizedW[s + 1] ?? 0;
      tmp[d + 2] = resizedW[s + 2] ?? 0;
    }
  }
  const resizedH = resize1d(tmp, h, outW * 3, outH);
  return { h: outH, w: outW, data: resizedH };
}

export function resizeLongEdge(rgb: RgbF64, longEdge = LONG_EDGE_PX): RgbF64 {
  const { h, w } = rgb;
  const long = Math.max(h, w);
  const short = Math.min(h, w);
  let outH: number;
  let outW: number;
  if (h >= w) {
    outH = longEdge;
    outW = long ? Math.max(1, Math.round(longEdge * short / long)) : 1;
  } else {
    outW = longEdge;
    outH = long ? Math.max(1, Math.round(longEdge * short / long)) : 1;
  }
  return resizeArea(rgb, outW, outH);
}

function insetViewRgb(rgb: RgbF64, frac = INTERIOR_INSET_FRAC): RgbF64 {
  const { h, w, data } = rgb;
  const y0 = Math.min(Math.trunc(h * frac), Math.max(Math.floor(h / 2) - 1, 0));
  const x0 = Math.min(Math.trunc(w * frac), Math.max(Math.floor(w / 2) - 1, 0));
  const y1 = Math.max(h - y0, y0 + 1);
  const x1 = Math.max(w - x0, x0 + 1);
  const nh = y1 - y0;
  const nw = x1 - x0;
  const out = new Float64Array(nh * nw * 3);
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      const s = ((y0 + y) * w + (x0 + x)) * 3;
      const d = (y * nw + x) * 3;
      out[d] = data[s] ?? 0;
      out[d + 1] = data[s + 1] ?? 0;
      out[d + 2] = data[s + 2] ?? 0;
    }
  }
  return { h: nh, w: nw, data: out };
}

function insetViewGray(g: Float64Array, h: number, w: number, frac = INTERIOR_INSET_FRAC): { data: Float64Array; h: number; w: number } {
  const y0 = Math.min(Math.trunc(h * frac), Math.max(Math.floor(h / 2) - 1, 0));
  const x0 = Math.min(Math.trunc(w * frac), Math.max(Math.floor(w / 2) - 1, 0));
  const y1 = Math.max(h - y0, y0 + 1);
  const x1 = Math.max(w - x0, x0 + 1);
  const nh = y1 - y0;
  const nw = x1 - x0;
  const out = new Float64Array(nh * nw);
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      out[y * nw + x] = g[(y0 + y) * w + (x0 + x)] ?? 0;
    }
  }
  return { data: out, h: nh, w: nw };
}

export function aspectErrorPct(quadWidth: number, quadHeight: number): number {
  const short = Math.min(quadWidth, quadHeight);
  const long = Math.max(quadWidth, quadHeight, 1.0);
  const aspect = short / long;
  return (Math.abs(aspect - TARGET_ASPECT) / TARGET_ASPECT) * 100.0;
}

export function printEnergy(cardRegion: RgbF64, insetFrac = INTERIOR_INSET_FRAC): number {
  const resized = resizeLongEdge(cardRegion);
  const g = luma(resized);
  const interior = insetViewGray(g, resized.h, resized.w, insetFrac);
  if (interior.h < 3 || interior.w < 3) return 0;
  const { data: k, h, w } = interior;
  let sum = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const c = k[y * w + x] ?? 0;
      const lap =
        (k[y * w + (x - 1)] ?? 0) +
        (k[y * w + (x + 1)] ?? 0) +
        (k[(y - 1) * w + x] ?? 0) +
        (k[(y + 1) * w + x] ?? 0) -
        4 * c;
      sum += Math.abs(lap);
      n += 1;
    }
  }
  return n ? sum / n : 0;
}

function popMeanVar(xs: Float64Array): { mean: number; v: number } {
  const n = xs.length;
  if (!n) return { mean: 0, v: 0 };
  let s = 0;
  let s2 = 0;
  for (let i = 0; i < n; i++) {
    const x = xs[i] ?? 0;
    s += x;
    s2 += x * x;
  }
  const mean = s / n;
  const v = s2 / n - mean * mean;
  return { mean, v: v > 0 ? v : 0 };
}

export function colorfulness(cardRegion: RgbF64, insetFrac = INTERIOR_INSET_FRAC): number {
  const im = insetViewRgb(resizeLongEdge(cardRegion), insetFrac);
  if (!im.data.length) return 0;
  const n = im.h * im.w;
  const rg = new Float64Array(n);
  const yb = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 3;
    const r = im.data[o] ?? 0;
    const g = im.data[o + 1] ?? 0;
    const b = im.data[o + 2] ?? 0;
    rg[i] = r - g;
    yb[i] = 0.5 * (r + g) - b;
  }
  const a = popMeanVar(rg);
  const b = popMeanVar(yb);
  return Math.sqrt(a.v + b.v) + 0.3 * Math.sqrt(a.mean * a.mean + b.mean * b.mean);
}

export function measureCardLike(
  cardRegion: RgbF64 | null,
  quadWidth: number | null,
  quadHeight: number | null,
  quadDetected: boolean,
): PrecheckCardLike {
  if (!quadDetected || !cardRegion || quadWidth == null || quadHeight == null) {
    return { ...FAIL_CLOSED_CARD_LIKE };
  }
  return {
    quad_detected: true,
    aspect_error_pct: roundTo(aspectErrorPct(quadWidth, quadHeight), ROUND_ASPECT),
    print_energy: roundTo(printEnergy(cardRegion), ROUND_SCORE),
    colorfulness: roundTo(colorfulness(cardRegion), ROUND_SCORE),
  };
}

export function hann(n: number): Float64Array {
  const out = new Float64Array(n);
  if (n <= 1) {
    if (n === 1) out[0] = 1;
    return out;
  }
  for (let i = 0; i < n; i++) out[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
  return out;
}

function roundTo(n: number, places: number): number {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

function fftRadix2(re: Float64Array, im: Float64Array): void {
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
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j]!;
        const uIm = im[i + j]!;
        const vr = re[i + j + half]!;
        const vi = im[i + j + half]!;
        const vRe = vr * wRe - vi * wIm;
        const vIm = vr * wIm + vi * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nWRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nWRe;
      }
    }
  }
}

function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

type BluesteinKernel = {
  m: number;
  chirpRe: Float64Array;
  chirpIm: Float64Array;
  bHatRe: Float64Array;
  bHatIm: Float64Array;
};

/** Chirp + FFT(b) depend only on n. Reuse so fft2 is ~1.5× faster without changing values. */
const BLUESTEIN_KERNELS = new Map<number, BluesteinKernel>();

function bluesteinKernel(n: number): BluesteinKernel {
  const hit = BLUESTEIN_KERNELS.get(n);
  if (hit) return hit;
  const m = nextPow2(2 * n - 1);
  const chirpRe = new Float64Array(n);
  const chirpIm = new Float64Array(n);
  const bRe = new Float64Array(m);
  const bIm = new Float64Array(m);
  for (let i = 0; i < n; i++) {
    const angle = (Math.PI * i * i) / n;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    chirpRe[i] = c;
    chirpIm[i] = s;
    bRe[i] = c;
    bIm[i] = s;
  }
  for (let i = 1; i < n; i++) {
    bRe[m - i] = chirpRe[i]!;
    bIm[m - i] = chirpIm[i]!;
  }
  fftRadix2(bRe, bIm);
  const kernel = { m, chirpRe, chirpIm, bHatRe: bRe, bHatIm: bIm };
  BLUESTEIN_KERNELS.set(n, kernel);
  return kernel;
}

function fftBluestein(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  const { m, chirpRe, chirpIm, bHatRe, bHatIm } = bluesteinKernel(n);
  const aRe = new Float64Array(m);
  const aIm = new Float64Array(m);
  for (let i = 0; i < n; i++) {
    const c = chirpRe[i]!;
    const s = chirpIm[i]!;
    const xr = re[i]!;
    const xi = im[i]!;
    aRe[i] = xr * c + xi * s;
    aIm[i] = xi * c - xr * s;
  }
  fftRadix2(aRe, aIm);
  for (let i = 0; i < m; i++) {
    const ar = aRe[i]!;
    const ai = aIm[i]!;
    const br = bHatRe[i]!;
    const bi = bHatIm[i]!;
    aRe[i] = ar * br - ai * bi;
    aIm[i] = ar * bi + ai * br;
  }
  for (let i = 0; i < m; i++) aIm[i] = -(aIm[i] ?? 0);
  fftRadix2(aRe, aIm);
  for (let i = 0; i < m; i++) {
    aRe[i] = (aRe[i] ?? 0) / m;
    aIm[i] = -(aIm[i] ?? 0) / m;
  }
  for (let i = 0; i < n; i++) {
    const c = chirpRe[i]!;
    const s = chirpIm[i]!;
    re[i] = (aRe[i] ?? 0) * c + (aIm[i] ?? 0) * s;
    im[i] = (aIm[i] ?? 0) * c - (aRe[i] ?? 0) * s;
  }
}

export function fft1d(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  if (n <= 1) return;
  if ((n & (n - 1)) === 0) {
    fftRadix2(re, im);
    return;
  }
  fftBluestein(re, im);
}

/** Unnormalized numpy.fft.fft2 (last axis first) + fftshift, magnitude. */
export function fft2ShiftMag(gray: Float64Array, h: number, w: number): Float64Array {
  const re = new Float64Array(h * w);
  const im = new Float64Array(h * w);
  re.set(gray);
  const rowRe = new Float64Array(w);
  const rowIm = new Float64Array(w);
  for (let y = 0; y < h; y++) {
    const off = y * w;
    rowRe.set(re.subarray(off, off + w));
    rowIm.set(im.subarray(off, off + w));
    fft1d(rowRe, rowIm);
    re.set(rowRe, off);
    im.set(rowIm, off);
  }
  const colRe = new Float64Array(h);
  const colIm = new Float64Array(h);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      colRe[y] = re[y * w + x] ?? 0;
      colIm[y] = im[y * w + x] ?? 0;
    }
    fft1d(colRe, colIm);
    for (let y = 0; y < h; y++) {
      re[y * w + x] = colRe[y] ?? 0;
      im[y * w + x] = colIm[y] ?? 0;
    }
  }
  const mag = new Float64Array(h * w);
  const cy = Math.floor(h / 2);
  const cx = Math.floor(w / 2);
  for (let y = 0; y < h; y++) {
    const sy = (y + cy) % h;
    for (let x = 0; x < w; x++) {
      const sx = (x + cx) % w;
      const rr = re[y * w + x] ?? 0;
      const ii = im[y * w + x] ?? 0;
      mag[sy * w + sx] = Math.hypot(rr, ii);
    }
  }
  return mag;
}

export function gridScore(cardRegion: RgbF64): number {
  const resized = resizeLongEdge(cardRegion);
  const g = luma(resized);
  const { h, w } = resized;
  const n = h * w;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += g[i] ?? 0;
  mean /= Math.max(n, 1);
  const wy = hann(h);
  const wx = hann(w);
  const windowed = new Float64Array(n);
  for (let y = 0; y < h; y++) {
    const hy = wy[y] ?? 0;
    for (let x = 0; x < w; x++) {
      windowed[y * w + x] = ((g[y * w + x] ?? 0) - mean) * hy * (wx[x] ?? 0);
    }
  }
  const mag = fft2ShiftMag(windowed, h, w);
  const cy = Math.floor(h / 2);
  const cx = Math.floor(w / 2);
  const rHigh = MOIRE_R_HIGH_FRAC * (Math.min(h, w) / 2);
  const mask = new Uint8Array(n);
  let energy = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const r = Math.hypot(y - cy, x - cx);
      const annulus = r >= MOIRE_R_LOW && r <= rHigh;
      const half = x > cx || (x === cx && y > cy);
      if (annulus && half) {
        mask[y * w + x] = 1;
        energy += mag[y * w + x] ?? 0;
      }
    }
  }
  if (energy <= 0) return 0;
  type Peak = { v: number; ang: number; y: number; x: number };
  const peaks: Peak[] = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (!mask[y * w + x]) continue;
      const v = mag[y * w + x] ?? 0;
      let mx = v;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nv = mag[(y + dy) * w + (x + dx)] ?? 0;
          if (nv > mx) mx = nv;
        }
      }
      if (v >= mx) {
        peaks.push({ v, ang: Math.atan2(y - cy, x - cx), y, x });
      }
    }
  }
  peaks.sort((a, b) => {
    if (b.v !== a.v) return b.v - a.v;
    if (b.ang !== a.ang) return b.ang - a.ang;
    if (b.y !== a.y) return b.y - a.y;
    return b.x - a.x;
  });
  if (!peaks.length) return 0;
    const p1 = peaks[0]!;
  let p2: Peak | null = null;
  for (let i = 1; i < peaks.length; i++) {
    const p = peaks[i]!;
    // Python: abs(((ang - a1) + pi) % (2pi) - pi). JS % is signed.
    const twoPi = 2 * Math.PI;
    const wrapped = ((((p.ang - p1.ang) + Math.PI) % twoPi) + twoPi) % twoPi - Math.PI;
    const deg = Math.abs(wrapped) * (180 / Math.PI);
    if (deg >= MOIRE_MIN_ANGLE_DEG && deg <= MOIRE_MAX_ANGLE_DEG) {
      p2 = p;
      break;
    }
  }
  if (!p2) return 0;
  const acc = new Uint8Array(n);
  for (const p of [p1, p2]) {
    for (let y = Math.max(0, p.y - 1); y < Math.min(h, p.y + 2); y++) {
      for (let x = Math.max(0, p.x - 1); x < Math.min(w, p.x + 2); x++) {
        acc[y * w + x] = 1;
      }
    }
  }
  let num = 0;
  for (let i = 0; i < n; i++) {
    if (acc[i] && mask[i]) num += mag[i] ?? 0;
  }
  return num / energy;
}

export function measureScreenMoire(cardRegion: RgbF64 | null): PrecheckScreenMoire {
  if (!cardRegion) return { ...FAIL_CLOSED_SCREEN };
  return { grid_score: roundTo(gridScore(cardRegion), ROUND_SCORE) };
}

function hypot(dx: number, dy: number): number {
  return Math.hypot(dx, dy);
}

function unit(vx: number, vy: number): [number, number] {
  const n = hypot(vx, vy);
  if (n < 1e-9) return [0, 0];
  return [vx / n, vy / n];
}

function bilinear(gray: Float64Array, h: number, w: number, x: number, y: number): number {
  if (h < 2 || w < 2) return gray[0] ?? 0;
  const xx = Math.min(Math.max(x, 0), w - 1.0000001);
  const yy = Math.min(Math.max(y, 0), h - 1.0000001);
  const x0 = Math.floor(xx);
  const y0 = Math.floor(yy);
  const x1 = Math.min(x0 + 1, w - 1);
  const y1 = Math.min(y0 + 1, h - 1);
  const dx = xx - x0;
  const dy = yy - y0;
  const w00 = (1 - dx) * (1 - dy);
  const w10 = dx * (1 - dy);
  const w01 = (1 - dx) * dy;
  const w11 = dx * dy;
  return (
    (gray[y0 * w + x0] ?? 0) * w00 +
    (gray[y0 * w + x1] ?? 0) * w10 +
    (gray[y1 * w + x0] ?? 0) * w01 +
    (gray[y1 * w + x1] ?? 0) * w11
  );
}

function bilinearRgb(rgb: RgbF64, x: number, y: number): [number, number, number] {
  const { h, w, data } = rgb;
  if (h < 2 || w < 2) {
    return [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0];
  }
  const xx = Math.min(Math.max(x, 0), w - 1.0000001);
  const yy = Math.min(Math.max(y, 0), h - 1.0000001);
  const x0 = Math.floor(xx);
  const y0 = Math.floor(yy);
  const x1 = Math.min(x0 + 1, w - 1);
  const y1 = Math.min(y0 + 1, h - 1);
  const dx = xx - x0;
  const dy = yy - y0;
  const w00 = (1 - dx) * (1 - dy);
  const w10 = dx * (1 - dy);
  const w01 = (1 - dx) * dy;
  const w11 = dx * dy;
  const o00 = (y0 * w + x0) * 3;
  const o10 = (y0 * w + x1) * 3;
  const o01 = (y1 * w + x0) * 3;
  const o11 = (y1 * w + x1) * 3;
  return [
    (data[o00] ?? 0) * w00 + (data[o10] ?? 0) * w10 + (data[o01] ?? 0) * w01 + (data[o11] ?? 0) * w11,
    (data[o00 + 1] ?? 0) * w00 + (data[o10 + 1] ?? 0) * w10 + (data[o01 + 1] ?? 0) * w01 + (data[o11 + 1] ?? 0) * w11,
    (data[o00 + 2] ?? 0) * w00 + (data[o10 + 2] ?? 0) * w10 + (data[o01 + 2] ?? 0) * w01 + (data[o11 + 2] ?? 0) * w11,
  ];
}

function hsvVS(rgb: RgbF64): { v: Float64Array; s: Float64Array } {
  const n = rgb.h * rgb.w;
  const v = new Float64Array(n);
  const s = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 3;
    const r = rgb.data[o] ?? 0;
    const g = rgb.data[o + 1] ?? 0;
    const b = rgb.data[o + 2] ?? 0;
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    v[i] = mx;
    s[i] = mx === 0 ? 0 : ((mx - mn) / Math.max(mx, 1e-12)) * 100;
  }
  return { v, s };
}

function sideLength(a: QuadPoint, b: QuadPoint): number {
  return hypot(b[0] - a[0], b[1] - a[1]);
}

function quadSides(quad: QuadPoint[]): Array<[QuadPoint, QuadPoint]> {
  if (quad.length !== 4) throw new Error("fitted quad must have 4 points (TL, TR, BR, BL)");
  return [0, 1, 2, 3].map((i) => [quad[i]!, quad[(i + 1) % 4]!] as [QuadPoint, QuadPoint]);
}

function outwardNormal(a: QuadPoint, b: QuadPoint, centroid: QuadPoint): [number, number] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  let [nx, ny] = unit(dy, -dx);
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  if ((mx - centroid[0]) * nx + (my - centroid[1]) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  return [nx, ny];
}

function scalePhotoToQuad(rgb: RgbF64, quad: QuadPoint[]): { scaled: RgbF64; quad: QuadPoint[]; minSide: number } {
  const sides = [0, 1, 2, 3].map((i) => sideLength(quad[i]!, quad[(i + 1) % 4]!));
  const long = Math.max(...sides, 1);
  const scale = HOLDER_SCALE_LONG_PX / Math.max(long, 1e-9);
  const outW = Math.max(1, Math.round(rgb.w * scale));
  const outH = Math.max(1, Math.round(rgb.h * scale));
  const scaled = resizeArea(rgb, outW, outH);
  const sx = outW / rgb.w;
  const sy = outH / rgb.h;
  const q2: QuadPoint[] = quad.map(([x, y]) => [x * sx, y * sy]);
  const minSide = Math.min(...[0, 1, 2, 3].map((i) => sideLength(q2[i]!, q2[(i + 1) % 4]!)));
  return { scaled, quad: q2, minSide };
}

function profile(
  gray: Float64Array,
  h: number,
  w: number,
  x: number,
  y: number,
  nx: number,
  ny: number,
  t0: number,
  t1: number,
): { ts: Float64Array; vals: Float64Array } {
  if (t1 <= t0) return { ts: new Float64Array(0), vals: new Float64Array(0) };
  const n = Math.floor(t1 - t0) + 1;
  const ts = new Float64Array(n);
  const vals = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = t0 + i;
    ts[i] = t;
    vals[i] = bilinear(gray, h, w, x + nx * t, y + ny * t);
  }
  return { ts, vals };
}

function gradPeaks(ts: Float64Array, vals: Float64Array, minGrad: number): Array<[number, number]> {
  if (vals.length < 3) return [];
  const g: number[] = [];
  const tg: number[] = [];
  for (let i = 0; i < vals.length - 1; i++) {
    g.push(Math.abs((vals[i + 1] ?? 0) - (vals[i] ?? 0)));
    tg.push(0.5 * ((ts[i] ?? 0) + (ts[i + 1] ?? 0)));
  }
  const out: Array<[number, number]> = [];
  for (let i = 1; i < g.length - 1; i++) {
    if ((g[i] ?? 0) >= (g[i - 1] ?? 0) && (g[i] ?? 0) >= (g[i + 1] ?? 0) && (g[i] ?? 0) >= minGrad) {
      out.push([tg[i] ?? 0, g[i] ?? 0]);
    }
  }
  out.sort((a, b) => b[1] - a[1]);
  return out;
}

function popStd(xs: number[]): number {
  if (!xs.length) return Number.NaN;
  let s = 0;
  let s2 = 0;
  for (const x of xs) {
    s += x;
    s2 += x * x;
  }
  const mean = s / xs.length;
  const v = s2 / xs.length - mean * mean;
  return Math.sqrt(v > 0 ? v : 0);
}

function median(xs: number[]): number {
  if (!xs.length) return Number.NaN;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  if (s.length % 2) return s[mid]!;
  return ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
}

function colorfulnessRaw(rgb: RgbF64): number {
  if (!rgb.data.length) return 0;
  const n = rgb.h * rgb.w;
  const rg = new Float64Array(n);
  const yb = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 3;
    const r = rgb.data[o] ?? 0;
    const g = rgb.data[o + 1] ?? 0;
    const b = rgb.data[o + 2] ?? 0;
    rg[i] = r - g;
    yb[i] = 0.5 * (r + g) - b;
  }
  const a = popMeanVar(rg);
  const c = popMeanVar(yb);
  return Math.sqrt(a.v + c.v) + 0.3 * Math.sqrt(a.mean * a.mean + c.mean * c.mean);
}

function laplacianEnergyMedian(rgb: RgbF64): number {
  if (!rgb.data.length) return 0;
  const g = luma(rgb);
  const { h, w } = rgb;
  if (h < 3 || w < 3) return 0;
  const abs: number[] = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const c = g[y * w + x] ?? 0;
      const lap =
        (g[y * w + (x - 1)] ?? 0) +
        (g[y * w + (x + 1)] ?? 0) +
        (g[(y - 1) * w + x] ?? 0) +
        (g[(y + 1) * w + x] ?? 0) -
        4 * c;
      abs.push(Math.abs(lap));
    }
  }
  return abs.length ? median(abs) : 0;
}

function unwrapBand(
  rgb: RgbF64,
  a: QuadPoint,
  b: QuadPoint,
  nx: number,
  ny: number,
  t0: number,
  t1: number,
  inset = HOLDER_CORNER_INSET,
): RgbF64 {
  if (t1 <= t0) return { h: 0, w: 0, data: new Float64Array(0) };
  const length = sideLength(a, b);
  const nAlong = Math.max(8, Math.round(length * (1 - 2 * inset)));
  const nAcross = Math.max(3, Math.round(t1 - t0));
  const data = new Float64Array(nAcross * nAlong * 3);
  for (let i = 0; i < nAlong; i++) {
    const t = inset + (1 - 2 * inset) * (i + 0.5) / nAlong;
    const x = a[0] + (b[0] - a[0]) * t;
    const y = a[1] + (b[1] - a[1]) * t;
    for (let j = 0; j < nAcross; j++) {
      const u = t0 + ((j + 0.5) / nAcross) * (t1 - t0);
      const [r, g, bl] = bilinearRgb(rgb, x + nx * u, y + ny * u);
      const o = (j * nAlong + i) * 3;
      data[o] = r;
      data[o + 1] = g;
      data[o + 2] = bl;
    }
  }
  return { h: nAcross, w: nAlong, data };
}

function bandIsClearPlastic(
  rgb: RgbF64,
  a: QuadPoint,
  b: QuadPoint,
  nx: number,
  ny: number,
  outerT: number,
  params: HolderMeasurementParams,
): boolean {
  const trim = HOLDER_BAND_EDGE_TRIM_FRAC * outerT;
  let t0 = trim;
  let t1 = outerT - trim;
  if (t1 - t0 < 2) {
    t0 = 0.25 * outerT;
    t1 = 0.75 * outerT;
  }
  const patch = unwrapBand(rgb, a, b, nx, ny, t0, t1);
  const energy = laplacianEnergyMedian(patch);
  const chroma = colorfulnessRaw(patch);
  return energy <= params.band_print_energy_max && chroma <= params.band_colorfulness_max;
}

function sidesUniformEnough(gaps: number[], minSides: number, stdMax: number): boolean {
  if (gaps.length < minSides) return false;
  let vals = [...gaps].sort((x, y) => x - y);
  if (vals.length >= minSides + 1) vals = vals.slice(0, -1);
  if (vals.length < minSides) return false;
  return popStd(vals) <= stdMax;
}

function sampleHitsFrame(x: number, y: number, h: number, w: number): boolean {
  return x < 1 || y < 1 || x >= w - 1 || y >= h - 1;
}

function alongEdge(
  gray: Float64Array,
  h: number,
  w: number,
  x: number,
  y: number,
  nx: number,
  ny: number,
  peakGradMin: number,
): boolean {
  const inner = bilinear(gray, h, w, x - nx * 2, y - ny * 2);
  const outer = bilinear(gray, h, w, x + nx * 2, y + ny * 2);
  return Math.abs(inner - outer) >= peakGradMin;
}

/** Perpendicular rim inward from a frame-hit: the adjacent wall of a holder that sits on the frame. */
function perpHolderCorner(
  gray: Float64Array,
  h: number,
  w: number,
  x: number,
  y: number,
  nx: number,
  ny: number,
  dx: number,
  dy: number,
  peakGradMin: number,
): boolean {
  let hits = 0;
  let n = 0;
  for (let s = HOLDER_FRAME_STEP_PX; s <= HOLDER_FRAME_CORNER_PX; s += HOLDER_FRAME_STEP_PX) {
    const px = x - nx * s;
    const py = y - ny * s;
    if (sampleHitsFrame(px, py, h, w)) break;
    n++;
    const a = bilinear(gray, h, w, px - dx * 2, py - dy * 2);
    const b = bilinear(gray, h, w, px + dx * 2, py + dy * 2);
    if (Math.abs(a - b) >= peakGradMin) hits++;
  }
  return n >= 3 && hits / n >= HOLDER_FRAME_EDGE_FRAC;
}

/**
 * True when the outward contour at `outerT` is a background line that runs to the photo
 * frame (cloth/table, a mat), not a holder rim that stops at the holder's own corners.
 * A holder that nearly fills the photo still has a 90° corner at the frame; a cloth edge
 * that is the photo boundary does not.
 */
function outerLineRunsToFrame(
  gray: Float64Array,
  h: number,
  w: number,
  a: QuadPoint,
  b: QuadPoint,
  nx: number,
  ny: number,
  outerT: number,
  peakGradMin: number,
): boolean {
  const a2: QuadPoint = [a[0] + nx * outerT, a[1] + ny * outerT];
  const b2: QuadPoint = [b[0] + nx * outerT, b[1] + ny * outerT];
  const len = sideLength(a2, b2);
  if (len < 8) return false;
  const dx = (b2[0] - a2[0]) / len;
  const dy = (b2[1] - a2[1]) / len;
  const maxT = Math.max(16, HOLDER_FRAME_WALK_FRAC * len);
  for (const dir of [1, -1] as const) {
    const sx = dir === 1 ? b2[0] : a2[0];
    const sy = dir === 1 ? b2[1] : a2[1];
    const vx = dir * dx;
    const vy = dir * dy;
    let edgeHits = 0;
    let steps = 0;
    let missRun = 0;
    for (let t = HOLDER_FRAME_STEP_PX; t <= maxT; t += HOLDER_FRAME_STEP_PX) {
      const x = sx + vx * t;
      const y = sy + vy * t;
      if (sampleHitsFrame(x, y, h, w)) {
        if (steps < 3 || edgeHits / steps < HOLDER_FRAME_EDGE_FRAC) return false;
        if (perpHolderCorner(gray, h, w, sx + vx * (t - HOLDER_FRAME_STEP_PX), sy + vy * (t - HOLDER_FRAME_STEP_PX), nx, ny, vx, vy, peakGradMin)) {
          return false;
        }
        return missRun < HOLDER_FRAME_END_RUN;
      }
      steps++;
      if (alongEdge(gray, h, w, x, y, nx, ny, peakGradMin)) {
        edgeHits++;
        missRun = 0;
      } else {
        missRun++;
        if (missRun >= HOLDER_FRAME_END_RUN) return false;
      }
    }
  }
  return false;
}

function doubleOutlineAndOuter(
  rgb: RgbF64,
  gray: Float64Array,
  h: number,
  w: number,
  quad: QuadPoint[],
  minSide: number,
  params: HolderMeasurementParams,
): { doubleOutline: boolean; rigidOuterEdge: boolean } {
  const cx = quad.reduce((s, p) => s + p[0], 0) / 4;
  const cy = quad.reduce((s, p) => s + p[1], 0) / 4;
  const nSamples = HOLDER_N_SAMPLES;
  const inset = HOLDER_CORNER_INSET;
  const innerAbs = params.inner_peak_abs_frac * minSide;
  const gapMin = params.gap_frac_min * minSide;
  const gapMax = params.gap_frac_max * minSide;
  const gapStdMax = params.gap_std_max_frac * minSide;
  const minSides = Math.trunc(params.min_sides);
  const tIn = -innerAbs;
  const tOut = gapMax + innerAbs;
  const sideDoubleGaps: number[] = [];
  const sideRigidGaps: number[] = [];
  for (const [a, b] of quadSides(quad)) {
    const [nx, ny] = outwardNormal(a, b, [cx, cy]);
    const hits: number[] = [];
    const outerPts: number[] = [];
    for (let k = 0; k < nSamples; k++) {
      const t = inset + (1 - 2 * inset) * (k + 0.5) / nSamples;
      const x = a[0] + (b[0] - a[0]) * t;
      const y = a[1] + (b[1] - a[1]) * t;
      const { ts, vals } = profile(gray, h, w, x, y, nx, ny, tIn, tOut);
      const peaks = gradPeaks(ts, vals, params.peak_grad_min);
      const edgePeaks = peaks.filter(([tp]) => Math.abs(tp) <= innerAbs);
      const outerCands = peaks.filter(([tp]) => tp >= gapMin && tp <= gapMax);
      if (edgePeaks.length && outerCands.length) {
        const lo = edgePeaks[0]![0];
        const hi = outerCands[0]![0];
        const gap = hi - lo;
        if (gap >= gapMin && gap <= gapMax) {
          hits.push(gap);
          outerPts.push(hi);
        } else if (outerCands.length) {
          outerPts.push(outerCands[0]![0]);
        }
      } else if (outerCands.length) {
        outerPts.push(outerCands[0]![0]);
      }
    }
    if (hits.length >= HOLDER_MIN_SAMPLE_FRAC * nSamples && popStd(hits) <= gapStdMax) {
      const medGap = median(hits);
      if (
        !outerLineRunsToFrame(gray, h, w, a, b, nx, ny, medGap, params.peak_grad_min) &&
        bandIsClearPlastic(rgb, a, b, nx, ny, medGap, params)
      ) {
        sideDoubleGaps.push(medGap);
      }
    }
    if (outerPts.length >= HOLDER_MIN_SAMPLE_FRAC * nSamples && popStd(outerPts) <= HOLDER_OUTER_OFFSET_STD_PX) {
      const medOuter = median(outerPts);
      if (
        medOuter >= gapMin &&
        !outerLineRunsToFrame(gray, h, w, a, b, nx, ny, medOuter, params.peak_grad_min) &&
        bandIsClearPlastic(rgb, a, b, nx, ny, medOuter, params)
      ) {
        sideRigidGaps.push(medOuter);
      }
    }
  }
  return {
    doubleOutline: sidesUniformEnough(sideDoubleGaps, minSides, gapStdMax),
    rigidOuterEdge: sidesUniformEnough(sideRigidGaps, minSides, gapStdMax),
  };
}

export function specularBands(rgb: RgbF64, quad: QuadPoint[], minSide: number): boolean {
  const { s } = hsvVS(rgb);
  // Brightness on Rec.601 luma, not HSV V = max(R,G,B): JPEG ringing and 4:2:0 chroma bleed beside a
  // strong print edge push one channel of a near-white border past 250, but barely move luma.
  const y = luma(rgb);
  const glare = new Uint8Array(rgb.h * rgb.w);
  for (let i = 0; i < glare.length; i++) {
    glare[i] = (y[i] ?? 0) >= 250 && (s[i] ?? 0) <= 25 ? 1 : 0;
  }
  const cx = quad.reduce((acc, p) => acc + p[0], 0) / 4;
  const cy = quad.reduce((acc, p) => acc + p[1], 0) / 4;
  let bandSides = 0;
  const halfW = 0.06 * minSide;
  for (const [a, b] of quadSides(quad)) {
    const length = sideLength(a, b);
    if (length < 8) continue;
    const [nx, ny] = outwardNormal(a, b, [cx, cy]);
    const nAlong = Math.max(8, Math.round(length));
    const nAcross = Math.max(3, Math.round(2 * halfW));
    const hitsAlong = new Uint8Array(nAlong);
    for (let i = 0; i < nAlong; i++) {
      const t = (i + 0.5) / nAlong;
      const x = a[0] + (b[0] - a[0]) * t;
      const y = a[1] + (b[1] - a[1]) * t;
      for (let j = 0; j < nAcross; j++) {
        const u = -halfW + ((j + 0.5) / nAcross) * (2 * halfW);
        const xs = x + nx * u;
        const ys = y + ny * u;
        const ix = Math.round(xs);
        const iy = Math.round(ys);
        if (iy >= 0 && iy < rgb.h && ix >= 0 && ix < rgb.w && glare[iy * rgb.w + ix]) {
          hitsAlong[i] = 1;
          break;
        }
      }
    }
    let best = 0;
    let run = 0;
    for (let i = 0; i < nAlong; i++) {
      run = hitsAlong[i] ? run + 1 : 0;
      if (run > best) best = run;
    }
    if (best / nAlong >= 0.3 && best >= 8) bandSides += 1;
  }
  return bandSides >= 2;
}

function slabLabel(gray: Float64Array, h: number, w: number, quad: QuadPoint[], minSide: number): boolean {
  const sides = quadSides(quad);
  const lengths = sides.map(([a, b]) => sideLength(a, b));
  const shortIdx = [0, 1, 2, 3].sort((i, j) => (lengths[i] ?? 0) - (lengths[j] ?? 0)).slice(0, 2);
  const cx = quad.reduce((s, p) => s + p[0], 0) / 4;
  const cy = quad.reduce((s, p) => s + p[1], 0) / 4;
  const all = Array.from(gray);
  const cardMed = median(all);
  for (const i of shortIdx) {
    const [a, b] = sides[i]!;
    const [nx, ny] = outwardNormal(a, b, [cx, cy]);
    const nAlong = Math.max(8, Math.round(sideLength(a, b)));
    const t0 = 0.02 * minSide;
    const t1 = 0.28 * minSide;
    const nOut = Math.max(4, Math.round(t1 - t0));
    const vals: number[] = [];
    let hitFrame = false;
    for (let p = 0; p < nAlong && !hitFrame; p++) {
      const t = (p + 0.5) / nAlong;
      const x = a[0] + (b[0] - a[0]) * t;
      const y = a[1] + (b[1] - a[1]) * t;
      for (let q = 0; q < nOut; q++) {
        const u = t0 + ((q + 0.5) / nOut) * (t1 - t0);
        const xs = x + nx * u;
        const ys = y + ny * u;
        if (sampleHitsFrame(xs, ys, h, w)) {
          hitFrame = true;
          break;
        }
        vals.push(bilinear(gray, h, w, xs, ys));
      }
    }
    if (!vals.length) continue;
    // A slab label is a finite pale block. A strip that runs off the photo is the
    // table or the frame, not a label (scan 14f3f129: pink table beyond the cloth).
    if (hitFrame) continue;
    let pale = 0;
    let sum = 0;
    for (const v of vals) {
      sum += v;
      if (v >= cardMed + 20) pale += 1;
    }
    if (pale / vals.length >= 0.4 && sum / vals.length >= cardMed + 15) return true;
  }
  return false;
}

export function measureHolderPlastic(photo: RgbF64 | null, fittedQuad: QuadPoint[] | null): PrecheckHolderPlastic {
  if (!photo || !fittedQuad || fittedQuad.length !== 4) return { ...FAIL_CLOSED_HOLDER };
  const quad: QuadPoint[] = fittedQuad.map((p) => [Number(p[0]), Number(p[1])]);
  const { scaled, quad: q2, minSide } = scalePhotoToQuad(photo, quad);
  const gray = luma(scaled);
  const params = holderMeasurementParams();
  const { doubleOutline, rigidOuterEdge } = doubleOutlineAndOuter(
    scaled,
    gray,
    scaled.h,
    scaled.w,
    q2,
    minSide,
    params,
  );
  const edgeSpecularBands = specularBands(scaled, q2, minSide);
  const label = slabLabel(gray, scaled.h, scaled.w, q2, minSide);
  const signalCount =
    Number(rigidOuterEdge) + Number(doubleOutline) + Number(edgeSpecularBands) + Number(label);
  return {
    rigid_outer_edge: rigidOuterEdge,
    double_outline: doubleOutline,
    edge_specular_bands: edgeSpecularBands,
    slab_label: label,
    signal_count: signalCount,
  };
}
