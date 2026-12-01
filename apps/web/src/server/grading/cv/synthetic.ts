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

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const rx = dx * Math.cos(-rotate) - dy * Math.sin(-rotate);
      const ry = dx * Math.sin(-rotate) + dy * Math.cos(-rotate);
      const lx = rx + cardW / 2;
      const ly = ry + cardH / 2;
      if (lx < 0 || ly < 0 || lx >= cardW || ly >= cardH) continue;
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
