import { type Quad } from "./card-locator";
import { decodeImage, encodePng, type Raster } from "./image";
import { syntheticCardPng } from "./synthetic";

export const W = 1600;
export const H = 1200;

/** Deterministic hash noise in [0, 1). */
function noise(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Wood-like busy surround: warm stripes with waviness and fine noise, plus board seams. */
export function woodRaster(w = W, h = H): Raster {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const grain = Math.sin((y + 9 * Math.sin(x / 70)) / 5.5) * 0.5 + 0.5;
      const seam = y % 300 < 3 ? -45 : 0;
      const n = (noise(x, y, 7) - 0.5) * 24;
      const base = 120 + grain * 55 + n + seam;
      const o = (y * w + x) * 4;
      data[o] = base * 1.15;
      data[o + 1] = base * 0.82;
      data[o + 2] = base * 0.5;
      data[o + 3] = 255;
    }
  }
  return { width: w, height: h, data };
}

export function paste(dst: Raster, src: Raster, ox: number, oy: number): void {
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      const s = (y * src.width + x) * 4;
      const d = ((oy + y) * dst.width + (ox + x)) * 4;
      dst.data[d] = src.data[s]!;
      dst.data[d + 1] = src.data[s + 1]!;
      dst.data[d + 2] = src.data[s + 2]!;
    }
  }
}

export function fillRect(dst: Raster, x0: number, y0: number, x1: number, y1: number, rgb: [number, number, number]): void {
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const d = (y * dst.width + x) * 4;
      dst.data[d] = rgb[0];
      dst.data[d + 1] = rgb[1];
      dst.data[d + 2] = rgb[2];
    }
  }
}

export type ClothCardKind = "light_border" | "dark_border" | "pokemon_back";
export type ClothHold =
  | "bare"
  | "toploader_1.03"
  | "toploader_1.06"
  | "toploader_1.12"
  | "sleeve"
  | "print_window"
  | "print_4x6";

const TABLE_RGB: [number, number, number] = [214, 72, 118];
const PLASTIC_RGB: [number, number, number] = [168, 174, 180];
const SLEEVE_RGB: [number, number, number] = [228, 226, 220];
const PRINT_PAGE_RGB: [number, number, number] = [250, 248, 242];
const PRINT_CARD_HAIRLINE: [number, number, number] = [42, 38, 34];
const SLAB_LABEL_RGB: [number, number, number] = [232, 230, 224];
const PRINT_WINDOW_SCALE = 1.22;
const PRINT_4X6_SCALE = 1.55;

function clothBackground(W: number, H: number): Raster {
  const data = new Uint8ClampedArray(W * H * 4);
  const clothInsetX = Math.max(24, Math.round(W * 0.02));
  const clothBottom = H - Math.max(80, Math.round(H * 0.05));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      const onCloth = x >= clothInsetX && x < W - clothInsetX && y < clothBottom;
      if (onCloth) {
        const n = (noise(x, y, 19) - 0.5) * 6;
        data[o] = 48 + n;
        data[o + 1] = 44 + n;
        data[o + 2] = 52 + n;
      } else {
        data[o] = TABLE_RGB[0];
        data[o + 1] = TABLE_RGB[1];
        data[o + 2] = TABLE_RGB[2];
      }
      data[o + 3] = 255;
    }
  }
  return { width: W, height: H, data };
}

function cardRaster(kind: ClothCardKind, cardW: number, cardH: number): Raster {
  const dither = kind === "dark_border" ? 4 : 18;
  if (kind === "dark_border") {
    return decodeImage(
      syntheticCardPng({
        width: cardW,
        height: cardH,
        margin: 0,
        variant: "dark_border",
        left: 36,
        right: 32,
        top: 34,
        bottom: 32,
        borderDither: dither,
      }),
    );
  }
  if (kind === "pokemon_back") {
    return decodeImage(
      syntheticCardPng({
        width: cardW,
        height: cardH,
        margin: 0,
        face: "back",
        left: 36,
        right: 32,
        top: 34,
        bottom: 32,
        borderDither: dither,
      }),
    );
  }
  return decodeImage(
    syntheticCardPng({
      width: cardW,
      height: cardH,
      margin: 0,
      face: "front",
      left: 36,
      right: 32,
      top: 34,
      bottom: 32,
      borderDither: dither,
    }),
  );
}

