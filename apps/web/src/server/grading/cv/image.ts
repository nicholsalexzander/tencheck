import { PNG } from "pngjs";
import jpeg from "jpeg-js";

export type Raster = {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
};

export function decodeImage(buf: Buffer): Raster {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    const png = PNG.sync.read(buf);
    return { width: png.width, height: png.height, data: png.data };
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8) {
    const jpg = jpeg.decode(buf, { useTArray: true });
    return { width: jpg.width, height: jpg.height, data: jpg.data };
  }
  throw new Error("Unsupported image format (need PNG or JPEG)");
}

export function encodePng(raster: Raster): Buffer {
  const png = new PNG({ width: raster.width, height: raster.height });
  png.data.set(raster.data);
  return PNG.sync.write(png);
}

export function encodeJpeg(raster: Raster, quality = 65): Buffer {
  const data = Buffer.from(raster.data);
  return Buffer.from(jpeg.encode({ data, width: raster.width, height: raster.height }, quality).data);
}

export function toGray(raster: Raster): Float64Array {
  const n = raster.width * raster.height;
  const gray = new Float64Array(n);
  const d = raster.data;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    gray[i] = 0.299 * (d[o] ?? 0) + 0.587 * (d[o + 1] ?? 0) + 0.114 * (d[o + 2] ?? 0);
  }
  return gray;
}

export function lumaAt(raster: Raster, x: number, y: number): number {
  const o = (y * raster.width + x) * 4;
  const d = raster.data;
  return 0.299 * (d[o] ?? 0) + 0.587 * (d[o + 1] ?? 0) + 0.114 * (d[o + 2] ?? 0);
}

export function cloneRaster(raster: Raster): Raster {
  return { width: raster.width, height: raster.height, data: new Uint8ClampedArray(raster.data) };
}
