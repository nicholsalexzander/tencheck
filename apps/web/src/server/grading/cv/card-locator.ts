/**
 * Finds a card-shaped rectangle inside a busy or low-contrast background (wood,
 * cloth, a stand) and checks any outline against real image edges.
 *
 * Pipeline (OpenCV terms): downscale → light blur → per-pixel colour gradient
 * (Sobel on luma and two opponent-colour channels, strongest wins) → non-max
 * suppression → orientation-restricted Hough lines → pairs of near-parallel
 * lines × near-perpendicular pairs → card-aspect quads → edge support on all
 * four sides → sub-pixel refinement on the working raster.
 *
 * A low-contrast fallback (chroma/saturation gradients + hysteresis) runs only
 * when that main path finds no confident quad. Feature switches:
 *   TENCHECK_FAINT_FALLBACK=0/off  — skip the fallback (main path only)
 *   TENCHECK_FAST_CANDIDATES=1/on  — (c) pair prefilters on the fallback search only
 *
 * Every constant here is image processing, not a grade threshold. A quad that
 * does not have edges on all four sides is never returned: the caller retakes
 * the photo instead of measuring a wrong outline.
 */
import { enclosedVetoFloorEnabled, GRADE_RULES, type GradeRulesFile } from "@tencheck/shared";
import type { Raster } from "./image";

export type Pt = { x: number; y: number };
export type Quad = [Pt, Pt, Pt, Pt];

const DET_LONG_PX = 640;
/** Edge pixel: NMS max with Sobel magnitude at least this (0-255 scale, ×4 kernel weight). */
const EDGE_MAG_MIN = 28;
const EDGE_PERCENTILE = 0.8;
/**
 * Fallback-only floor when the scene's 80th-percentile magnitude is below EDGE_MAG_MIN.
 * Needs sign-off: 8 on the 0-255 ×4-kernel scale; below this, noise votes as an edge.
 */
export const EDGE_ABS_FLOOR = 8;
/**
 * Fallback-only Canny low/high ratio. Needs sign-off: 0.45 keeps weak border pixels that
 * touch a strong one; 1.0 would be a single threshold (main path).
 */
export const EDGE_HYSTERESIS = 0.45;
/**
 * Histogram bins for the fallback 80th-percentile. Needs sign-off: 2048. The main path
 * still uses an exact sort so faces it already locates match main.
 */
export const PERCENTILE_BINS = 2048;
/**
 * Fallback-only: drop parallel line pairs farther than this × max(w,h). Needs sign-off: 0.92.
 * A card that fills more of the frame than this can lose its opposite sides.
 */
export const PAIR_SEP_MAX_FRAC = 0.92;
/**
 * Fallback-only quad-corner hash bucket, pixels at detection scale. Needs sign-off: 3.
 * Closer corners are treated as the same quad.
 */
export const QUAD_DEDUP_PX = 3;
/** Other-face long-side prior: keep quads within this percent of the seeded long side. Needs sign-off: 8. */
export const SIZE_PRIOR_PCT = 8;
/**
 * Fallback-only: reject a quad whose interior matches the photo-corner background by more than
 * this percent of sampled pixels (table / 4x6 print margins). Needs sign-off: 3.
 * Main path is unchanged. Cream-on-grey is skipped when corner and interior colours are too close.
 */
export const FALLBACK_TABLE_MAX_PCT = 3;
/** Fallback Hough map long edge. Needs sign-off: 400. Main stays at 640. */
export const FALLBACK_DET_LONG_PX = 400;
/** Hard cap for fallback search + pair retry, milliseconds. Needs sign-off: 1500. */
export const FALLBACK_BUDGET_MS = 1500;
/** RGB L2 below which corner-background and quad-interior are treated as the same (no table vote). */
const TABLE_BG_INTERIOR_MIN = 18;
/** Testing override: 0/off/false skips the low-contrast fallback. Unset = on. */
export const FAINT_FALLBACK_ENV = "TENCHECK_FAINT_FALLBACK";
/** Cache-key bisect only. Fallback search always uses (c) pair prefilters; main never does. */
export const FAST_CANDIDATES_ENV = "TENCHECK_FAST_CANDIDATES";

export function faintFallbackActive(env: Record<string, string | undefined> = process.env): boolean {
  const raw = env[FAINT_FALLBACK_ENV]?.trim().toLowerCase();
  if (raw === "0" || raw === "off" || raw === "false" || raw === "no") return false;
  return true;
}

export function fastCandidatesActive(env: Record<string, string | undefined> = process.env): boolean {
  const raw = env[FAST_CANDIDATES_ENV]?.trim().toLowerCase();
  return raw === "1" || raw === "on" || raw === "true" || raw === "yes";
}

export type EdgeMode = "main" | "lowContrast";
/** Wide enough that a card edge on strongly grained wood (gradient tilted by the grain) still votes. */
const HOUGH_THETA_SLACK_DEG = 8;
const HOUGH_BUCKETS = 6;
const HOUGH_PEAKS_PER_BUCKET = 32;
const PAIR_PARALLEL_DEG = 10;
const PERP_TOLERANCE_DEG = 22;
const AREA_MIN_FRAC = 0.02;
const AREA_MAX_FRAC = 0.97;
/** Search a little wider than card_like's 20% so perspective cards are not missed; caller re-checks. */
const ASPECT_SEARCH_MAX_PCT = 24;
const SIDE_TRIM = 0.1;
const SUPPORT_BAND_PX = 2;
const SUPPORT_ANGLE_DEG = 25;
/** Weakest side must have edges along at least half its length; average at least 0.65. */
export const SIDE_SUPPORT_MIN = 0.5;
/** A side whose samples stray more than this far from its line over >= OCCLUDED_FRAC of its span is occluded. */
export const OCCLUDED_DEV_PX = 3;
export const OCCLUDED_FRAC = 0.2;
/** Second refinement pass: search this far either side of the first-pass line. */
const REFINE_NEAR_PX = 2;
export const MEAN_SUPPORT_MIN = 0.65;
/** An edge that keeps going past both corners means the side is something else's edge (a stand lip). */
const CONTINUATION_SUPPORT = 0.6;
/** ...and the step across it there is at least half the step along the card (same sign). */
const CONTINUATION_STEP_RATIO = 0.5;
const STEP_OFFSET_PX = 3;
const STEADY_SEGMENTS = 6;
/** Weakest side step (0-255 scale) that earns the full contrast score: card vs. background beats texture. */
const STEP_FULL_SCORE = 80;
const STEADY_MIN_STEP = 6;
const STEADY_SEG_RATIO = 0.3;
/** Nested quads: an inner quad this large relative to the outer one is the card's own print window. */
const NESTED_WINDOW_RATIO = 0.78;
/**
 * Held-card test (round 4, recalibrated round 5 on 2026-12-06 with the GL plain-card sets): a
 * printed card's own nested card-shaped frames (print window, inner frame) sit at 1.01-1.157x of the
 * card in every image measured (real photos 1.04-1.13x, GL dark-border windows 1.151-1.157x), so a
 * clean card-shaped quad 1.16x or more inside the chosen quad means the chosen quad is a holder or
 * box (GL box 1.25/1.6). Not separable by scale: a GL 1.15x opaque sleeve (inner card at 1.151x)
 * and the GL 1.20/1.25x print-window cards (windows at 1.20/1.25x, same as box 1.25). See
 * grading-eval/rules/CALIBRATION-TODO.md.
 */
const HELD_CARD_SCALE_MIN = 1.16;
const HELD_CARD_ASPECT_PCT = 1.0;
const HELD_CARD_FULL_SUPPORT = 0.95;
/** Inset of the second, inside-only search (fraction of the chosen quad's box per side). */
const HELD_CROP_INSET = 0.02;
/** Chosen quads further than this from 63.5x88.9 mm use the small gap below instead (assumption). */
const HELD_OFFSHAPE_ASPECT_PCT = 2.0;
/** Gaps up to this are the same edge seen twice (shadow, bevel), never a holder (assumption). */
const RING_SAME_EDGE_SCALE_MAX = 1.03;
/** An off-shape pick at most this much bigger than a clean card-shaped quad inside it is that card plus shadow. */
const OFFSHAPE_ADOPT_SCALE_MAX = 1.045;
/** ...and may poke out of the skewed pick by up to this linear scale (assumption, GL ratio set). */
const OFFSHAPE_ADOPT_SLACK = 1.02;
/**
 * An inner box down to this linear size of an enclosing card-shaped quad (a Pokémon text box is
 * about 0.5 of the card) may be walked out of, when the enclosing quad is a better card shape.
 */
const ENCLOSING_WINDOW_MIN_RATIO = 0.45;
/** ...with edges along at least this much of every side (holo foil breaks a border edge up)... */
export const ENCLOSING_FULL_SUPPORT = 0.6;
/** ...and an aspect error at least this many points better than the inner box. */
const ENCLOSING_ASPECT_GAIN_PCT = 0.5;
/** Weakest side step (0-255) an enclosing quad needs; texture lines in the background are far weaker. */
const ENCLOSING_MIN_STEP = 30;
/** An enclosing object must be clearly bigger than the located quad (not the same card edge twice). */
const ENCLOSED_AREA_MIN = 1.08;
/**
 * Veto-only floor for enclosedByObject (assumption, Grading Lead 2026-12-07): the enclosing quad's
 * weakest side must be an edge over this share of its full length before it can veto a card.
 * Real enclosing objects measure 0.81-1.0; background-texture phantoms 0.50-0.64 (q72 app encode).
 * Default is grade-rules.json `enclosed_veto_floor.enabled` (false). Testing override:
 * TENCHECK_ENCLOSED_VETO_FLOOR = 1/on/true/yes turns it on; 0/off/false/no turns it off;
 * unset uses the JSON value.
 */
