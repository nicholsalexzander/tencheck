/**
 * Phone-size fixtures: 3024x4032 composites built from the existing synthetic must-pass sources, with exact
 * ground truth (the card rectangle is placed by this generator). Generated at run time into images/phone/
 * (git-ignored: ~10 MB each as PNG). Backgrounds mirror assemble_images.py (flat dark, flat cream, busy
 * sinusoid + noise); the busy noise uses a deterministic mulberry32 PRNG, so it is NOT byte-identical to the
 * numpy original. The upscaled card is soft; these rows test outline location, not sharpness.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

export const PHONE_W = 3024;
export const PHONE_H = 4032;

export type PhoneFixture = { case_id: string; file: string; expected: "pass"; quad: [number, number][]; source: string };

type Bg = "dark" | "cream" | "busy";
const SPECS: { id: string; src: string; crop?: [number, number, number, number]; bg: Bg; width: number; dx: number; dy: number }[] = [
  { id: "phone_modern_dark_62", src: "images/modern/modern_2.5x3.5_tight.png", bg: "dark", width: 0.62, dx: 0, dy: 0 },
  { id: "phone_modern_cream_50", src: "images/modern/modern_2.5x3.5_tight.png", bg: "cream", width: 0.5, dx: -0.06, dy: 0.04 },
  { id: "phone_inksparse_dark_62", src: "images/modern/inksparse_back_tight.png", bg: "dark", width: 0.62, dx: 0.03, dy: -0.03 },
  { id: "phone_standard_busy_50", src: "images/synthetic/standard.png", crop: [80, 80, 1257, 1760], bg: "busy", width: 0.5, dx: 0.05, dy: 0.02 },
  { id: "phone_modern_busy_40", src: "images/modern/modern_2.5x3.5_tight.png", bg: "busy", width: 0.4, dx: -0.1, dy: -0.08 },
  { id: "phone_standard_cream_62", src: "images/synthetic/standard.png", crop: [80, 80, 1257, 1760], bg: "cream", width: 0.62, dx: 0, dy: 0.02 },
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function background(kind: Bg): Buffer {
  const buf = Buffer.alloc(PHONE_W * PHONE_H * 3);
  if (kind !== "busy") {
    const c = kind === "dark" ? [40, 40, 40] : [200, 200, 195];
    for (let i = 0; i < PHONE_W * PHONE_H; i++) { buf[i * 3] = c[0]!; buf[i * 3 + 1] = c[1]!; buf[i * 3 + 2] = c[2]!; }
    return buf;
  }
  const rnd = mulberry32(20261207);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  for (let y = 0; y < PHONE_H; y++) {
    for (let x = 0; x < PHONE_W; x++) {
      const o = (y * PHONE_W + x) * 3;
      buf[o] = clamp(80 + 40 * Math.sin(x / 18) + 30 * Math.cos(y / 13) + 12 * gauss());
      buf[o + 1] = clamp(90 + 50 * Math.sin((x + y) / 22) + 12 * gauss());
      buf[o + 2] = clamp(70 + 45 * Math.cos(x / 11) + (20 * (y % 17)) / 17 + 12 * gauss());
    }
  }
  return buf;
}

export async function generatePhoneFixtures(mustpassRoot: string, outDir: string): Promise<PhoneFixture[]> {
  mkdirSync(outDir, { recursive: true });
  const out: PhoneFixture[] = [];
  for (const s of SPECS) {
    let card = sharp(join(mustpassRoot, s.src));
    if (s.crop) card = card.extract({ left: s.crop[0], top: s.crop[1], width: s.crop[2], height: s.crop[3] });
    const meta = await sharp(await card.clone().png().toBuffer()).metadata();
    const cw = Math.round(PHONE_W * s.width);
    const ch = Math.round((cw * meta.height!) / meta.width!);
    const x0 = Math.round((PHONE_W - cw) / 2 + s.dx * PHONE_W);
    const y0 = Math.round((PHONE_H - ch) / 2 + s.dy * PHONE_H);
    const cardBuf = await card.resize(cw, ch, { kernel: "lanczos3", fit: "fill" }).removeAlpha().png().toBuffer();
    const file = join(outDir, `${s.id}.png`);
    await sharp(background(s.bg), { raw: { width: PHONE_W, height: PHONE_H, channels: 3 } })
      .composite([{ input: cardBuf, left: x0, top: y0 }]).png({ compressionLevel: 3 }).toFile(file);
    out.push({
      case_id: s.id, file, expected: "pass",
      quad: [[x0, y0], [x0 + cw, y0], [x0 + cw, y0 + ch], [x0, y0 + ch]],
      source: `generator: ${s.src} scaled to ${cw}x${ch} at (${x0},${y0}) on ${s.bg} ${PHONE_W}x${PHONE_H}`,
    });
  }
  writeFileSync(join(outDir, "phone-fixtures.json"), JSON.stringify(out, null, 1));
  return out;
}
