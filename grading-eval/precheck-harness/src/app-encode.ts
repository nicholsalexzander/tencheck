/**
 * Offline replica of the app's upload encode: apps/mobile/lib/prepare-photo.ts (expo-image-manipulator).
 *
 * What the app does (PR #27, 8530d2c2): the capture is a JPEG at quality 0.85 (library-picker.ts);
 * prepareScanPhoto() resizes ONLY when the long edge is over 2400 px (downscaleSize: never upscales),
 * then ALWAYS re-encodes as JPEG at 0.72, even when no resize is needed; EXIF orientation is baked in
 * and EXIF is dropped. If the file is over 1.2 MB it re-encodes from the original capture down the
 * oversize ladder (2400/0.6, 2000/0.6, 1600/0.55).
 *
 * NOT verified: the iOS encoder (Apple ImageIO) is not byte-identical to libjpeg. Chroma subsampling at
 * 0.72 on iOS and the resize filter are assumptions (4:2:0, Lanczos3). Column flips are a sensitivity
 * signal, not a proof of what an iPhone upload decodes to.
 *
 * The constants below mirror packages/shared/src/image-downscale.ts. They live in this one block, and
 * test/app-encode.test.ts fails when they drift from that file.
 */
import sharp from "sharp";

export const SCAN_MAX_LONG_EDGE_PX = 2400;
export const SCAN_JPEG_QUALITY = 0.72;
export const SCAN_MAX_BYTES_PER_IMAGE = 1_200_000;
export const SCAN_OVERSIZE_LADDER: readonly { maxLongEdge: number; compress: number }[] = [
  { maxLongEdge: 2400, compress: 0.6 },
  { maxLongEdge: 2000, compress: 0.6 },
  { maxLongEdge: 1600, compress: 0.55 },
];
/** library-picker.ts: cameraCaptureOptions / libraryPickerOptions quality. */
export const CAPTURE_JPEG_QUALITY = 0.85;

export type DownscaleSize = { width: number; height: number; didScale: boolean };

/** Same arithmetic as downscaleSize() in packages/shared/src/image-downscale.ts. */
export function downscaleSize(width: number, height: number, maxLongEdge = SCAN_MAX_LONG_EDGE_PX): DownscaleSize {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const longEdge = Math.max(w, h);
  if (longEdge <= maxLongEdge) return { width: w, height: h, didScale: false };
  const scale = maxLongEdge / longEdge;
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)), didScale: true };
}

export type EncodeStep = { maxLongEdge: number; quality: number; width: number; height: number; bytes: number };
export type AppEncoded = { jpeg: Buffer; width: number; height: number; quality: number; steps: EncodeStep[] };
export type AppEncodeOptions = {
  quality?: number;
  /** Encode the capture as a JPEG first (the camera/picker 0.85 pass) before the app encode. */
  captureQuality?: number;
  chromaSubsampling?: "4:2:0" | "4:4:4";
  maxBytes?: number;
};

type Raw = { data: Buffer; width: number; height: number };

async function toUpright(input: Buffer): Promise<Raw> {
  // rotate() with no args applies EXIF orientation; flatten() drops alpha onto white (iOS JPEG has none).
  const { data, info } = await sharp(input).rotate().flatten({ background: "#ffffff" }).toColourspace("srgb").removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

async function jpegOf(raw: Raw, q: number, chroma: "4:2:0" | "4:4:4", resizeTo?: { width: number; height: number }): Promise<Buffer> {
  let img = sharp(raw.data, { raw: { width: raw.width, height: raw.height, channels: 3 } });
  if (resizeTo) img = img.resize(resizeTo.width, resizeTo.height, { kernel: "lanczos3", fit: "fill" });
  return img.jpeg({ quality: Math.round(q * 100), chromaSubsampling: chroma, mozjpeg: false, progressive: false, optimizeCoding: false }).toBuffer();
}

/** prepareScanPhoto() for one image. `input` is the capture file's bytes (any format sharp reads). */
export async function appEncode(input: Buffer, opts: AppEncodeOptions = {}): Promise<AppEncoded> {
  const quality = opts.quality ?? SCAN_JPEG_QUALITY;
  const chroma = opts.chromaSubsampling ?? "4:2:0";
  const maxBytes = opts.maxBytes ?? SCAN_MAX_BYTES_PER_IMAGE;
  let capture = await toUpright(input);
  if (opts.captureQuality != null) {
    const pre = await jpegOf(capture, opts.captureQuality, chroma);
    capture = await toUpright(pre);
  }
  const encodeAt = async (maxLongEdge: number, q: number): Promise<EncodeStep & { jpeg: Buffer }> => {
    const size = downscaleSize(capture.width, capture.height, maxLongEdge);
    const jpeg = await jpegOf(capture, q, chroma, size.didScale ? size : undefined);
    return { maxLongEdge, quality: q, width: size.width, height: size.height, bytes: jpeg.length, jpeg };
  };
  let last = await encodeAt(SCAN_MAX_LONG_EDGE_PX, quality);
  const steps: EncodeStep[] = [strip(last)];
  if (last.bytes > maxBytes) {
    // Lower quality before shrinking; each step starts from the original capture (prepare-photo.ts).
    for (const step of SCAN_OVERSIZE_LADDER) {
      last = await encodeAt(step.maxLongEdge, step.compress);
      steps.push(strip(last));
      if (last.bytes <= maxBytes) break;
    }
  }
  return { jpeg: last.jpeg, width: last.width, height: last.height, quality: last.quality, steps };
}

function strip(s: EncodeStep & { jpeg: Buffer }): EncodeStep {
  const { jpeg: _j, ...rest } = s;
  return rest;
}