export const ENCLOSED_VETO_FULL_SUPPORT = 0.75;
export const ENCLOSED_VETO_FLOOR_ENV = "TENCHECK_ENCLOSED_VETO_FLOOR";
export function enclosedVetoFloorActive(
  env: Record<string, string | undefined> = process.env,
  rules: GradeRulesFile = GRADE_RULES,
): boolean {
  const raw = env[ENCLOSED_VETO_FLOOR_ENV]?.trim().toLowerCase();
  if (raw === "1" || raw === "on" || raw === "true" || raw === "yes") return true;
  if (raw === "0" || raw === "off" || raw === "false" || raw === "no") return false;
  return enclosedVetoFloorEnabled(rules);
}
/** Only an inner box this far off the card shape is walked out of (the photo aspect retake is 1.5%). */
const ENCLOSING_MIN_INNER_ASPECT_PCT = 1.5;
/** The inner box may poke out of the enclosing quad by a few percent (they share a side). */
const ENCLOSING_CONTAIN_SCALE = 0.96;
/** Walking out to an enclosing quad needs edges along 90% of every side (t 0.05-0.95). */
const WALK_FULL_SUPPORT = 0.9;
const FULL_T0 = 0.05;
/** How far a side may be pushed out to the card edge, as a fraction of the card across that side. */
const EXPAND_MAX_FRAC = 0.1;
const CARD_ASPECT = 63.5 / 88.9;

export type EdgeMap = {
  w: number;
  h: number;
  /** 1 = edge pixel after NMS. */
  edge: Uint8Array;
  /** Gradient direction in radians, [0, π). */
  dir: Float32Array;
  mag: Float32Array;
  /** Blurred luma, for the step across a line (stand-lip test). */
  luma: Float32Array;
  /** Blurred luma, R-G and (R+G)/2-B: the side-step consistency test uses the strongest. */
  chans: Float32Array[];
};

export type SideSupport = { sides: number[]; min: number; mean: number; continued: boolean; steady: boolean; minStep: number };

export type LocatedCard = {
  quad: Quad;
  support: SideSupport;
  residualPx: number;
  /** Per-side RMS residual, TL-TR / TR-BR / BR-BL / BL-TL of the ordered quad. */
  residualPxBySide: [number, number, number, number];
  width: number;
  height: number;
};

function downscale(src: Raster, long: number): { r: Raster; s: number } {
  const s = Math.min(1, long / Math.max(src.width, src.height));
  if (s >= 1) return { r: src, s: 1 };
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
      let r = 0, g = 0, b = 0, n = 0;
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
  return { r: { width: w, height: h, data: out }, s: w / src.width };
}

function boxBlur(ch: Float32Array, w: number, h: number): Float32Array {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0, n = 0;
      for (let k = -1; k <= 1; k++) {
        const xx = x + k;
        if (xx >= 0 && xx < w) { s += ch[y * w + xx]!; n++; }
      }
      tmp[y * w + x] = s / n;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0, n = 0;
      for (let k = -1; k <= 1; k++) {
        const yy = y + k;
        if (yy >= 0 && yy < h) { s += tmp[yy * w + x]!; n++; }
      }
      out[y * w + x] = s / n;
    }
  }
  return out;
}

/** Histogram 80th percentile of positive magnitudes — fallback only; main uses an exact sort. */
function magnitudePercentile(mag: Float32Array, p: number): number {
  let n = 0;
  let maxv = 0;
  for (let i = 0; i < mag.length; i++) {
    const v = mag[i]!;
    if (v > 0) {
      n++;
      if (v > maxv) maxv = v;
    }
  }
  if (!n || maxv <= 0) return 0;
  const bins = PERCENTILE_BINS;
  const hist = new Uint32Array(bins);
  const scale = (bins - 1) / maxv;
  for (let i = 0; i < mag.length; i++) {
    const v = mag[i]!;
    if (v <= 0) continue;
    hist[Math.min(bins - 1, (v * scale) | 0)]!++;
  }
  const target = Math.floor(n * p);
  let acc = 0;
  for (let b = 0; b < bins; b++) {
    acc += hist[b]!;
    if (acc > target) return b / scale;
  }
  return maxv;
}

/** Keep weak NMS pixels that touch a strong one (Canny-style). No-op when low >= high. */
function hysteresisEdges(nms: Uint8Array, mag: Float32Array, w: number, h: number, low: number, high: number): Uint8Array {
  const edge = new Uint8Array(w * h);
  if (low >= high) {
    edge.set(nms);
    return edge;
  }
  const qx = new Int32Array(w * h);
  const qy = new Int32Array(w * h);
  let qt = 0;
  let qh = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!nms[i] || mag[i]! < high) continue;
      edge[i] = 1;
      qx[qt] = x;
      qy[qt] = y;
      qt++;
    }
  }
  while (qh < qt) {
    const x = qx[qh]!;
    const y = qy[qh]!;
    qh++;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 1 || yy < 1 || xx >= w - 1 || yy >= h - 1) continue;
        const i = yy * w + xx;
        if (edge[i] || !nms[i] || mag[i]! < low) continue;
        edge[i] = 1;
        qx[qt] = xx;
        qy[qt] = yy;
        qt++;
      }
    }
  }
  return edge;
}

function fillChannels(r: Raster, withChroma: boolean): Float32Array[] {
  const n = r.width * r.height;
  const luma = new Float32Array(n);
  const aCh = new Float32Array(n);
  const bCh = new Float32Array(n);
  const sat = withChroma ? new Float32Array(n) : null;
  const chroma = withChroma ? new Float32Array(n) : null;
  for (let i = 0; i < n; i++) {
    const R = r.data[i * 4]!, G = r.data[i * 4 + 1]!, B = r.data[i * 4 + 2]!;
    luma[i] = 0.299 * R + 0.587 * G + 0.114 * B;
    aCh[i] = R - G;
    bCh[i] = 0.5 * (R + G) - B;
    if (sat && chroma) {
      const mx = Math.max(R, G, B);
      const mn = Math.min(R, G, B);
      sat[i] = mx === 0 ? 0 : ((mx - mn) / mx) * 255;
      chroma[i] = Math.hypot(aCh[i]!, bCh[i]!);
    }
  }
  const raw = sat && chroma ? [luma, aCh, bCh, sat, chroma] : [luma, aCh, bCh];
  return raw.map((c) => boxBlur(boxBlur(c, r.width, r.height), r.width, r.height));
}

function sobelMax(blurred: Float32Array[], w: number, h: number): { mag: Float32Array; gxs: Float32Array; gys: Float32Array } {
  const n = w * h;
  const mag = new Float32Array(n);
  const gxs = new Float32Array(n);
  const gys = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      let best = -1, bgx = 0, bgy = 0;
      for (const c of blurred) {
        const gx = c[i - w + 1]! + 2 * c[i + 1]! + c[i + w + 1]! - c[i - w - 1]! - 2 * c[i - 1]! - c[i + w - 1]!;
        const gy = c[i + w - 1]! + 2 * c[i + w]! + c[i + w + 1]! - c[i - w - 1]! - 2 * c[i - w]! - c[i - w + 1]!;
        const m = gx * gx + gy * gy;
        if (m > best) { best = m; bgx = gx; bgy = gy; }
      }
      mag[i] = Math.sqrt(best);
      gxs[i] = bgx;
      gys[i] = bgy;
    }
  }
  return { mag, gxs, gys };
}

/** Main-path edge map: byte-stable with 505ee487 (exact percentile sort, 3 channels, no hysteresis). */
function edgeMapMain(r: Raster): EdgeMap {
  const w = r.width;
  const h = r.height;
  const n = w * h;
  const chans = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) {
    const R = r.data[i * 4]!, G = r.data[i * 4 + 1]!, B = r.data[i * 4 + 2]!;
    chans[0]![i] = 0.299 * R + 0.587 * G + 0.114 * B;
    chans[1]![i] = R - G;
    chans[2]![i] = 0.5 * (R + G) - B;
  }
  const blurred = chans.map((c) => boxBlur(boxBlur(c, w, h), w, h));
  const mag = new Float32Array(n);
  const gxs = new Float32Array(n);
  const gys = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      let best = -1, bgx = 0, bgy = 0;
      for (const c of blurred) {
        const gx = c[i - w + 1]! + 2 * c[i + 1]! + c[i + w + 1]! - c[i - w - 1]! - 2 * c[i - 1]! - c[i + w - 1]!;
        const gy = c[i + w - 1]! + 2 * c[i + w]! + c[i + w + 1]! - c[i - w - 1]! - 2 * c[i - w]! - c[i - w + 1]!;
        const m = gx * gx + gy * gy;
        if (m > best) { best = m; bgx = gx; bgy = gy; }
      }
      mag[i] = Math.sqrt(best);
      gxs[i] = bgx;
      gys[i] = bgy;
    }
  }
  const sorted = Array.from(mag).filter((v) => v > 0).sort((a, b) => a - b);
  const pct = sorted.length ? sorted[Math.floor(sorted.length * EDGE_PERCENTILE)]! : 0;
  const thr = Math.max(EDGE_MAG_MIN, pct);
  const edge = new Uint8Array(n);
  const dir = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const m = mag[i]!;
      let a = Math.atan2(gys[i]!, gxs[i]!);
      if (a < 0) a += Math.PI;
      if (a >= Math.PI) a -= Math.PI;
      dir[i] = a;
      if (m < thr) continue;
      const dx = Math.round(Math.cos(a));
      const dy = Math.round(Math.sin(a));
      if (m >= mag[i + dy * w + dx]! && m >= mag[i - dy * w - dx]!) edge[i] = 1;
    }
  }
  return { w, h, edge, dir, mag, luma: blurred[0]!, chans: blurred };
}

