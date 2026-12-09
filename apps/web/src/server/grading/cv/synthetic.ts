import { PNG } from "pngjs";

/** Image fixtures for the JSON must_not_reject cases (names are the short local aliases). */
export type SyntheticMustNotReject =
  | "holo_foil"
  | "borderless_full_art"
  | "dark_border"
  | "glare"
  | "tilt"
  | "cream_vintage"
  | "etched_foil";

export type SyntheticCardVariant =
  | "standard"
  | SyntheticMustNotReject
  | "reject_not_card_like"
  | "reject_screen"
  | "reject_screen_grid"
  | "reject_holder";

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
  /**
   * Extra hash grain on the cream/stock border, ±this many luma. Default 4. Cloth-scene
   * cards use a higher value so a printed border does not look like the sleeve-band rule's
   * uniform light ring (that rule is on by default in production).
   */
  borderDither?: number;
  /**
   * Surface / identity fixture. Defaults to the existing sports-card print.
   * Reject variants are true-rejects for CV pre-checks; must-not-reject names
   * match `cv_prechecks.must_not_reject`.
   */
  variant?: SyntheticCardVariant;
};

const CARD_MM = { w: 63.5, h: 88.9 };
const CARD_H = 1760;
const CARD_W = Math.round((CARD_H * CARD_MM.w) / CARD_MM.h);

export const PHYSICAL_CARD_PX = { width: CARD_W, height: CARD_H };

export const MUST_NOT_REJECT_VARIANTS: SyntheticMustNotReject[] = [
  "holo_foil",
  "borderless_full_art",
  "dark_border",
  "glare",
  "tilt",
  "cream_vintage",
  "etched_foil",
];

function hash32(x: number, y: number, salt = 0): number {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + salt;
  n = (n ^ (n >>> 13)) | 0;
  return n >>> 0;
}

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

function variantDefaults(variant: SyntheticCardVariant | undefined, face: "front" | "back"): {
  cream: [number, number, number];
  print: [number, number, number];
  left?: number;
  right?: number;
  top?: number;
  bottom?: number;
  rotateDeg?: number;
  glare?: { x: number; y: number; r: number };
} {
  const cream: [number, number, number] = face === "back" ? [214, 204, 184] : [236, 228, 210];
  const print: [number, number, number] = face === "back" ? [28, 48, 92] : [18, 42, 110];
  switch (variant) {
    case "borderless_full_art":
      return { cream, print, left: 0, right: 0, top: 0, bottom: 0 };
    case "dark_border":
      return { cream: [10, 10, 12], print };
    case "cream_vintage":
      return { cream: [228, 210, 178], print: [118, 92, 64] };
    case "glare":
      return { cream, print };
    case "tilt":
      return { cream, print, rotateDeg: 2.5 };
    default:
      return { cream, print };
  }
}

function printColor(
  variant: SyntheticCardVariant | undefined,
  lx: number,
  ly: number,
  print: [number, number, number],
): [number, number, number] {
  if (variant === "reject_not_card_like") {
    return print;
  }
  if (variant === "reject_screen") {
    const t = Math.floor(lx) % 3;
    if (t === 0) return [230, 20, 20];
    if (t === 1) return [20, 230, 20];
    return [20, 20, 230];
  }
  if (variant === "reject_screen_grid") {
    const z =
      128 +
      40 * Math.sin((2 * Math.PI * 18 * lx) / 512) +
      40 * Math.sin((2 * Math.PI * 18 * ly) / 512);
    const v = Math.max(0, Math.min(255, z));
    return [v, v, v];
  }
  if (variant === "holo_foil") {
    const sparkle = hash32(Math.floor(lx), Math.floor(ly), 7) % 19 === 0;
    const hatch = hash32(Math.floor(lx / 11), Math.floor(ly / 13), 4) % 11 === 0;
    if (sparkle) {
      const h = hash32(Math.floor(lx), Math.floor(ly), 99) % 360;
      const a = (h / 60) % 6;
      const x = 1 - Math.abs((a % 2) - 1);
      const i = Math.floor(a);
      const rgb =
        i === 0
          ? [1, x, 0]
          : i === 1
            ? [x, 1, 0]
            : i === 2
              ? [0, 1, x]
              : i === 3
                ? [0, x, 1]
                : i === 4
                  ? [x, 0, 1]
                  : [1, 0, x];
      return [Math.round(rgb[0]! * 255), Math.round(rgb[1]! * 255), Math.round(rgb[2]! * 255)];
    }
    return [
      Math.min(255, print[0] + (hatch ? 48 : 0)),
      Math.min(255, print[1] + (hatch ? 48 : 0)),
      Math.min(255, print[2] + (hatch ? 48 : 0)),
    ];
  }
  if (variant === "etched_foil") {
    const etch = (Math.floor(lx) + Math.floor(ly)) % 11 < 2;
    if (etch) return [210, 214, 220];
    const grain = (hash32(Math.floor(lx), Math.floor(ly), 11) % 31) - 15;
    return [
      Math.min(255, Math.max(0, print[0] + grain)),
      Math.min(255, Math.max(0, print[1] + grain)),
      Math.min(255, Math.max(0, print[2] + grain)),
    ];
  }
  // Irregular ink blobs plus unstructured grain — not a periodic 2D ruling.
  const blob = hash32(Math.floor(lx / 17), Math.floor(ly / 13), 5) % 6 === 0;
  const boost = variant === "cream_vintage" ? 28 : 48;
  const grain = (hash32(Math.floor(lx), Math.floor(ly), 11) % 31) - 15;
  return [
    Math.min(255, Math.max(0, print[0] + (blob ? boost : 0) + grain)),
    Math.min(255, Math.max(0, print[1] + (blob ? Math.round(boost * 0.6) : 0) + grain)),
    Math.min(255, Math.max(0, print[2] + (blob ? Math.round(boost * 0.3) : 0) + grain)),
  ];
}

