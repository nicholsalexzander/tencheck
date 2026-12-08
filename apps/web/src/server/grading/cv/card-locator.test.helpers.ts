import { type Quad } from "./card-locator";
import { decodeImage, encodeJpeg, encodePng, type Raster } from "./image";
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

/** Rec.601 luma of an sRGB triple. */
export function lumaRgb(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

export function cardQuad(ox: number, oy: number, cardW: number, cardH: number): Quad {
  return [
    { x: ox, y: oy },
    { x: ox + cardW, y: oy },
    { x: ox + cardW, y: oy + cardH },
    { x: ox, y: oy + cardH },
  ];
}

function placeCard(bg: Raster, cardH = 640, cardOpts: Parameters<typeof syntheticCardPng>[0] = {}): { png: Buffer; gt: Quad; cardW: number; cardH: number } {
  const cardW = Math.round((cardH * 63.5) / 88.9);
  const card = decodeImage(
    syntheticCardPng({ width: cardW, height: cardH, margin: 0, left: 30, right: 26, top: 28, bottom: 26, ...cardOpts }),
  );
  const ox = Math.round((bg.width - cardW) / 2);
  const oy = Math.round((bg.height - cardH) / 2);
  paste(bg, card, ox, oy);
  return { png: encodePng(bg), gt: cardQuad(ox, oy, cardW, cardH), cardW, cardH };
}

/** Cool light grey, similar luma to a cream card so luminance-only edges disappear. */
export function greyRaster(w = W, h = H, rgb: [number, number, number] = [208, 210, 214]): Raster {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const n = (noise(x, y, 2) - 0.5) * 4;
      const o = (y * w + x) * 4;
      data[o] = rgb[0] + n;
      data[o + 1] = rgb[1] + n;
      data[o + 2] = rgb[2] + n;
      data[o + 3] = 255;
    }
  }
  return { width: w, height: h, data };
}

/**
 * Light tan/brown cardboard: corrugated flutes plus fine noise. Tuned so corner luma sits
 * within SEGMENT_LUMA_DELTA (22) of cream stock — brightness flood-fill cannot split them.
 */
export function cardboardRaster(w = W, h = H): Raster {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const flute = Math.sin(x / 9.5) * 7;
      const n = (noise(x, y, 3) - 0.5) * 8;
      const o = (y * w + x) * 4;
      data[o] = 240 + flute + n;
      data[o + 1] = 205 + flute * 0.55 + n;
      data[o + 2] = 155 + flute * 0.25 + n * 0.4;
      data[o + 3] = 255;
    }
  }
  return { width: w, height: h, data };
}

/** Flat dark surround — high luma contrast, few extra Hough lines. */
export function darkRaster(w = W, h = H, rgb: [number, number, number] = [28, 28, 32]): Raster {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    data[o] = rgb[0];
    data[o + 1] = rgb[1];
    data[o + 2] = rgb[2];
    data[o + 3] = 255;
  }
  return { width: w, height: h, data };
}

/** A standard card about half the frame height, centred on wood. */
export function cardOnWood(): { png: Buffer; gt: Quad } {
  return placeCard(woodRaster());
}

/** Same card on a dark field (fast confident outline for size-prior tests). */
export function cardOnDark(): { png: Buffer; gt: Quad } {
  return placeCard(darkRaster());
}

/** Light-bordered card on a cool light-grey table (prod football-card failure). */
export function faintCardOnGrey(): { png: Buffer; gt: Quad } {
  return placeCard(greyRaster(), 640, { variant: "cream_vintage", left: 18, right: 16, top: 16, bottom: 14 });
}

/** Cream card on tan/brown cardboard (prod 0c3e692e failure). */
export function cardOnCardboard(): { png: Buffer; gt: Quad } {
  return placeCard(cardboardRaster(), 640, { left: 28, right: 24, top: 24, bottom: 22 });
}

/**
 * Sports-back inner printed border: a card-aspect window ~0.71× the card (IoU ≈ 0.5).
 * The locator must keep the outer card, never the inner rectangle.
 */
export function cardBackInnerBorder(): { png: Buffer; gt: Quad; inner: Quad } {
  const { png, gt, cardW, cardH } = placeCard(darkRaster(), 720);
  const img = decodeImage(png);
  const ox = gt[0].x;
  const oy = gt[0].y;
  const iw = Math.round(cardW * 0.71);
  const ih = Math.round(cardH * 0.71);
  const inner = cardQuad(ox + Math.round((cardW - iw) / 2), oy + Math.round((cardH - ih) / 2), iw, ih);
  fillRect(img, inner[0].x, inner[0].y, inner[2].x, inner[2].y, [28, 32, 44]);
  fillRect(img, inner[0].x + 10, inner[0].y + 10, inner[2].x - 10, inner[2].y - 10, [214, 204, 192]);
  return { png: encodePng(img), gt, inner };
}