/** Fallback edge map: chroma + saturation + hysteresis. Never used when main already located the card. */
function edgeMapLowContrast(r: Raster): EdgeMap {
  const w = r.width;
  const h = r.height;
  const n = w * h;
  const blurred = fillChannels(r, true);
  const { mag, gxs, gys } = sobelMax(blurred, w, h);
  const p80 = magnitudePercentile(mag, EDGE_PERCENTILE);
  const high = Math.max(EDGE_ABS_FLOOR, p80);
  const low = Math.max(EDGE_ABS_FLOOR, high * EDGE_HYSTERESIS);
  const nms = new Uint8Array(n);
  const dir = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const m = mag[i]!;
      let a = Math.atan2(gys[i]!, gxs[i]!);
      if (a < 0) a += Math.PI;
      if (a >= Math.PI) a -= Math.PI;
      dir[i] = a;
      if (m < low) continue;
      const dx = Math.round(Math.cos(a));
      const dy = Math.round(Math.sin(a));
      if (m >= mag[i + dy * w + dx]! && m >= mag[i - dy * w - dx]!) nms[i] = 1;
    }
  }
  const edge = hysteresisEdges(nms, mag, w, h, low, high);
  return { w, h, edge, dir, mag, luma: blurred[0]!, chans: blurred };
}

export function edgeMap(r: Raster, mode: EdgeMode = "main"): EdgeMap {
  return mode === "lowContrast" ? edgeMapLowContrast(r) : edgeMapMain(r);
}

export function matchesLongSidePrior(longPx: number, expectedPx: number, pct = SIZE_PRIOR_PCT): boolean {
  if (!(expectedPx > 0) || !(longPx > 0)) return false;
  return Math.abs(longPx - expectedPx) <= expectedPx * (pct / 100) + 1e-6;
}

function angDiff(a: number, b: number): number {
  let d = Math.abs(a - b) % Math.PI;
  if (d > Math.PI / 2) d = Math.PI - d;
  return d;
}

/** Fraction of samples along a→b (t in [t0,t1]) with an aligned edge pixel within the band. */
function supportAlong(em: EdgeMap, a: Pt, b: Pt, t0: number, t1: number): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const len = Math.hypot(vx, vy);
  if (len < 4) return 0;
  const nx = -vy / len;
  const ny = vx / len;
  let normal = Math.atan2(ny, nx);
  if (normal < 0) normal += Math.PI;
  const steps = Math.max(12, Math.round((len * (t1 - t0)) / 1.5));
  const tol = (SUPPORT_ANGLE_DEG * Math.PI) / 180;
  let hits = 0, total = 0;
  for (let k = 0; k <= steps; k++) {
    const t = t0 + ((t1 - t0) * k) / steps;
    const px = a.x + vx * t;
    const py = a.y + vy * t;
    if (px < 1 || py < 1 || px >= em.w - 1 || py >= em.h - 1) continue;
    total++;
    for (let o = -SUPPORT_BAND_PX; o <= SUPPORT_BAND_PX; o++) {
      const x = Math.round(px + nx * o);
      const y = Math.round(py + ny * o);
      if (x < 0 || y < 0 || x >= em.w || y >= em.h) continue;
      const i = y * em.w + x;
      if (em.edge[i] && angDiff(em.dir[i]!, normal) <= tol) {
        hits++;
        break;
      }
    }
  }
  return total >= Math.max(6, steps * 0.5) ? hits / total : 0;
}

/** Mean luma step across a→b (t in [t0,t1]): the side toward (cx,cy) minus the far side. */
function stepAcross(em: EdgeMap, a: Pt, b: Pt, t0: number, t1: number, c: Pt, chan = em.luma): number | null {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const len = Math.hypot(vx, vy);
  if (len < 4) return null;
  let nx = -vy / len;
  let ny = vx / len;
  if (nx * (c.x - a.x) + ny * (c.y - a.y) < 0) { nx = -nx; ny = -ny; }
  const at = (x: number, y: number) => {
    const xi = Math.round(x), yi = Math.round(y);
    if (xi < 0 || yi < 0 || xi >= em.w || yi >= em.h) return null;
    return chan[yi * em.w + xi]!;
  };
  const steps = Math.max(12, Math.round((len * Math.abs(t1 - t0)) / 1.5));
  let sum = 0, n = 0;
  for (let k = 0; k <= steps; k++) {
    const t = t0 + ((t1 - t0) * k) / steps;
    const px = a.x + vx * t, py = a.y + vy * t;
    const inner = at(px + nx * STEP_OFFSET_PX, py + ny * STEP_OFFSET_PX);
    const outer = at(px - nx * STEP_OFFSET_PX, py - ny * STEP_OFFSET_PX);
    if (inner == null || outer == null) continue;
    sum += inner - outer;
    n++;
  }
  return n >= 6 ? sum / n : null;
}

/**
 * A stand lip's edge keeps going past both corners with the same light/dark step as along the
 * card. Coincidental texture (a wood-grain line lining up with the card's top) has edges there
 * but not the card's step, so it is not a continuation.
 */
function continuesPastCorners(em: EdgeMap, a: Pt, b: Pt, c: Pt, chan = em.luma): boolean {
  if (supportAlong(em, a, b, -0.22, -0.05) < CONTINUATION_SUPPORT) return false;
  if (supportAlong(em, a, b, 1.05, 1.22) < CONTINUATION_SUPPORT) return false;
  const side = stepAcross(em, a, b, SIDE_TRIM, 1 - SIDE_TRIM, c, chan);
  if (side == null || Math.abs(side) < 1) return true;
  for (const [t0, t1] of [[-0.22, -0.05], [1.05, 1.22]] as const) {
    const ext = stepAcross(em, a, b, t0, t1, c, chan);
    if (ext == null || Math.sign(ext) !== Math.sign(side) || Math.abs(ext) < CONTINUATION_STEP_RATIO * Math.abs(side)) {
      return false;
    }
  }
  return true;
}

/**
 * A real card side separates card from background along its whole length, so the step across it
 * keeps one sign everywhere on at least one channel. A line that only lines up with texture (wood
 * grain, cloth weave) flips sign or fades along its length on every channel.
 *
 * Each channel is tested on its own: a two-tone card edge (a white border that turns black near a
 * corner, on brown wood) flips sign on luma but not on the colour channels, because the card is
 * neutral and the wood is not. Returns the steady channel with the largest step, or null.
 */
function sideSteadyChannel(em: EdgeMap, a: Pt, b: Pt, c: Pt): { step: number; chan: Float32Array } | null {
  let best: { step: number; chan: Float32Array } | null = null;
  for (const chan of em.chans) {
    const mean = stepAcross(em, a, b, SIDE_TRIM, 1 - SIDE_TRIM, c, chan);
    if (mean == null) return null;
    if (Math.abs(mean) < STEADY_MIN_STEP) continue;
    if (best && Math.abs(mean) <= best.step) continue;
    let bad = 0;
    for (let k = 0; k < STEADY_SEGMENTS; k++) {
      const t0 = SIDE_TRIM + ((1 - 2 * SIDE_TRIM) * k) / STEADY_SEGMENTS;
      const t1 = SIDE_TRIM + ((1 - 2 * SIDE_TRIM) * (k + 1)) / STEADY_SEGMENTS;
      const v = stepAcross(em, a, b, t0, t1, c, chan) ?? 0;
      if (Math.sign(v) !== Math.sign(mean) || Math.abs(v) < STEADY_SEG_RATIO * Math.abs(mean)) bad++;
    }
    // Allow one weak or flipped segment (glare, a shadow, a thumb) per side.
    if (bad <= 1) best = { step: Math.abs(mean), chan };
  }
  return best;
}

function sideChannels(em: EdgeMap, a: Pt, b: Pt, c: Pt): Float32Array[] {
  const st = sideSteadyChannel(em, a, b, c);
  return st && st.chan !== em.luma ? [em.luma, st.chan] : [em.luma];
}

function sideSteady(em: EdgeMap, a: Pt, b: Pt, c: Pt): number | null {
  return sideSteadyChannel(em, a, b, c)?.step ?? null;
}

/** Does the side a→b keep going past this end (t range) with the side's own light/dark step? */
function endContinues(em: EdgeMap, a: Pt, b: Pt, c: Pt, t0: number, t1: number, chan = em.luma): boolean {
  if (supportAlong(em, a, b, t0, t1) < CONTINUATION_SUPPORT) return false;
  const side = stepAcross(em, a, b, SIDE_TRIM, 1 - SIDE_TRIM, c, chan);
  if (side == null || Math.abs(side) < 1) return true;
  const ext = stepAcross(em, a, b, t0, t1, c, chan);
  return ext != null && Math.sign(ext) === Math.sign(side) && Math.abs(ext) >= CONTINUATION_STEP_RATIO * Math.abs(side);
}

/**
 * Number of side ends (0-8) where the edge runs on past the corner with the same step. A loose
 * card's corners are corners: its sides stop there. A card-shaped window cut out of a bigger
 * printed object (a band of a poster, the art box of a printout) borrows the object's own sides,
 * which keep going past the window's corners.
 */
