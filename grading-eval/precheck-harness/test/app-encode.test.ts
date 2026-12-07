import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import sharp from "sharp";
import { appEncode, downscaleSize, SCAN_JPEG_QUALITY, SCAN_MAX_BYTES_PER_IMAGE, SCAN_MAX_LONG_EDGE_PX, SCAN_OVERSIZE_LADDER } from "../src/app-encode.ts";

async function solid(w: number, h: number, opts: { noise?: boolean; orientation?: number; alpha?: boolean } = {}): Promise<Buffer> {
  const ch = opts.alpha ? 4 : 3;
  const data = Buffer.alloc(w * h * ch);
  let s = 12345;
  for (let i = 0; i < data.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; data[i] = opts.noise ? s >>> 24 : (i % ch === 0 ? 200 : 90); }
  if (opts.alpha) for (let i = 3; i < data.length; i += 4) data[i] = 0; // fully transparent
  let img = sharp(data, { raw: { width: w, height: h, channels: ch as 3 | 4 } });
  if (opts.orientation) img = img.withMetadata({ orientation: opts.orientation });
  return img.jpeg({ quality: 95 }).toBuffer().then(async (b) => (opts.alpha ? sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer() : b));
}

test("constants mirror packages/shared/src/image-downscale.ts", () => {
  const p = resolve(import.meta.dirname, "../../../packages/shared/src/image-downscale.ts");
  if (!existsSync(p)) return; // harness checked out without the monorepo: nothing to compare against
  const src = readFileSync(p, "utf8");
  assert.equal(Number(/SCAN_MAX_LONG_EDGE_PX = (\d+)/.exec(src)![1]), SCAN_MAX_LONG_EDGE_PX);
  assert.equal(Number(/SCAN_JPEG_QUALITY = ([\d.]+)/.exec(src)![1]), SCAN_JPEG_QUALITY);
  assert.equal(Number(/SCAN_MAX_BYTES_PER_IMAGE = ([\d_]+)/.exec(src)![1]!.replace(/_/g, "")), SCAN_MAX_BYTES_PER_IMAGE);
  const ladder = [...src.matchAll(/\{ maxLongEdge: (\d+), compress: ([\d.]+) \}/g)].map((m) => ({ maxLongEdge: Number(m[1]), compress: Number(m[2]) }));
  assert.deepEqual(ladder, [...SCAN_OVERSIZE_LADDER]);
});

test("downscaleSize caps the long edge at 2400 and never upscales", () => {
  assert.deepEqual(downscaleSize(3024, 4032), { width: 1800, height: 2400, didScale: true });
  assert.deepEqual(downscaleSize(4032, 3024), { width: 2400, height: 1800, didScale: true });
  assert.deepEqual(downscaleSize(588, 1024), { width: 588, height: 1024, didScale: false });
  assert.deepEqual(downscaleSize(2400, 1200), { width: 2400, height: 1200, didScale: false });
});

test("appEncode: 3024x4032 -> 1800x2400 JPEG at quality 72", async () => {
  const e = await appEncode(await solid(3024, 4032));
  assert.deepEqual([e.width, e.height, e.quality], [1800, 2400, 0.72]);
  const m = await sharp(e.jpeg).metadata();
  assert.deepEqual([m.format, m.width, m.height], ["jpeg", 1800, 2400]);
  assert.equal(e.steps.length, 1);
});

test("appEncode: a small shot is not upscaled but is still re-encoded as JPEG", async () => {
  const png = await sharp({ create: { width: 588, height: 1024, channels: 3, background: "#888" } }).png().toBuffer();
  const e = await appEncode(png);
  const m = await sharp(e.jpeg).metadata();
  assert.deepEqual([m.format, m.width, m.height], ["jpeg", 588, 1024]);
});

test("appEncode: EXIF orientation is baked in and EXIF is dropped", async () => {
  const e = await appEncode(await solid(120, 60, { orientation: 6 }));
  const m = await sharp(e.jpeg).metadata();
  assert.deepEqual([m.width, m.height], [60, 120]);
  assert.equal(m.exif, undefined);
  assert.ok((m.orientation ?? 1) === 1);
});

test("appEncode: 4:2:0 chroma by default (SOF0 sampling 0x22), 4:4:4 when asked", async () => {
  const sof = (b: Buffer) => { let i = 2; while (i < b.length) { const mk = b[i + 1]!; if (mk === 0xc0 || mk === 0xc2) return b[i + 11]!; i += 2 + b.readUInt16BE(i + 2); } throw new Error("no SOF"); };
  const src = await solid(200, 200, { noise: true });
  assert.equal(sof((await appEncode(src)).jpeg), 0x22);
  assert.equal(sof((await appEncode(src, { chromaSubsampling: "4:4:4" })).jpeg), 0x11);
});

test("appEncode: alpha is flattened to white (iOS JPEG has no alpha)", async () => {
  const e = await appEncode(await solid(64, 64, { alpha: true }));
  const { data } = await sharp(e.jpeg).raw().toBuffer({ resolveWithObject: true });
  assert.ok(data[0]! > 245 && data[1]! > 245 && data[2]! > 245);
});

test("appEncode: over 1.2 MB steps down the ladder from the original capture", async () => {
  const noisy = await solid(2400, 1800, { noise: true });
  const e = await appEncode(noisy);
  assert.ok(e.steps.length >= 2, `expected the ladder to run, got ${JSON.stringify(e.steps)}`);
  assert.equal(e.steps[0]!.quality, 0.72);
  assert.deepEqual(e.steps.slice(1).map((s) => [s.maxLongEdge, s.quality]), SCAN_OVERSIZE_LADDER.slice(0, e.steps.length - 1).map((s) => [s.maxLongEdge, s.compress]));
  const last = e.steps.at(-1)!;
  assert.ok(last.bytes <= SCAN_MAX_BYTES_PER_IMAGE || e.steps.length === 1 + SCAN_OVERSIZE_LADDER.length);
  assert.ok(e.steps.slice(1).every((s, i) => s.bytes <= e.steps[i]!.bytes + 1), "each ladder step must not grow the file");
});

test("appEncode: quality option changes output size monotonically (q65 < q72 < q80)", async () => {
  const src = await solid(800, 800, { noise: true });
  const [a, b, c] = await Promise.all([0.65, 0.72, 0.8].map((q) => appEncode(src, { quality: q })));
  assert.ok(a!.jpeg.length < b!.jpeg.length && b!.jpeg.length < c!.jpeg.length);
});

test("appEncode: capture pass (0.85 then 0.72) differs from the single pass", async () => {
  const src = await solid(300, 300, { noise: true });
  const [single, dbl] = await Promise.all([appEncode(src), appEncode(src, { captureQuality: 0.85 })]);
  assert.notDeepEqual(single.jpeg, dbl.jpeg);
});