/** Opaque sleeve ~1.08× the card with a uniform light band — sleeve-band should veto the sleeve outline. */
export function cardInOpaqueSleeve(): { png: Buffer; gt: Quad; sleeve: Quad } {
  const bg = darkRaster();
  const cardH = 640;
  const cardW = Math.round((cardH * 63.5) / 88.9);
  const scale = 1.08;
  const sw = Math.round(cardW * scale);
  const sh = Math.round(cardH * scale);
  const sox = Math.round((bg.width - sw) / 2);
  const soy = Math.round((bg.height - sh) / 2);
  fillRect(bg, sox, soy, sox + sw, soy + sh, [236, 236, 240]);
  const placed = placeCard(bg, cardH);
  return { png: placed.png, gt: placed.gt, sleeve: cardQuad(sox, soy, sw, sh) };
}

/** Tight crop of a card photographed off a screen (RGB subpixel triad). */
export function screenshotCropCard(): Buffer {
  return placeCard(darkRaster(), 640, { variant: "reject_screen" }).png;
}

/**
 * A 4x6 photo-paper print (aspect ~6.7% off 63.5x88.9) on cardboard, with a smaller card
 * centred on the print. Fallback must not lock onto the print-plus-table rectangle.
 */
export function cardOn4x6Print(): { png: Buffer; gt: Quad; print: Quad } {
  const bg = cardboardRaster();
  const cardH = 480;
  const printH = Math.round(cardH * 1.5);
  const printW = Math.round(printH * (4 / 6));
  const px = Math.round((bg.width - printW) / 2);
  const py = Math.round((bg.height - printH) / 2);
  fillRect(bg, px, py, px + printW, py + printH, [248, 244, 236]);
  const placed = placeCard(bg, cardH);
  return { png: placed.png, gt: placed.gt, print: cardQuad(px, py, printW, printH) };
}

/**
 * Card in a 1.06× toploader on cardboard (GL modern__toploader1.06). Holder luma sits next to
 * the cardboard so flood-fill does not snap to the plastic; fallback must not promote it.
 */
export function cardInToploader(): { png: Buffer; gt: Quad; holder: Quad } {
  const bg = cardboardRaster();
  const cardH = 640;
  const cardW = Math.round((cardH * 63.5) / 88.9);
  const scale = 1.06;
  const hw = Math.round(cardW * scale);
  const hh = Math.round(cardH * scale);
  const hx = Math.round((bg.width - hw) / 2);
  const hy = Math.round((bg.height - hh) / 2);
  fillRect(bg, hx, hy, hx + hw, hy + hh, [236, 208, 168]);
  const placed = placeCard(bg, cardH);
  return { png: placed.png, gt: placed.gt, holder: cardQuad(hx, hy, hw, hh) };
}

/**
 * A 2.5×3.5 crop of a card photographed off a screen, JPEG-encoded. The photo is the screenshot
 * filling the frame (GL gate_rescue_screenshot_crop_2p5x3p5). Fallback must not promote it.
 */
export function screenshotCropJpeg(quality = 72): Buffer {
  const placed = placeCard(darkRaster(), 640, { variant: "reject_screen" });
  const img = decodeImage(placed.png);
  const x0 = Math.round(placed.gt[0].x);
  const y0 = Math.round(placed.gt[0].y);
  const w = Math.round(placed.gt[2].x) - x0;
  const h = Math.round(placed.gt[2].y) - y0;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const s = ((y0 + y) * img.width + (x0 + x)) * 4;
      const d = (y * w + x) * 4;
      data[d] = img.data[s]!;
      data[d + 1] = img.data[s + 1]!;
      data[d + 2] = img.data[s + 2]!;
      data[d + 3] = 255;
    }
  }
  return encodeJpeg({ width: w, height: h, data }, quality);
}

/**
 * Pokémon-like layout used as a no-wrong-outline fixture: a card-shaped art box (Nidoqueen
 * inset) plus a card-shaped text box sharing the bottom edge (Zorua). The locator must keep
 * the outer card, never either inner rectangle.
 */
export function pokemonLikeCardOnWood(): { png: Buffer; gt: Quad; art: Quad; text: Quad } {
  const { png, gt, cardW, cardH } = placeCard(woodRaster(), 720);
  const img = decodeImage(png);
  const ox = gt[0].x;
  const oy = gt[0].y;
  const artW = Math.round(cardW * 0.7);
  const artH = Math.round(cardH * 0.7);
  const art: Quad = cardQuad(ox + Math.round((cardW - artW) / 2), oy + Math.round(cardH * 0.06), artW, artH);
  fillRect(img, art[0].x, art[0].y, art[2].x, art[2].y, [42, 86, 48]);
  fillRect(img, art[0].x + 16, art[0].y + 16, art[2].x - 16, art[2].y - 16, [186, 92, 48]);
  const textW = Math.round(cardW * 0.72);
  const textH = Math.round(cardH * 0.72);
  const text: Quad = cardQuad(ox + Math.round((cardW - textW) / 2), oy + cardH - textH - Math.round(cardH * 0.03), textW, textH);
  fillRect(img, text[0].x, text[0].y, text[2].x, text[2].y, [248, 244, 220]);
  fillRect(img, text[0].x + 10, text[0].y + 10, text[2].x - 10, text[2].y - 10, [36, 40, 48]);
  return { png: encodePng(img), gt, art, text };
}