export function extendedEnds(em: EdgeMap, q: Quad): number {
  const c = { x: (q[0].x + q[1].x + q[2].x + q[3].x) / 4, y: (q[0].y + q[1].y + q[2].y + q[3].y) / 4 };
  let n = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i]!, b = q[(i + 1) % 4]!;
    // Luma as before, plus the channel that makes the side steady (a colour edge on a neutral card).
    const chans = sideChannels(em, a, b, c);
    if (chans.some((ch) => endContinues(em, a, b, c, -0.22, -0.05, ch))) n++;
    if (chans.some((ch) => endContinues(em, a, b, c, 1.05, 1.22, ch))) n++;
  }
  return n;
}

export function quadSupport(em: EdgeMap, q: Quad): SideSupport {
  const sides: number[] = [];
  let continued = false;
  let steady = true;
  let minStep = Infinity;
  const c = { x: (q[0].x + q[1].x + q[2].x + q[3].x) / 4, y: (q[0].y + q[1].y + q[2].y + q[3].y) / 4 };
  for (let i = 0; i < 4; i++) {
    const a = q[i]!;
    const b = q[(i + 1) % 4]!;
    sides.push(supportAlong(em, a, b, SIDE_TRIM, 1 - SIDE_TRIM));
    const st = sideSteadyChannel(em, a, b, c);
    const chans = st && st.chan !== em.luma ? [em.luma, st.chan] : [em.luma];
    if (chans.some((ch) => continuesPastCorners(em, a, b, c, ch))) continued = true;
    if (st == null) steady = false;
    else minStep = Math.min(minStep, st.step);
  }
  const min = Math.min(...sides);
  const mean = sides.reduce((s, v) => s + v, 0) / 4;
  return { sides, min, mean, continued, steady, minStep: steady ? minStep : 0 };
}

export function supportOk(s: SideSupport): boolean {
  return s.min >= SIDE_SUPPORT_MIN && s.mean >= MEAN_SUPPORT_MIN && !s.continued && s.steady;
}

type Line = { rho: number; theta: number; votes: number };

function houghLines(em: EdgeMap, peaksPerBucket = HOUGH_PEAKS_PER_BUCKET): Line[] {
  const { w, h } = em;
  const diag = Math.ceil(Math.hypot(w, h));
  const nT = 180;
  const nR = 2 * diag + 1;
  const acc = new Uint32Array(nT * nR);
  const cos = new Float64Array(nT);
  const sin = new Float64Array(nT);
  for (let t = 0; t < nT; t++) {
    cos[t] = Math.cos((t * Math.PI) / 180);
    sin[t] = Math.sin((t * Math.PI) / 180);
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!em.edge[i]) continue;
      const td = Math.round((em.dir[i]! * 180) / Math.PI);
      for (let d = -HOUGH_THETA_SLACK_DEG; d <= HOUGH_THETA_SLACK_DEG; d++) {
        const t = (((td + d) % nT) + nT) % nT;
        const rho = Math.round(x * cos[t]! + y * sin[t]!);
        acc[t * nR + rho + diag]! += 1;
      }
    }
  }
  const minVotes = Math.max(15, Math.round(Math.min(w, h) * 0.08));
  const peaks: Line[] = [];
  for (let t = 0; t < nT; t++) {
    for (let r = 1; r < nR - 1; r++) {
      const v = acc[t * nR + r]!;
      if (v < minVotes) continue;
      let isMax = true;
      for (let dt = -2; dt <= 2 && isMax; dt++) {
        const tt = (t + dt + nT) % nT;
        for (let dr = -3; dr <= 3; dr++) {
          if (!dt && !dr) continue;
          const rr = r + dr;
          if (rr < 0 || rr >= nR) continue;
          const u = acc[tt * nR + rr]!;
          if (u > v || (u === v && (dt < 0 || (dt === 0 && dr < 0)))) { isMax = false; break; }
        }
      }
      if (isMax) peaks.push({ rho: r - diag, theta: (t * Math.PI) / 180, votes: v });
    }
  }
  peaks.sort((a, b) => b.votes - a.votes);
  // Keep the strongest lines per 30° orientation bucket so a busy texture running one way
  // (wood grain, cloth weave) cannot crowd out the card's sides running the other way.
  const kept: Line[] = [];
  const perBucket = new Array<number>(HOUGH_BUCKETS).fill(0);
  for (const p of peaks) {
    const bucket = Math.min(HOUGH_BUCKETS - 1, Math.floor((p.theta / Math.PI) * HOUGH_BUCKETS));
    if (perBucket[bucket]! >= peaksPerBucket) continue;
    if (kept.some((k) => angDiff(k.theta, p.theta) < (4 * Math.PI) / 180 && lineDistance(k, p) < 6)) continue;
    kept.push(p);
    perBucket[bucket]! += 1;
  }
  return kept;
}

/** Signed rho of `b` expressed in `a`'s orientation (handles the θ≈0/π wrap). */
function rhoIn(a: Line, b: Line): number {
  return Math.abs(a.theta - b.theta) > Math.PI / 2 ? -b.rho : b.rho;
}

function lineDistance(a: Line, b: Line): number {
  return Math.abs(a.rho - rhoIn(a, b));
}

function intersect(a: Line, b: Line): Pt | null {
  const c1 = Math.cos(a.theta), s1 = Math.sin(a.theta);
  const c2 = Math.cos(b.theta), s2 = Math.sin(b.theta);
  const det = c1 * s2 - s1 * c2;
  if (Math.abs(det) < 1e-6) return null;
  return { x: (a.rho * s2 - b.rho * s1) / det, y: (c1 * b.rho - c2 * a.rho) / det };
}

export function orderQuad(pts: Pt[]): Quad {
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const ordered = [...pts].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  let start = 0;
  for (let i = 1; i < ordered.length; i++) {
    if (ordered[i]!.x + ordered[i]!.y < ordered[start]!.x + ordered[start]!.y) start = i;
  }
  return [0, 1, 2, 3].map((i) => ordered[(start + i) % ordered.length]!) as Quad;
}

export function quadArea(q: Quad): number {
  let s = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i]!, b = q[(i + 1) % 4]!;
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}

export function quadDims(q: Quad): { width: number; height: number } {
  const d = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y);
  const a = (d(q[0], q[1]) + d(q[2], q[3])) / 2;
  const b = (d(q[1], q[2]) + d(q[3], q[0])) / 2;
  return { width: Math.min(a, b), height: Math.max(a, b) };
}

function aspectErr(q: Quad): number {
  const { width, height } = quadDims(q);
  return (Math.abs(width / Math.max(height, 1) - CARD_ASPECT) / CARD_ASPECT) * 100;
}

function convexWithRightishAngles(q: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i]!, b = q[(i + 1) % 4]!, c = q[(i + 2) % 4]!;
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    const s = Math.sign(cross);
    if (!s || (sign && s !== sign)) return false;
    sign = s;
    const v1x = a.x - b.x, v1y = a.y - b.y, v2x = c.x - b.x, v2y = c.y - b.y;
    const cosA = (v1x * v2x + v1y * v2y) / (Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y) + 1e-9);
    if (Math.abs(cosA) > Math.sin((PERP_TOLERANCE_DEG * Math.PI) / 180)) return false;
  }
  return true;
}

function rgbDist(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0], dg = a[1] - b[1], db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function meanRgbPatch(work: Raster, x0: number, y0: number, x1: number, y1: number): [number, number, number] {
  let r = 0, g = 0, b = 0, n = 0;
  const xa = Math.max(0, Math.min(work.width - 1, x0));
  const xb = Math.max(0, Math.min(work.width - 1, x1));
  const ya = Math.max(0, Math.min(work.height - 1, y0));
  const yb = Math.max(0, Math.min(work.height - 1, y1));
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) {
      const o = (y * work.width + x) * 4;
      r += work.data[o]!;
      g += work.data[o + 1]!;
      b += work.data[o + 2]!;
      n++;
    }
  }
  const d = Math.max(1, n);
  return [r / d, g / d, b / d];
}

/**
 * Fallback-only: share of the quad whose colour is closer to the photo-corner background than to
 * the quad interior. A 4x6 print-plus-table outline scores high; a cream card on grey scores ~0
 * because interior and corners differ in chroma. Main path never calls this.
 */
export function fallbackTableShare(work: Raster, quad: Quad): number {
  const patch = 8;
  const corners: Array<[number, number]> = [
    [2, 2],
    [work.width - 2 - patch, 2],
    [2, work.height - 2 - patch],
    [work.width - 2 - patch, work.height - 2 - patch],
  ];
  let br = 0, bg = 0, bb = 0;
  for (const [x, y] of corners) {
    const c = meanRgbPatch(work, x, y, x + patch, y + patch);
    br += c[0];
    bg += c[1];
    bb += c[2];
  }
  const bgRgb: [number, number, number] = [br / 4, bg / 4, bb / 4];
  const inner = scaleQuad(quad, 0.5);
  const xs = inner.map((p) => p.x), ys = inner.map((p) => p.y);
  const interior = meanRgbPatch(
    work,
    Math.round(Math.min(...xs)),
    Math.round(Math.min(...ys)),
    Math.round(Math.max(...xs)),
    Math.round(Math.max(...ys)),
  );
  if (rgbDist(bgRgb, interior) < TABLE_BG_INTERIOR_MIN) return 0;
  const qxs = quad.map((p) => p.x), qys = quad.map((p) => p.y);
  const x0 = Math.max(0, Math.floor(Math.min(...qxs)));
  const x1 = Math.min(work.width - 1, Math.ceil(Math.max(...qxs)));
  const y0 = Math.max(0, Math.floor(Math.min(...qys)));
  const y1 = Math.min(work.height - 1, Math.ceil(Math.max(...qys)));
  let table = 0, n = 0;
  for (let y = y0; y <= y1; y += 2) {
    for (let x = x0; x <= x1; x += 2) {
      if (!pointInQuad({ x, y }, quad)) continue;
      const o = (y * work.width + x) * 4;
      const px: [number, number, number] = [work.data[o]!, work.data[o + 1]!, work.data[o + 2]!];
      n++;
      if (rgbDist(px, bgRgb) + 4 < rgbDist(px, interior)) table++;
    }
  }
  return n ? table / n : 0;
}

