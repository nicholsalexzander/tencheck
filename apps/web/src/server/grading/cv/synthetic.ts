import { PNG } from "pngjs";

export type SyntheticCardOpts = {
  width?: number;
  height?: number;
  margin?: number;
  /** Border widths in pixels on the card itself. */
  left?: number;
  right?: number;
  top?: number;
  bottom?: number;
  rotateDeg?: number;
  blurRadius?: number;
  glare?: { x: number; y: number; r: number };
  empty?: boolean;
  face?: "front" | "back";
  /** Physical corner radius in millimetres (standard sports/TCG is 1/8" = 3.175). */
  cornerRadiusMm?: number;
  /** Bite a straight edge so residual/occlusion can fire. */
  occlude?: { edge: "left" | "right" | "top" | "bottom"; depthPx: number; spanFrac?: number };
  /** Trapezoid taper: top width = cardW * (1 - keystonePct/100). */
  keystonePct?: number;
};

function setPx(data: Uint8Array, w: number, x: number, y: number, r: number, g: number, b: number): void {
  if (x < 0 || y < 0 || x >= w) return;
  const o = (y * w + x) * 4;
  if (o + 3 >= data.length) return;
  data[o] = r;
  data[o + 1] = g;
  data[o + 2] = b;
  data[o + 3] = 255;
}

function fillRect(
  data: Uint8Array,
  w: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
  g: number,
  b: number,
): void {
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) setPx(data, w, x, y, r, g, b);
  }
}

function insideRoundedRect(lx: number, ly: number, w: number, h: number, r: number): boolean {
  if (lx < 0 || ly < 0 || lx >= w || ly >= h) return false;
  if (r <= 0) return true;
  const inX = lx >= r && lx < w - r;
  const inY = ly >= r && ly < h - r;
  if (inX || inY) return true;
  const cx = lx < r ? r : w - r;
  const cy = ly < r ? r : h - r;
  const dx = lx - cx;
  const dy = ly - cy;
  return dx * dx + dy * dy <= r * r;
}

function occludedLocal(
  lx: number,
  ly: number,
  w: number,
  h: number,
  spec: NonNullable<SyntheticCardOpts["occlude"]>,
): boolean {
  const along = spec.edge === "left" || spec.edge === "right" ? ly : lx;
  const length = spec.edge === "left" || spec.edge === "right" ? h : w;
  const span = (spec.spanFrac ?? 0.35) * length;
  const mid = length / 2;
  if (along < mid - span / 2 || along > mid + span / 2) return false;
  if (spec.edge === "right") return lx >= w - spec.depthPx;
  if (spec.edge === "left") return lx < spec.depthPx;
  if (spec.edge === "top") return ly < spec.depthPx;
  return ly >= h - spec.depthPx;
}

function boxBlur(data: Uint8Array, w: number, h: number, radius: number): void {
  if (radius <= 0) return;
  const src = Uint8Array.from(data);
  const r = radius;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let n = 0;
      for (let dy = -r; dy <= r; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -r; dx <= r; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          const o = (yy * w + xx) * 4;
          sr += src[o] ?? 0;
          sg += src[o + 1] ?? 0;
          sb += src[o + 2] ?? 0;
          n += 1;
        }
      }
      const o = (y * w + x) * 4;
      data[o] = sr / n;
      data[o + 1] = sg / n;
      data[o + 2] = sb / n;
      data[o + 3] = 255;
    }
  }
}

/** Deterministic synthetic trading-card PNG for CV and hybrid walkthrough tests. */
export function syntheticCardPng(opts: SyntheticCardOpts = {}): Buffer {
  const width = opts.width ?? 560;
  const height = opts.height ?? 780;
  const png = new PNG({ width, height });
  const data = png.data;
  fillRect(data, width, 0, 0, width, height, 36, 40, 48);
  if (opts.empty) {
    return PNG.sync.write(png);
  }

  const margin = opts.margin ?? 30;
  const rotate = ((opts.rotateDeg ?? 0) * Math.PI) / 180;
  const cardW = width - margin * 2;
  const cardH = height - margin * 2;
  const cx = width / 2;
  const cy = height / 2;
  const left = opts.left ?? 58;
  const right = opts.right ?? 42;
  const top = opts.top ?? 52;
  const bottom = opts.bottom ?? 48;

  const cream = opts.face === "back" ? [214, 204, 184] : [236, 228, 210];
  const print = opts.face === "back" ? [28, 48, 92] : [18, 42, 110];
  const longMm = 88.9;
  const radiusPx =
    opts.cornerRadiusMm && opts.cornerRadiusMm > 0
      ? (opts.cornerRadiusMm / longMm) * Math.max(cardW, cardH)
      : 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const rx = dx * Math.cos(-rotate) - dy * Math.sin(-rotate);
      const ry = dx * Math.sin(-rotate) + dy * Math.cos(-rotate);
      const lx = rx + cardW / 2;
      const ly = ry + cardH / 2;
      if (!insideRoundedRect(lx, ly, cardW, cardH, radiusPx)) continue;
      if (opts.keystonePct && opts.keystonePct > 0) {
        const k = opts.keystonePct / 100;
        const t = ly / Math.max(cardH, 1);
        const half = (cardW / 2) * (1 - k + k * t);
        if (Math.abs(lx - cardW / 2) > half) continue;
      }
      if (opts.occlude && occludedLocal(lx, ly, cardW, cardH, opts.occlude)) continue;
      const onPrint = lx >= left && lx < cardW - right && ly >= top && ly < cardH - bottom;
      if (onPrint) {
        const hatch = Math.floor(lx) % 9 === 0 || Math.floor(ly) % 6 === 0;
        setPx(
          data,
          width,
          x,
          y,
          Math.min(255, print[0]! + (hatch ? 48 : 0)),
          Math.min(255, print[1]! + (hatch ? 48 : 0)),
          Math.min(255, print[2]! + (hatch ? 48 : 0)),
        );
      } else setPx(data, width, x, y, cream[0]!, cream[1]!, cream[2]!);
    }
  }

  if (opts.glare) {
    const { x: gx, y: gy, r } = opts.glare;
    for (let y = gy - r; y <= gy + r; y++) {
      for (let x = gx - r; x <= gx + r; x++) {
        const d2 = (x - gx) * (x - gx) + (y - gy) * (y - gy);
        if (d2 <= r * r) setPx(data, width, x, y, 255, 255, 255);
      }
    }
  }

  if (opts.blurRadius) boxBlur(data, width, height, opts.blurRadius);
  return PNG.sync.write(png);
}
