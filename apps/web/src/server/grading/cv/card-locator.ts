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
 * Every constant here is image processing, not a grade threshold. A quad that
 * does not have edges on all four sides is never returned: the caller retakes
 * the photo instead of measuring a wrong outline.
 */
import type { Raster } from "./image";

export type Pt = { x: number; y: number };
export type Quad = [Pt, Pt, Pt, Pt];

const DET_LONG_PX = 640;
/** Edge pixel: NMS max with Sobel magnitude at least this (0-255 scale, ×4 kernel weight). */
const EDGE_MAG_MIN = 28;
const EDGE_PERCENTILE = 0.8;
const HOUGH_THETA_SLACK_DEG = 2;
const HOUGH_PEAKS = 36;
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
export const MEAN_SUPPORT_MIN = 0.65;
/** An edge that keeps going past both corners means the side is something else's edge (a stand lip). */
const CONTINUATION_SUPPORT = 0.6;
/** Nested quads: an inner quad this large relative to the outer one is the card's own print window. */
const NESTED_WINDOW_RATIO = 0.78;
const CARD_ASPECT = 63.5 / 88.9;

type EdgeMap = {
  w: number;
  h: number;
  /** 1 = edge pixel after NMS. */
  edge: Uint8Array;
  /** Gradient direction in radians, [0, π). */
  dir: Float32Array;
  mag: Float32Array;
};

export type SideSupport = { sides: number[]; min: number; mean: number; continued: boolean };