function pointInQuad(p: Pt, q: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i]!, b = q[(i + 1) % 4]!;
    const s = Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
    if (s === 0) continue;
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}

function scaleQuad(q: Quad, k: number): Quad {
  const cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4;
  const cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
  return q.map((p) => ({ x: cx + (p.x - cx) * k, y: cy + (p.y - cy) * k })) as Quad;
}

/** Containment with a 2 px allowance, so quads that share a side (same Hough line) still nest. */
function containsQuad(outer: Quad, inner: Quad): boolean {
  const cx = (inner[0].x + inner[1].x + inner[2].x + inner[3].x) / 4;
  const cy = (inner[0].y + inner[1].y + inner[2].y + inner[3].y) / 4;
  return inner.every((p) => {
    const d = Math.hypot(p.x - cx, p.y - cy) || 1;
    const k = Math.max(0, d - 2) / d;
    return pointInQuad({ x: cx + (p.x - cx) * k, y: cy + (p.y - cy) * k }, outer);
  });
}

/** Intersection-over-union of two convex quads, sampled on a 96x96 grid over their joint box. */
export function quadIoU(a: Quad, b: Quad): number {
  const xs = [...a, ...b].map((p) => p.x);
  const ys = [...a, ...b].map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const n = 96;
  let inter = 0, union = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const p = { x: x0 + ((i + 0.5) * (x1 - x0)) / n, y: y0 + ((j + 0.5) * (y1 - y0)) / n };
      const ia = pointInQuad(p, a), ib = pointInQuad(p, b);
      if (ia && ib) inter++;
      if (ia || ib) union++;
    }
  }
  return union ? inter / union : 0;
}

/** Same object test for a located quad vs. a card-shaped blob whose edges were not straight. */
export const SAME_OBJECT_IOU = 0.7;

export type Candidate = { quad: Quad; support: SideSupport; score: number; area: number };

function quadKey(q: Quad): string {
  const b = QUAD_DEDUP_PX;
  return q.map((p) => `${(p.x / b) | 0},${(p.y / b) | 0}`).join(";");
}

/** Edge-along-side only: the expensive continuation/steady tests are skipped for doomed quads. */
function cheapSupportOk(em: EdgeMap, q: Quad): boolean {
  let min = 1;
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const s = supportAlong(em, q[i]!, q[(i + 1) % 4]!, SIDE_TRIM, 1 - SIDE_TRIM);
    min = Math.min(min, s);
    sum += s;
  }
  return min >= SIDE_SUPPORT_MIN && sum / 4 >= MEAN_SUPPORT_MIN;
}

function candidateScore(support: SideSupport): number {
  return 0.5 * support.min + 0.5 * support.mean + Math.min(1, support.minStep / STEP_FULL_SCORE);
}

function candidates(em: EdgeMap, peaksPerBucket = HOUGH_PEAKS_PER_BUCKET, fast = false): Candidate[] {
  const lines = houghLines(em, peaksPerBucket);
  const minSep = Math.min(em.w, em.h) * 0.08;
  const maxSep = fast ? Math.max(em.w, em.h) * PAIR_SEP_MAX_FRAC : Infinity;
  const pairs: Array<[Line, Line]> = [];
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const a = lines[i]!, b = lines[j]!;
      if (angDiff(a.theta, b.theta) > (PAIR_PARALLEL_DEG * Math.PI) / 180) continue;
      const sep = lineDistance(a, b);
      if (sep < minSep || sep > maxSep) continue;
      pairs.push([a, b]);
    }
  }
  const imgArea = em.w * em.h;
  const out: Candidate[] = [];
  const pad = 2;
  const seen = fast ? new Set<string>() : null;
  for (let i = 0; i < pairs.length; i++) {
    for (let j = i + 1; j < pairs.length; j++) {
      const [a1, a2] = pairs[i]!;
      const [b1, b2] = pairs[j]!;
      const d = angDiff(a1.theta, b1.theta);
      if (Math.abs(d - Math.PI / 2) > (PERP_TOLERANCE_DEG * Math.PI) / 180) continue;
      if (fast) {
        const da = lineDistance(a1, a2);
        const db = lineDistance(b1, b2);
        const short = Math.min(da, db);
        const long = Math.max(da, db);
        if (long < 1) continue;
        if ((Math.abs(short / long - CARD_ASPECT) / CARD_ASPECT) * 100 > ASPECT_SEARCH_MAX_PCT) continue;
      }
      const pts = [intersect(a1, b1), intersect(a1, b2), intersect(a2, b2), intersect(a2, b1)];
      if (pts.some((p) => !p || p.x < -pad || p.y < -pad || p.x > em.w - 1 + pad || p.y > em.h - 1 + pad)) continue;
      const q = orderQuad(pts as Pt[]);
      const area = quadArea(q);
      if (area < AREA_MIN_FRAC * imgArea || area > AREA_MAX_FRAC * imgArea) continue;
      if (aspectErr(q) > ASPECT_SEARCH_MAX_PCT) continue;
      if (!convexWithRightishAngles(q)) continue;
      if (seen) {
        const key = quadKey(q);
        if (seen.has(key)) continue;
        seen.add(key);
      }
      if (fast && !cheapSupportOk(em, q)) continue;
      const support = quadSupport(em, q);
      if (!supportOk(support)) continue;
      out.push({ quad: q, support, area, score: candidateScore(support) });
    }
  }
  return out;
}

/** Weakest side's edge support over nearly its full length (corner arcs excluded). */
export function fullLengthSupport(em: EdgeMap, q: Quad): number {
  let min = 1;
  for (let i = 0; i < 4; i++) min = Math.min(min, supportAlong(em, q[i]!, q[(i + 1) % 4]!, FULL_T0, 1 - FULL_T0));
  return min;
}

/**
 * Push each side outward to the outermost parallel edge within EXPAND_MAX_FRAC of the card's
 * width/height that is an edge end to end with a steady step. Recovers the card edge when the
 * strongest lines found were the print window (busy textures can crowd the card's own sides out
 * of the Hough peaks). The result must still pass the full support test.
 */
function expandSides(em: EdgeMap, cand: Candidate, maxAspectPct = ASPECT_SEARCH_MAX_PCT): Candidate {
  let q = cand.quad.map((p) => ({ ...p })) as Quad;
  const c = { x: (q[0].x + q[1].x + q[2].x + q[3].x) / 4, y: (q[0].y + q[1].y + q[2].y + q[3].y) / 4 };
  for (let i = 0; i < 4; i++) {
    const a = q[i]!, b = q[(i + 1) % 4]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    let nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
    if (nx * (c.x - a.x) + ny * (c.y - a.y) > 0) { nx = -nx; ny = -ny; } // outward
    const across = Math.hypot(q[(i + 2) % 4]!.x - b.x, q[(i + 2) % 4]!.y - b.y);
    const maxOff = Math.max(3, Math.round(across * EXPAND_MAX_FRAC));
    let bestOff = 0;
    for (let o = 2; o <= maxOff; o++) {
      const a2 = { x: a.x + nx * o, y: a.y + ny * o }, b2 = { x: b.x + nx * o, y: b.y + ny * o };
      if (supportAlong(em, a2, b2, FULL_T0, 1 - FULL_T0) < WALK_FULL_SUPPORT) continue;
      if (sideSteady(em, a2, b2, c) == null) continue;
      bestOff = o;
    }
    if (bestOff) {
      const next = q.map((p) => ({ ...p })) as Quad;
      next[i] = { x: a.x + nx * bestOff, y: a.y + ny * bestOff };
      next[(i + 1) % 4] = { x: b.x + nx * bestOff, y: b.y + ny * bestOff };
      q = next;
    }
  }
  if (q.every((p, k) => p.x === cand.quad[k]!.x && p.y === cand.quad[k]!.y)) return cand;
  const support = quadSupport(em, q);
  if (!supportOk(support) || aspectErr(q) > maxAspectPct) return cand;
  return { quad: q, support, area: quadArea(q), score: cand.score };
}

