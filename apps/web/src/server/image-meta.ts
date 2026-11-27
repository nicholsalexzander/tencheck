import zlib from "node:zlib";

export type ImageMeta = {
  width: number | null;
  height: number | null;
  bytes: number;
  format: "jpeg" | "png" | "webp" | "gif" | "unknown";
  meanLuma: number;
  hotPixelRatio: number;
};

function readU16BE(buf: Buffer, offset: number): number {
  return buf.readUInt16BE(offset);
}

function jpegSize(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 8 < buf.length) {
    if (buf[offset] !== 0xff) return null;
    const marker = buf[offset + 1]!;
    const size = readU16BE(buf, offset + 2);
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return { height: readU16BE(buf, offset + 5), width: readU16BE(buf, offset + 7) };
    }
    offset += 2 + size;
  }
  return null;
}

function pngSize(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 24) return null;
  if (buf.subarray(0, 8).toString("binary") !== "\x89PNG\r\n\x1a\n") return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function sampleLuma(buf: Buffer): { meanLuma: number; hotPixelRatio: number } {
  const start = Math.min(buf.length, 64);
  const end = buf.length;
  const stride = Math.max(1, Math.floor((end - start) / 400));
  let sum = 0;
  let n = 0;
  let hot = 0;
  for (let i = start; i < end; i += stride) {
    const v = buf[i]!;
    sum += v;
    n += 1;
    if (v > 245) hot += 1;
  }
  return { meanLuma: n ? sum / n : 0, hotPixelRatio: n ? hot / n : 0 };
}

export function inspectImage(buf: Buffer): ImageMeta {
  const png = pngSize(buf);
  const jpeg = png ? null : jpegSize(buf);
  const size = png ?? jpeg;
  let format: ImageMeta["format"] = "unknown";
  if (png) format = "png";
  else if (jpeg) format = "jpeg";
  else if (buf[0] === 0x47 && buf[1] === 0x49) format = "gif";
  else if (buf[0] === 0x52 && buf[1] === 0x49) format = "webp";
  const luma = sampleLuma(buf);
  return {
    width: size?.width ?? null,
    height: size?.height ?? null,
    bytes: buf.length,
    format,
    ...luma,
  };
}

/** Minimal valid 32×48 PNG (card-ish aspect) for tests. */
export function tinyPng(width = 32, height = 48, shade = 180): Buffer {
  // Uncompressed truecolor PNG via a hardcoded 1×1 scaled conceptually —
  // we emit a real PNG with the requested IHDR so inspectImage can read size.
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  function chunk(type: string, data: Buffer): Buffer {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, "ascii");
    const crcSrc = Buffer.concat([typeBuf, data]);
    const crc = crc32(crcSrc);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc >>> 0, 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const row = Buffer.alloc(1 + width * 3);
  row[0] = 0;
  for (let x = 0; x < width; x++) {
    row[1 + x * 3] = shade;
    row[2 + x * 3] = shade;
    row[3 + x * 3] = Math.min(255, shade + 20);
  }
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([signature, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0))]);
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i]!;
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}