function rectQuad(x0: number, y0: number, x1: number, y1: number): Quad {
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
}

function rimSpec(dst: Raster, x0: number, y0: number, x1: number, y1: number, t: number, rgb: [number, number, number]): void {
  fillRect(dst, x0, y0, x1, y0 + t, rgb);
  fillRect(dst, x0, y1 - t, x1, y1, rgb);
  fillRect(dst, x0, y0, x0 + t, y1, rgb);
  fillRect(dst, x1 - t, y0, x1, y1, rgb);
}

/**
 * Light-bordered card on a dark cloth that covers most of a 3:4 frame and touches
 * the top edge, over a contrasting pink/red table visible as side and bottom strips.
 * Recreates scan 14f3f129 geometry: the flood-fill blob is cloth+card, frame-touching.
 */
export function cardOnDarkClothOverTable(opts: {
  face?: "front" | "back";
  kind?: ClothCardKind;
  hold?: ClothHold;
  /** Source upload size. Default 1200×1600 (working raster of a 2400×3200 upload). */
  width?: number;
  height?: number;
  /** Card height as a fraction of the frame. Front 0.81, back 0.78. */
  heightFrac: number;
  leftFrac: number;
  topFrac: number;
}): { png: Buffer; gt: Quad; outer?: Quad } {
  const W = opts.width ?? 1200;
  const H = opts.height ?? 1600;
  const hold = opts.hold ?? "bare";
  const kind = opts.kind ?? (opts.face === "back" ? "pokemon_back" : "light_border");
  let heightFrac = opts.heightFrac;
  let leftFrac = opts.leftFrac;
  let topFrac = opts.topFrac;
  // A 4×6 print of the card is ~1.55× taller: shrink the card so the paper still sits on the cloth.
  if (hold === "print_4x6") {
    heightFrac = Math.min(heightFrac, 0.52);
    topFrac = Math.max(topFrac, 0.12);
    leftFrac = Math.max(leftFrac, 0.16);
  }
  if (hold === "print_window") {
    heightFrac = Math.min(heightFrac, 0.64);
    topFrac = Math.max(topFrac, 0.1);
    leftFrac = Math.max(leftFrac, 0.14);
  }
  const cardH = Math.round(heightFrac * H);
  const cardW = Math.round((cardH * 63.5) / 88.9);
  const ox = Math.round(leftFrac * W);
  const oy = Math.round(topFrac * H);
  const card = cardRaster(kind, cardW, cardH);
  const bg = clothBackground(W, H);
  const gt = rectQuad(ox, oy, ox + cardW, oy + cardH);
  let outer: Quad | undefined;

  const clothBottom = H - Math.max(80, Math.round(H * 0.05));
  const framePad = 24;
  const clampOuter = (x0: number, y0: number, x1: number, y1: number): { x0: number; y0: number; x1: number; y1: number } => {
    const w = x1 - x0;
    const h = y1 - y0;
    let nx0 = x0;
    let ny0 = y0;
    if (nx0 < framePad) nx0 = framePad;
    if (ny0 < framePad) ny0 = framePad;
    if (nx0 + w > W - framePad) nx0 = Math.max(framePad, W - framePad - w);
    if (ny0 + h > clothBottom - framePad) ny0 = Math.max(framePad, clothBottom - framePad - h);
    return { x0: nx0, y0: ny0, x1: nx0 + w, y1: ny0 + h };
  };

  if (hold === "bare") {
    paste(bg, card, ox, oy);
  } else if (hold === "print_window") {
    const k = PRINT_WINDOW_SCALE;
    const ow = Math.round(cardW * k);
    const oh = Math.round(cardH * k);
    const c = clampOuter(ox - Math.round((ow - cardW) / 2), oy - Math.round((oh - cardH) / 2), ox - Math.round((ow - cardW) / 2) + ow, oy - Math.round((oh - cardH) / 2) + oh);
    fillRect(bg, c.x0, c.y0, c.x1, c.y1, PRINT_PAGE_RGB);
    rimSpec(bg, c.x0, c.y0, c.x1, c.y1, 6, [48, 42, 36]);
    rimSpec(bg, ox - 1, oy - 1, ox + cardW + 1, oy + cardH + 1, 1, PRINT_CARD_HAIRLINE);
    paste(bg, card, ox, oy);
    outer = rectQuad(c.x0, c.y0, c.x1, c.y1);
  } else if (hold === "print_4x6") {
    const oh = Math.round(cardH * PRINT_4X6_SCALE);
    const ow = Math.round((oh * 4) / 6);
    const c = clampOuter(ox - Math.round((ow - cardW) / 2), oy - Math.round((oh - cardH) / 2), ox - Math.round((ow - cardW) / 2) + ow, oy - Math.round((oh - cardH) / 2) + oh);
    fillRect(bg, c.x0, c.y0, c.x1, c.y1, PRINT_PAGE_RGB);
    rimSpec(bg, c.x0, c.y0, c.x1, c.y1, 8, [52, 46, 40]);
    rimSpec(bg, ox - 1, oy - 1, ox + cardW + 1, oy + cardH + 1, 1, PRINT_CARD_HAIRLINE);
    paste(bg, card, ox, oy);
    outer = rectQuad(c.x0, c.y0, c.x1, c.y1);
  } else {
    const k =
      hold === "toploader_1.03"
        ? 1.03
        : hold === "toploader_1.06"
          ? 1.06
          : hold === "toploader_1.12"
            ? 1.12
            : 1.06;
    const ow = Math.round(cardW * k);
    const oh = Math.round(cardH * k);
    const oxx = ox - Math.round((ow - cardW) / 2);
    const oyy = oy - Math.round((oh - cardH) / 2);
    const body = hold === "sleeve" ? SLEEVE_RGB : PLASTIC_RGB;
    fillRect(bg, oxx, oyy, oxx + ow, oyy + oh, body);
    if (hold !== "sleeve") {
      rimSpec(bg, oxx, oyy, oxx + ow, oyy + oh, 3, [210, 214, 218]);
      const labelH = Math.max(28, Math.round(cardW * 0.16));
      const labelY0 = oyy + oh + 2;
      const labelY1 = Math.min(labelY0 + labelH, clothBottom - 8);
      if (labelY1 > labelY0 + 8) fillRect(bg, oxx, labelY0, oxx + ow, labelY1, SLAB_LABEL_RGB);
    }
    rimSpec(bg, ox - 2, oy - 2, ox + cardW + 2, oy + cardH + 2, 2, [255, 255, 255]);
    paste(bg, card, ox, oy);
    outer = rectQuad(oxx, oyy, oxx + ow, oyy + oh);
  }

  return { png: encodePng(bg), gt, outer };
}

/** A standard card about half the frame height, centred on wood. */
export function cardOnWood(): { png: Buffer; gt: Quad } {
  const cardH = 640;
  const cardW = Math.round((cardH * 63.5) / 88.9);
  const card = decodeImage(syntheticCardPng({ width: cardW, height: cardH, margin: 0, left: 30, right: 26, top: 28, bottom: 26 }));
  const bg = woodRaster();
  const ox = Math.round((W - cardW) / 2);
  const oy = Math.round((H - cardH) / 2);
  paste(bg, card, ox, oy);
  const gt: Quad = [
    { x: ox, y: oy },
    { x: ox + cardW, y: oy },
    { x: ox + cardW, y: oy + cardH },
    { x: ox, y: oy + cardH },
  ];
  return { png: encodePng(bg), gt };
}