function pick(em: EdgeMap, cands: Candidate[], maxAspectPct = ASPECT_SEARCH_MAX_PCT): Candidate | null {
  if (!cands.length) return null;
  const sorted = [...cands].sort((a, b) => b.score - a.score);
  let best = sorted[0]!;
  // A bordered card's print window is a card-shaped quad inside the card: walk out to the card edge.
  for (let guard = 0; guard < 8; guard++) {
    const inner = best;
    // Step out one ring at a time, and only onto a quad whose sides are edges end to end:
    // a texture line that happens to frame the card has gaps where it crosses the background.
    const ring = sorted
      .filter((c) => c !== inner && c.area > inner.area * 1.02 && containsQuad(c.quad, inner.quad))
      .filter((c) => Math.sqrt(inner.area / c.area) >= NESTED_WINDOW_RATIO)
      .filter((c) => fullLengthSupport(em, c.quad) >= WALK_FULL_SUPPORT)
      .sort((a, b) => a.area - b.area)[0];
    if (ring) {
      best = ring;
      continue;
    }
    // A smaller box inside the card that is a poor card shape (a text box sharing the card's
    // bottom edge, or the print window inside a holo border whose edge breaks up in the foil):
    // take the outermost card-shaped quad around it that is a clearly better card shape and whose
    // sides are edges over most of their length. A well-shaped inner quad (the card itself) is
    // never walked off, because nothing can beat its aspect by ENCLOSING_ASPECT_GAIN_PCT.
    const innerAspect = aspectErr(inner.quad);
    if (innerAspect < ENCLOSING_MIN_INNER_ASPECT_PCT) break;
    const loose = scaleQuad(inner.quad, ENCLOSING_CONTAIN_SCALE);
    const enclosing = sorted
      .filter((c) => c !== inner && c.area > inner.area * 1.02 && containsQuad(c.quad, loose))
      .filter((c) => Math.sqrt(inner.area / c.area) >= ENCLOSING_WINDOW_MIN_RATIO)
      .filter((c) => aspectErr(c.quad) + ENCLOSING_ASPECT_GAIN_PCT <= innerAspect)
      // Every side must be a real card/background step, not a grain line out in the background.
      .filter((c) => c.support.minStep >= ENCLOSING_MIN_STEP)
      .filter((c) => fullLengthSupport(em, c.quad) >= ENCLOSING_FULL_SUPPORT)
      .sort((a, b) => b.area - a.area)[0];
    if (!enclosing) break;
    best = enclosing;
  }
  return expandSides(em, best, maxAspectPct);
}

/**
 * Is `inner` a window inside a bigger quad whose sides are strong object edges end to end and
 * stop at its corners? Such a quad is the real object (of any shape), so `inner` is not the card.
 */
export function enclosedByObject(
  em: EdgeMap,
  all: Candidate[],
  inner: Candidate,
  env: Record<string, string | undefined> = process.env,
  rules: GradeRulesFile = GRADE_RULES,
): boolean {
  const loose = scaleQuad(inner.quad, ENCLOSING_CONTAIN_SCALE);
  const fullMin = enclosedVetoFloorActive(env, rules) ? ENCLOSED_VETO_FULL_SUPPORT : ENCLOSING_FULL_SUPPORT;
  return all.some(
    (c) =>
      c.area > inner.area * ENCLOSED_AREA_MIN &&
      Math.sqrt(inner.area / c.area) >= ENCLOSING_WINDOW_MIN_RATIO &&
      c.support.minStep >= ENCLOSING_MIN_STEP &&
      containsQuad(c.quad, loose) &&
      fullLengthSupport(em, c.quad) >= fullMin &&
      extendedEnds(em, c.quad) === 0,
  );
}

/**
 * Fallback-only: the chosen quad sits inside a larger card-aspect rectangle whose edges are at
 * least as strong. That inner rectangle is a printed border / inset, not the card. Walk out.
 */
function strongerOuterCard(em: EdgeMap, all: Candidate[], inner: Candidate): Candidate | null {
  let found: Candidate | null = null;
  for (const c of all) {
    if (c === inner || c.area < inner.area * ENCLOSED_AREA_MIN) continue;
    if (aspectErr(c.quad) > HELD_CARD_ASPECT_PCT) continue;
    if (!containsQuad(c.quad, inner.quad)) continue;
    if (fullLengthSupport(em, c.quad) < ENCLOSING_FULL_SUPPORT) continue;
    if (c.support.minStep < inner.support.minStep && c.support.mean < inner.support.mean) continue;
    if (!found || c.area > found.area) found = c;
  }
  return found;
}

/**
 * Does `outer` hold a clean card-shaped quad (within HELD_CARD_ASPECT_PCT, edges along
 * HELD_CARD_FULL_SUPPORT of every side, corners that stop) at least HELD_CARD_SCALE_MIN smaller?
 * Then `outer` is a box, toploader or sleeve around the card and is never trusted.
 */
function holdsCardShapedQuad(em: EdgeMap, all: Candidate[], outer: Candidate, scaleMin: number): boolean {
  return all.some(
    (c) =>
      c !== outer &&
      Math.sqrt(outer.area / c.area) >= scaleMin &&
      containsQuad(outer.quad, c.quad) &&
      aspectErr(c.quad) <= HELD_CARD_ASPECT_PCT &&
      supportOk(c.support) &&
      extendedEnds(em, c.quad) === 0 &&
      fullLengthSupport(em, c.quad) >= HELD_CARD_FULL_SUPPORT,
  );
}

/** Largest clean card-shaped quad inside `outer` and at most OFFSHAPE_ADOPT_SCALE_MAX smaller. */
function tightCleanInner(em: EdgeMap, all: Candidate[], outer: Candidate): Candidate | null {
  let found: Candidate | null = null;
  for (const c of all) {
    if (c === outer || Math.sqrt(outer.area / c.area) > OFFSHAPE_ADOPT_SCALE_MAX) continue;
    // The off-shape pick is skewed by the shadow, so a card corner may sit a few px outside it.
    if (!containsQuad(scaleQuad(outer.quad, OFFSHAPE_ADOPT_SLACK), c.quad) || aspectErr(c.quad) > HELD_CARD_ASPECT_PCT) continue;
    if (!supportOk(c.support) || extendedEnds(em, c.quad) !== 0) continue;
    if (fullLengthSupport(em, c.quad) < HELD_CARD_FULL_SUPPORT) continue;
    if (!found || c.area > found.area) found = c;
  }
  return found;
}

/**
 * Same held-card test, looking again inside `outer` only: crop the working raster to the box
 * inside `outer` (inset HELD_CROP_INSET) and search it on its own, so a plain card whose edges
 * were crowded out of the whole-photo line search by the box or holder edges still shows up.
 */
function holdsCardInside(work: Raster, s: number, outer: Candidate, scaleMin: number, mode: EdgeMode = "main"): boolean {
  const xs = outer.quad.map((p) => p.x / s), ys = outer.quad.map((p) => p.y / s);
  const w0 = Math.max(...xs) - Math.min(...xs), h0 = Math.max(...ys) - Math.min(...ys);
  const x0 = Math.max(0, Math.round(Math.min(...xs) + w0 * HELD_CROP_INSET));
  const y0 = Math.max(0, Math.round(Math.min(...ys) + h0 * HELD_CROP_INSET));
  const x1 = Math.min(work.width, Math.round(Math.max(...xs) - w0 * HELD_CROP_INSET));
  const y1 = Math.min(work.height, Math.round(Math.max(...ys) - h0 * HELD_CROP_INSET));
  const cw = x1 - x0, ch = y1 - y0;
  if (cw < 32 || ch < 32) return false;
  const data = new Uint8ClampedArray(cw * ch * 4);
  for (let y = 0; y < ch; y++) {
    const from = ((y0 + y) * work.width + x0) * 4;
    data.set(work.data.subarray(from, from + cw * 4), y * cw * 4);
  }
  const det = detectionEdges({ width: cw, height: ch, data }, mode);
  const outerWorkArea = outer.area / (s * s);
  return listFor(det).some(
    (c) =>
      Math.sqrt(outerWorkArea / (c.area / (det.s * det.s))) >= scaleMin &&
      aspectErr(c.quad) <= HELD_CARD_ASPECT_PCT &&
      supportOk(c.support) &&
      extendedEnds(det.em, c.quad) === 0 &&
      fullLengthSupport(det.em, c.quad) >= HELD_CARD_FULL_SUPPORT,
  );
}

function remapSideResiduals(from: Quad, to: Quad, rms: number[]): [number, number, number, number] {
  const dir = (a: Pt, b: Pt) => {
    const x = b.x - a.x;
    const y = b.y - a.y;
    const n = Math.hypot(x, y) || 1;
    return { x: x / n, y: y / n };
  };
  const out: [number, number, number, number] = [99, 99, 99, 99];
  const used = new Set<number>();
  for (let i = 0; i < 4; i++) {
    const d = dir(to[i]!, to[(i + 1) % 4]!);
    let best = -1;
    let bestDot = -Infinity;
    for (let j = 0; j < 4; j++) {
      if (used.has(j)) continue;
      const s = dir(from[j]!, from[(j + 1) % 4]!);
      const dot = Math.abs(d.x * s.x + d.y * s.y);
      if (dot > bestDot) {
        bestDot = dot;
        best = j;
      }
    }
    if (best >= 0) {
      used.add(best);
      out[i] = rms[best] ?? 99;
    }
  }
  return out;
}