function paintHolderFrame(
  data: Uint8Array,
  width: number,
  height: number,
  margin: number,
  rotateDeg: number,
): void {
  if (rotateDeg) return;
  // Plastic stays within SEGMENT_LUMA_DELTA of the table so inspect fits the
  // card (inner contour). Specular sits on the inner rim, next to the card.
  const wall = Math.max(36, Math.min(80, margin - 8));
  const spec = 10;
  const ox0 = margin - wall;
  const oy0 = margin - wall;
  const ox1 = width - margin + wall;
  const oy1 = height - margin + wall;
  const hr = 54;
  const hg = 58;
  const hb = 62;
  fillRect(data, width, ox0, oy0, margin, oy1, hr, hg, hb);
  fillRect(data, width, width - margin, oy0, ox1, oy1, hr, hg, hb);
  fillRect(data, width, ox0, oy0, ox1, margin, hr, hg, hb);
  fillRect(data, width, ox0, height - margin, ox1, oy1, hr, hg, hb);
  fillRect(data, width, margin - spec, margin - spec, width - margin + spec, margin, 255, 255, 255);
  fillRect(data, width, margin - spec, height - margin, width - margin + spec, height - margin + spec, 255, 255, 255);
  fillRect(data, width, margin - spec, margin - spec, margin, height - margin + spec, 255, 255, 255);
  fillRect(data, width, width - margin, margin - spec, width - margin + spec, height - margin + spec, 255, 255, 255);
}

/** Deterministic synthetic trading-card PNG for CV and hybrid walkthrough tests. */
export function syntheticCardPng(opts: SyntheticCardOpts = {}): Buffer {
  const variant = opts.variant ?? "standard";
  const face = opts.face ?? "front";
  const defaults = variantDefaults(variant, face);
  const width = opts.width ?? 560;
  const height = opts.height ?? 780;
  const png = new PNG({ width, height });
  const data = png.data;
  fillRect(data, width, 0, 0, width, height, 36, 40, 48);
  if (opts.empty) {
    return PNG.sync.write(png);
  }

  const margin = opts.margin ?? 30;
  const rotateDeg = opts.rotateDeg ?? defaults.rotateDeg ?? 0;
  const rotate = (rotateDeg * Math.PI) / 180;
  const cardW = width - margin * 2;
  const cardH = height - margin * 2;
  const cx = width / 2;
  const cy = height / 2;
  const left = opts.left ?? defaults.left ?? 58;
  const right = opts.right ?? defaults.right ?? 42;
  const top = opts.top ?? defaults.top ?? 52;
  const bottom = opts.bottom ?? defaults.bottom ?? 48;
  const cream = defaults.cream;
  const print = defaults.print;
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
      if (variant === "reject_not_card_like") {
        setPx(data, width, x, y, 168, 168, 168);
        continue;
      }
      const onPrint = lx >= left && lx < cardW - right && ly >= top && ly < cardH - bottom;
      if (onPrint) {
        const [r, g, b] = printColor(variant, lx, ly, print);
        setPx(data, width, x, y, r, g, b);
      } else {
        const amp = opts.borderDither ?? 4;
        const span = 2 * amp + 1;
        const grain = (hash32(Math.floor(lx), Math.floor(ly), 13) % span) - amp;
        const hatch = amp > 4 && (Math.floor(lx) + Math.floor(ly)) % 3 === 0 ? 10 : 0;
        setPx(
          data,
          width,
          x,
          y,
          Math.min(255, Math.max(0, cream[0] + grain - hatch)),
          Math.min(255, Math.max(0, cream[1] + grain - hatch)),
          Math.min(255, Math.max(0, cream[2] + grain - hatch)),
        );
      }
    }
  }

  if (variant === "reject_holder") {
    paintHolderFrame(data, width, height, margin, rotateDeg);
  }

  const glare =
    opts.glare ??
    (variant === "glare"
      ? { x: margin + 24, y: margin + 24, r: Math.max(28, Math.round(Math.min(cardW, cardH) * 0.04)) }
      : undefined);
  if (glare) {
    const { x: gx, y: gy, r } = glare;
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

/** Physical-aspect (63.5×88.9 mm) card that passes CV shape gates. */
export function physicalCardPng(opts: SyntheticCardOpts = {}): Buffer {
  const variant = opts.variant ?? "standard";
  const rotateDeg = opts.rotateDeg ?? (variant === "tilt" ? 2.5 : 0);
  const margin = opts.margin ?? (rotateDeg ? 240 : 80);
  return syntheticCardPng({
    left: 55,
    right: 45,
    top: 52,
    bottom: 48,
    cornerRadiusMm: 3.175,
    ...opts,
    variant,
    rotateDeg,
    width: CARD_W + margin * 2,
    height: CARD_H + margin * 2,
    margin,
  });
}
