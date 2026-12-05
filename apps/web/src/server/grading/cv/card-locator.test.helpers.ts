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