/** Refine each side on the working raster: strongest gradient along the normal, least-squares line. */
function refine(work: Raster, q: Quad): { quad: Quad; residualPx: number; residualPxBySide: [number, number, number, number] } {
  const lum = (x: number, y: number) => {
    const xi = Math.max(0, Math.min(work.width - 1, Math.round(x)));
    const yi = Math.max(0, Math.min(work.height - 1, Math.round(y)));
    const o = (yi * work.width + xi) * 4;
    return [work.data[o]!, work.data[o + 1]!, work.data[o + 2]!] as const;
  };
  const search = Math.max(4, Math.round(Math.max(work.width, work.height) / DET_LONG_PX) * 3);
  const lines: Array<{ x: number; y: number; dx: number; dy: number }> = [];
  const residuals: number[] = [];
  const allDev: number[] = [];
  const sideRms: number[] = [];
  let maxGap = 0;
  const rmsOf = (v: number[]) => Math.sqrt(v.reduce((s, d) => s + d * d, 0) / Math.max(1, v.length));
  const strongestAlong = (px: number, py: number, nx: number, ny: number, o0: number, o1: number) => {
    let bestO = o0, bestG = -1;
    for (let o = o0; o <= o1; o++) {
      const p1 = lum(px + nx * (o - 1), py + ny * (o - 1));
      const p2 = lum(px + nx * (o + 1), py + ny * (o + 1));
      const g = Math.abs(p1[0] - p2[0]) + Math.abs(p1[1] - p2[1]) + Math.abs(p1[2] - p2[2]);
      if (g > bestG) { bestG = g; bestO = o; }
    }
    return bestO;
  };
  for (let s = 0; s < 4; s++) {
    const a = q[s]!, b = q[(s + 1) % 4]!;
    const vx = b.x - a.x, vy = b.y - a.y;
    const len = Math.hypot(vx, vy);
    const nx = -vy / len, ny = vx / len;
    const pts: Pt[] = [];
    const n = Math.max(16, Math.round(len / 4));
    for (let k = 0; k <= n; k++) {
      const t = SIDE_TRIM + ((1 - 2 * SIDE_TRIM) * k) / n;
      const px = a.x + vx * t, py = a.y + vy * t;
      const o = strongestAlong(px, py, nx, ny, -search, search);
      pts.push({ x: px + nx * o, y: py + ny * o });
    }
    let line = fitLine(pts);
    // one robust pass: drop the worst 25% and refit
    const dist = (p: Pt) => Math.abs(line.dx * (p.y - line.y) - line.dy * (p.x - line.x));
    line = fitLine([...pts].sort((p1, p2) => dist(p1) - dist(p2)).slice(0, Math.max(8, Math.round(pts.length * 0.75))));
    const devs = pts.map((p) => Math.min(search, dist(p)));
    allDev.push(...devs);
    // A bite (a thumb, a stand clip) pulls the strongest edge off the line over one stretch of the
    // side. Busy print or holo foil next to the edge pulls single samples off here and there.
    maxGap = Math.max(maxGap, longestRun(devs.map((d) => d > OCCLUDED_DEV_PX)) / devs.length);
    // Second pass: the card edge itself, searched only close to the first line, so a stronger
    // print or foil edge a few pixels inside the card does not count against a straight side.
    const near: Pt[] = [];
    for (let k = 0; k <= n; k++) {
      const t = SIDE_TRIM + ((1 - 2 * SIDE_TRIM) * k) / n;
      const px = a.x + vx * t, py = a.y + vy * t;
      // Offset along the side normal at which this sample crosses the first-pass line.
      const mx = -line.dy, my = line.dx;
      const nm = nx * mx + ny * my;
      const c = Math.abs(nm) < 1e-6 ? 0 : Math.round(-((px - line.x) * mx + (py - line.y) * my) / nm);
      const o = strongestAlong(px, py, nx, ny, c - REFINE_NEAR_PX, c + REFINE_NEAR_PX);
      near.push({ x: px + nx * o, y: py + ny * o });
    }
    let line2 = fitLine(near);
    const dist2 = (p: Pt) => Math.abs(line2.dx * (p.y - line2.y) - line2.dy * (p.x - line2.x));
    const keep2 = [...near].sort((p1, p2) => dist2(p1) - dist2(p2)).slice(0, Math.max(8, Math.round(near.length * 0.75)));
    line2 = fitLine(keep2);
    const keepDevs: number[] = [];
    for (const p of keep2) {
      const d = dist2(p);
      residuals.push(d);
      keepDevs.push(d);
    }
    const gap = longestRun(devs.map((d) => d > OCCLUDED_DEV_PX)) / Math.max(1, devs.length);
    sideRms.push(Math.round((gap >= OCCLUDED_FRAC ? rmsOf(devs) : rmsOf(keepDevs)) * 100) / 100);
    lines.push(line2);
  }
  const corners: Pt[] = [];
  for (let i = 0; i < 4; i++) {
    const l1 = lines[(i + 3) % 4]!, l2 = lines[i]!;
    const det = l1.dx * l2.dy - l1.dy * l2.dx;
    if (Math.abs(det) < 1e-9) return { quad: q, residualPx: 99, residualPxBySide: [99, 99, 99, 99] };
    const t = ((l2.x - l1.x) * l2.dy - (l2.y - l1.y) * l2.dx) / det;
    corners.push({ x: l1.x + t * l1.dx, y: l1.y + t * l1.dy });
  }
  // Straight sides report the robust fit; a side with a bite reports the full residual so occlusion fires.
  const rms = maxGap >= OCCLUDED_FRAC ? rmsOf(allDev) : rmsOf(residuals);
  const ordered = orderQuad(corners);
  return {
    quad: ordered,
    residualPx: Math.round(rms * 100) / 100,
    residualPxBySide: remapSideResiduals(q, ordered, sideRms),
  };
}

/** Longest run of true values, bridging single false samples inside a run. */
function longestRun(flags: boolean[]): number {
  let best = 0, run = 0, miss = 0;
  for (const f of flags) {
    if (f) { run += 1 + miss; miss = 0; }
    else if (run > 0 && miss === 0) miss = 1;
    else { run = 0; miss = 0; }
    best = Math.max(best, run);
  }
  return best;
}

function fitLine(pts: Pt[]): { x: number; y: number; dx: number; dy: number } {
  let mx = 0, my = 0;
  for (const p of pts) { mx += p.x; my += p.y; }
  mx /= pts.length; my /= pts.length;
  let cxx = 0, cyy = 0, cxy = 0;
  for (const p of pts) {
    const dx = p.x - mx, dy = p.y - my;
    cxx += dx * dx; cyy += dy * dy; cxy += dx * dy;
  }
  const th = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  return { x: mx, y: my, dx: Math.cos(th), dy: Math.sin(th) };
}

export type OutlineCheck = { ok: boolean; support: SideSupport };

/** Detection-scale edge map for a working raster, reused by validate + locate. */
export function detectionEdges(work: Raster, mode: EdgeMode = "main"): { em: EdgeMap; s: number; mode: EdgeMode } {
  const long = mode === "lowContrast" ? FALLBACK_DET_LONG_PX : DET_LONG_PX;
  const { r, s } = downscale(work, long);
  return { em: edgeMap(r, mode), s, mode };
}

/** Is `quad` (working-raster coordinates) backed by image edges on all four sides? */
export function validateOutline(det: { em: EdgeMap; s: number }, quad: Quad): OutlineCheck {
  const q = quad.map((p) => ({ x: p.x * det.s, y: p.y * det.s })) as Quad;
  const support = quadSupport(det.em, q);
  return { ok: supportOk(support), support };
}

// Hough + quad search is the slow part; callers may locate twice (tight and wide aspect).
const candidateCache = new WeakMap<EdgeMap, { peaks: number; fast: boolean; cands: Candidate[] }>();

function cachedCandidates(em: EdgeMap, peaks = HOUGH_PEAKS_PER_BUCKET, fast = false): Candidate[] {
  const hit = candidateCache.get(em);
  if (hit && hit.peaks >= peaks && hit.fast === fast) return hit.cands;
  const cands = candidates(em, peaks, fast);
  candidateCache.set(em, { peaks, fast, cands });
  return cands;
}

function listFor(det: { em: EdgeMap; mode?: EdgeMode }): Candidate[] {
  const mode = det.mode ?? "main";
  // (c) pair prefilters on the fallback map only. Faces main already locates never reach this search.
  return cachedCandidates(det.em, HOUGH_PEAKS_PER_BUCKET, mode === "lowContrast");
}

export type SleeveBandParams = {
  scale_min: number;
  scale_max: number;
  uniform_fraction_min: number;
  tone_tolerance: number;
  side_spread_max: number;
  luma_min: number;
  band_trim: number;
};

/**
 * Sleeve-band rule (round 5-6, ON by default; numbers come from grade-rules.json `sleeve_band`, an
 * assumption measured on synthetic images only). Given a trusted outline `quad` (working-raster
 * coordinates), is there a clean card-shaped quad inside it at scale_min..scale_max linear, with a
 * uniform light band between the two on all four sides? Candidates come from the whole-photo list
 * and from a second search on a crop inside the outline (same as holdsCardInside). A sleeve, a
 * toploader or a very light flat border all look like that, so the caller makes the outline
 * non-confident.
 */