export type LocatedCard = {
  quad: Quad;
  support: SideSupport;
  residualPx: number;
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

export function edgeMap(r: Raster): EdgeMap {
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
  return { w, h, edge, dir, mag };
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

export function quadSupport(em: EdgeMap, q: Quad): SideSupport {
  const sides: number[] = [];
  let continued = false;
  for (let i = 0; i < 4; i++) {
    const a = q[i]!;
    const b = q[(i + 1) % 4]!;
    sides.push(supportAlong(em, a, b, SIDE_TRIM, 1 - SIDE_TRIM));
    const before = supportAlong(em, a, b, -0.22, -0.05);
    const after = supportAlong(em, a, b, 1.05, 1.22);
    if (before >= CONTINUATION_SUPPORT && after >= CONTINUATION_SUPPORT) continued = true;
  }
  const min = Math.min(...sides);
  const mean = sides.reduce((s, v) => s + v, 0) / 4;
  return { sides, min, mean, continued };
}

export function supportOk(s: SideSupport): boolean {
  return s.min >= SIDE_SUPPORT_MIN && s.mean >= MEAN_SUPPORT_MIN && !s.continued;
}

type Line = { rho: number; theta: number; votes: number };

function houghLines(em: EdgeMap): Line[] {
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
  const kept: Line[] = [];
  for (const p of peaks) {
    if (kept.some((k) => angDiff(k.theta, p.theta) < (4 * Math.PI) / 180 && lineDistance(k, p) < 6)) continue;
    kept.push(p);
    if (kept.length >= HOUGH_PEAKS) break;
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

function containsQuad(outer: Quad, inner: Quad): boolean {
  return inner.every((p) => pointInQuad(p, outer));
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

type Candidate = { quad: Quad; support: SideSupport; score: number; area: number };

function candidates(em: EdgeMap): Candidate[] {
  const lines = houghLines(em);
  const minSep = Math.min(em.w, em.h) * 0.08;
  const pairs: Array<[Line, Line]> = [];
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const a = lines[i]!, b = lines[j]!;
      if (angDiff(a.theta, b.theta) > (PAIR_PARALLEL_DEG * Math.PI) / 180) continue;
      if (lineDistance(a, b) < minSep) continue;
      pairs.push([a, b]);
    }
  }
  const imgArea = em.w * em.h;
  const out: Candidate[] = [];
  const pad = 2;
  for (let i = 0; i < pairs.length; i++) {
    for (let j = i + 1; j < pairs.length; j++) {
      const [a1, a2] = pairs[i]!;
      const [b1, b2] = pairs[j]!;
      const d = angDiff(a1.theta, b1.theta);
      if (Math.abs(d - Math.PI / 2) > (PERP_TOLERANCE_DEG * Math.PI) / 180) continue;
      const pts = [intersect(a1, b1), intersect(a1, b2), intersect(a2, b2), intersect(a2, b1)];
      if (pts.some((p) => !p || p.x < -pad || p.y < -pad || p.x > em.w - 1 + pad || p.y > em.h - 1 + pad)) continue;
      const q = orderQuad(pts as Pt[]);
      const area = quadArea(q);
      if (area < AREA_MIN_FRAC * imgArea || area > AREA_MAX_FRAC * imgArea) continue;
      if (aspectErr(q) > ASPECT_SEARCH_MAX_PCT) continue;
      if (!convexWithRightishAngles(q)) continue;
      const support = quadSupport(em, q);
      if (!supportOk(support)) continue;
      out.push({ quad: q, support, area, score: 0.5 * support.min + 0.5 * support.mean });
    }
  }
  return out;
}

function pick(cands: Candidate[]): Candidate | null {
  if (!cands.length) return null;
  const sorted = [...cands].sort((a, b) => b.score - a.score);
  let best = sorted[0]!;
  // A bordered card's print window is a card-shaped quad inside the card: walk out to the card edge.
  for (let guard = 0; guard < 8; guard++) {
    const outer = sorted
      .filter((c) => c !== best && c.area > best.area * 1.02 && containsQuad(c.quad, best.quad))
      .filter((c) => Math.sqrt(best.area / c.area) >= NESTED_WINDOW_RATIO)
      .sort((a, b) => b.area - a.area)[0];
    if (!outer) break;
    best = outer;
  }
  return best;
}

/** Refine each side on the working raster: strongest gradient along the normal, least-squares line. */
function refine(work: Raster, q: Quad): { quad: Quad; residualPx: number } {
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
  let maxGap = 0;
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
      let bestO = 0, bestG = -1;
      for (let o = -search; o <= search; o++) {
        const p1 = lum(px + nx * (o - 1), py + ny * (o - 1));
        const p2 = lum(px + nx * (o + 1), py + ny * (o + 1));
        const g = Math.abs(p1[0] - p2[0]) + Math.abs(p1[1] - p2[1]) + Math.abs(p1[2] - p2[2]);
        if (g > bestG) { bestG = g; bestO = o; }
      }
      pts.push({ x: px + nx * bestO, y: py + ny * bestO });
    }
    let line = fitLine(pts);
    // one robust pass: drop the worst 25% and refit
    const dist = (p: Pt) => Math.abs(line.dx * (p.y - line.y) - line.dy * (p.x - line.x));
    const keep = [...pts].sort((p1, p2) => dist(p1) - dist(p2)).slice(0, Math.max(8, Math.round(pts.length * 0.75)));
    line = fitLine(keep);
    for (const p of keep) residuals.push(dist(p));
    const devs = pts.map((p) => Math.min(search, dist(p)));
    allDev.push(...devs);
    maxGap = Math.max(maxGap, devs.filter((d) => d > OCCLUDED_DEV_PX).length / devs.length);
    lines.push(line);
  }
  const corners: Pt[] = [];
  for (let i = 0; i < 4; i++) {
    const l1 = lines[(i + 3) % 4]!, l2 = lines[i]!;
    const det = l1.dx * l2.dy - l1.dy * l2.dx;
    if (Math.abs(det) < 1e-9) return { quad: q, residualPx: 99 };
    const t = ((l2.x - l1.x) * l2.dy - (l2.y - l1.y) * l2.dx) / det;
    corners.push({ x: l1.x + t * l1.dx, y: l1.y + t * l1.dy });
  }
  const rmsOf = (v: number[]) => Math.sqrt(v.reduce((s, d) => s + d * d, 0) / Math.max(1, v.length));
  // Straight sides report the robust fit; a side with a bite reports the full residual so occlusion fires.
  const rms = maxGap >= OCCLUDED_FRAC ? rmsOf(allDev) : rmsOf(residuals);
  return { quad: orderQuad(corners), residualPx: Math.round(rms * 100) / 100 };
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
export function detectionEdges(work: Raster): { em: EdgeMap; s: number } {
  const { r, s } = downscale(work, DET_LONG_PX);
  return { em: edgeMap(r), s };
}

/** Is `quad` (working-raster coordinates) backed by image edges on all four sides? */
export function validateOutline(det: { em: EdgeMap; s: number }, quad: Quad): OutlineCheck {
  const q = quad.map((p) => ({ x: p.x * det.s, y: p.y * det.s })) as Quad;
  const support = quadSupport(det.em, q);
  return { ok: supportOk(support), support };
}

/** Best confirmed card quad in working-raster coordinates, or null (caller must retake). */
export function locateCard(work: Raster, det = detectionEdges(work)): LocatedCard | null {
  const best = pick(candidates(det.em));
  if (!best) return null;
  const coarse = best.quad.map((p) => ({ x: p.x / det.s, y: p.y / det.s })) as Quad;
  const refined = refine(work, coarse);
  // Refinement must not walk off the confirmed edges.
  const check = validateOutline(det, refined.quad);
  const quad = check.ok ? refined.quad : coarse;
  const support = check.ok ? check.support : best.support;
  const dims = quadDims(quad);
  return { quad, support, residualPx: check.ok ? refined.residualPx : 99, ...dims };
}