export function sleeveBandHit(
  work: Raster,
  det: { em: EdgeMap; s: number; mode?: EdgeMode },
  quad: Quad,
  params: SleeveBandParams,
): boolean {
  const outerEm = quad.map((p) => ({ x: p.x * det.s, y: p.y * det.s })) as Quad;
  const outerArea = quadArea(outerEm);
  for (const c of listFor(det)) {
    const k = Math.sqrt(outerArea / c.area);
    if (k < params.scale_min || k > params.scale_max) continue;
    if (!containsQuad(outerEm, c.quad) || aspectErr(c.quad) > HELD_CARD_ASPECT_PCT) continue;
    if (!supportOk(c.support) || extendedEnds(det.em, c.quad) !== 0) continue;
    if (fullLengthSupport(det.em, c.quad) < HELD_CARD_FULL_SUPPORT) continue;
    const inner = c.quad.map((p) => ({ x: p.x / det.s, y: p.y / det.s })) as Quad;
    if (uniformLightBand(work, quad, inner, k, params)) return true;
  }
  // Second, inside-only candidate search (same crop as holdsCardInside): a crisp sleeve's
  // card edge is often missing from the whole-photo candidate list.
  const xs = quad.map((p) => p.x), ys = quad.map((p) => p.y);
  const w0 = Math.max(...xs) - Math.min(...xs), h0 = Math.max(...ys) - Math.min(...ys);
  const x0 = Math.max(0, Math.round(Math.min(...xs) + w0 * HELD_CROP_INSET));
  const y0 = Math.max(0, Math.round(Math.min(...ys) + h0 * HELD_CROP_INSET));
  const x1 = Math.min(work.width, Math.round(Math.max(...xs) - w0 * HELD_CROP_INSET));
  const y1 = Math.min(work.height, Math.round(Math.max(...ys) - h0 * HELD_CROP_INSET));
  const cw = x1 - x0, ch = y1 - y0;
  if (cw < 32 || ch < 32) return false;
  const data = new Uint8ClampedArray(cw * ch * 4);
  for (let y = 0; y < ch; y++) {
    const from = ((y0 + y) * work.width + x0) * 4;
    data.set(work.data.subarray(from, from + cw * 4), y * cw * 4);
  }
  const d2 = detectionEdges({ width: cw, height: ch, data }, det.mode ?? "main");
  const outerWork = quadArea(quad);
  for (const c of listFor(d2)) {
    const inner = c.quad.map((p) => ({ x: p.x / d2.s + x0, y: p.y / d2.s + y0 })) as Quad;
    const k = Math.sqrt(outerWork / quadArea(inner));
    if (k < params.scale_min || k > params.scale_max) continue;
    if (aspectErr(c.quad) > HELD_CARD_ASPECT_PCT || !supportOk(c.support) || extendedEnds(d2.em, c.quad) !== 0) continue;
    if (fullLengthSupport(d2.em, c.quad) < HELD_CARD_FULL_SUPPORT) continue;
    if (uniformLightBand(work, quad, inner, k, params)) return true;
  }
  return false;
}

function uniformLightBand(work: Raster, outer: Quad, inner: Quad, k: number, p: SleeveBandParams): boolean {
  const bw = k - 1;
  const o = scaleQuad(outer, 1 - (p.band_trim * bw) / k);
  const i = scaleQuad(inner, 1 + p.band_trim * bw);
  const cx = (o[0].x + o[1].x + o[2].x + o[3].x) / 4;
  const cy = (o[0].y + o[1].y + o[2].y + o[3].y) / 4;
  const hist = [0, 1, 2, 3].map(() => new Uint32Array(256));
  const xs = o.map((q) => q.x), ys = o.map((q) => q.y);
  const x0 = Math.max(0, Math.floor(Math.min(...xs))), x1 = Math.min(work.width - 1, Math.ceil(Math.max(...xs)));
  const y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(work.height - 1, Math.ceil(Math.max(...ys)));
  for (let y = y0; y <= y1; y += 2) {
    for (let x = x0; x <= x1; x += 2) {
      const pt = { x, y };
      if (!pointInQuad(pt, o) || pointInQuad(pt, i)) continue;
      // Side = the outer edge whose triangle with the centre holds the pixel.
      let side = -1;
      for (let e = 0; e < 4; e++) {
        const a = o[e]!, b = o[(e + 1) % 4]!;
        const tri = (a.x - cx) * (b.y - cy) - (a.y - cy) * (b.x - cx);
        const u = (a.x - cx) * (y - cy) - (a.y - cy) * (x - cx);
        const v = (x - cx) * (b.y - cy) - (y - cy) * (b.x - cx);
        if (u * tri >= 0 && v * tri >= 0) {
          side = e;
          break;
        }
      }
      if (side < 0) continue;
      const j = (y * work.width + x) * 4;
      const l = Math.round(0.299 * work.data[j]! + 0.587 * work.data[j + 1]! + 0.114 * work.data[j + 2]!);
      hist[side]![l]!++;
    }
  }
  const medians: number[] = [];
  for (const h of hist) {
    let n = 0;
    for (const v of h) n += v;
    if (n < 20) return false;
    let acc = 0, med = 0;
    for (let v = 0; v < 256; v++) {
      acc += h[v]!;
      if (acc * 2 >= n) { med = v; break; }
    }
    let within = 0;
    for (let v = Math.max(0, med - p.tone_tolerance); v <= Math.min(255, med + p.tone_tolerance); v++) within += h[v]!;
    if (within / n < p.uniform_fraction_min) return false;
    medians.push(med);
  }
  const spread = Math.max(...medians) - Math.min(...medians);
  const mean = medians.reduce((a, b) => a + b, 0) / 4;
  return spread <= p.side_spread_max && mean >= p.luma_min;
}

export type LocateOptions = {
  /**
   * Only consider quads within this aspect error of 63.5x88.9 mm. Filtering before the pick lets
   * the card itself win over a higher-scoring wrong quad (a texture line, a card plus its shadow).
   */
  maxAspectPct?: number;
  /** Only consider quads whose sides stop at the corners (extendedEnds == 0). */
  cleanCorners?: boolean;
  /**
   * Working-raster long side of the other face's confident outline. When set, a quad within
   * SIZE_PRIOR_PCT of this length is tried first (same support/aspect/area gates). If that pick
   * fails the gates, the unfiltered pick is used. No prior when the other face is not confident.
   */
  expectedLongSidePx?: number;
  /**
   * Walk out of a printed inner border (a card-aspect rectangle inside a stronger outer card).
   * Only the low-contrast fallback sets this; the main path must stay identical to 505ee487.
   */
  innerBorderLock?: boolean;
};

/** Best confirmed card quad in working-raster coordinates, or null (caller must retake). */
export function locateCard(work: Raster, det = detectionEdges(work), opts: LocateOptions = {}): LocatedCard | null {
  const mode: EdgeMode = "mode" in det && det.mode ? det.mode : "main";
  const lockInner = opts.innerBorderLock ?? mode === "lowContrast";
  const maxAspectPct = Math.min(ASPECT_SEARCH_MAX_PCT, opts.maxAspectPct ?? ASPECT_SEARCH_MAX_PCT);
  const fromList = (all: Candidate[]): LocatedCard | null => {
    let cands = maxAspectPct < ASPECT_SEARCH_MAX_PCT ? all.filter((c) => aspectErr(c.quad) <= maxAspectPct) : all;
    if (opts.cleanCorners) cands = cands.filter((c) => extendedEnds(det.em, c.quad) === 0);
    let sized: Candidate[] | null = null;
    if (opts.expectedLongSidePx != null && opts.expectedLongSidePx > 0) {
      const expectedDet = opts.expectedLongSidePx * det.s;
      sized = cands.filter((c) => matchesLongSidePrior(quadDims(c.quad).height, expectedDet));
    }
    const finish = (best0: Candidate | null): LocatedCard | null => {
      let best = best0;
      // An off-shape pick that sits right around a clean card-shaped quad (at most
      // OFFSHAPE_ADOPT_SCALE_MAX bigger) is the card plus its shadow or a tight holder lip: take the
      // card itself (round 5, GL plain cards on wood: the pick ran along the shadow, 2.5-3.3% off-shape)
      // and test it for a holder like any other pick.
      if (best && aspectErr(best.quad) > HELD_OFFSHAPE_ASPECT_PCT) best = tightCleanInner(det.em, all, best) ?? best;
      if (best && lockInner) best = strongerOuterCard(det.em, all, best) ?? best;
      if (best && opts.cleanCorners && extendedEnds(det.em, best.quad) > 0) best = null;
      if (!best) return null;
      // A window inside a bigger object with real edges (a text box or art box inside a card of
      // another size, a print inside a printout) is never the card, even when it is card-shaped.
      if (enclosedByObject(det.em, all, best)) return null;
      // ...and a quad that holds a clean card-shaped quad clearly smaller than itself is a toploader,
      // sleeve or printed box around the card: never trust the bigger quad (round 4).
      // An off-shape chosen quad (the card plus its shadow, or a toploader a little wider than a card)
      // holding any clean card-shaped quad more than RING_SAME_EDGE_SCALE_MAX smaller is the holder.
      const heldScaleMin = aspectErr(best.quad) > HELD_OFFSHAPE_ASPECT_PCT ? RING_SAME_EDGE_SCALE_MAX : HELD_CARD_SCALE_MIN;
      if (holdsCardShapedQuad(det.em, all, best, heldScaleMin)) return null;
      if (holdsCardInside(work, det.s, best, heldScaleMin, mode)) return null;
      const coarse = best.quad.map((p) => ({ x: p.x / det.s, y: p.y / det.s })) as Quad;
      const refined = refine(work, coarse);
      // Refinement must not walk off the confirmed edges.
      const check = validateOutline(det, refined.quad);
      const quad = check.ok ? refined.quad : coarse;
      const support = check.ok ? check.support : best.support;
      const dims = quadDims(quad);
      return {
        quad,
        support,
        residualPx: check.ok ? refined.residualPx : 99,
        residualPxBySide: check.ok ? refined.residualPxBySide : [99, 99, 99, 99],
        ...dims,
      };
    };
    if (sized && sized.length) {
      const sizedLoc = finish(pick(det.em, sized, maxAspectPct));
      if (sizedLoc) return sizedLoc;
    }
    return finish(pick(det.em, cands, maxAspectPct));
  };
  return fromList(listFor({ em: det.em, mode }));
}
