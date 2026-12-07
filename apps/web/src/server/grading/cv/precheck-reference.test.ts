import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  GRADE_RULES,
  cardLikeFails,
  cvPrechecks,
  firstFailingReason,
  holderPlasticFails,
  screenMoireFails,
} from "@tencheck/shared";
import { decodeImage } from "./image";
import { isGlarePixel } from "./card-vision";
import {
  aspectErrorPct,
  colorfulness,
  fft2ShiftMag,
  gridScore,
  hann,
  luma,
  measureCardLike,
  measureHolderPlastic,
  measureScreenMoire,
  printEnergy,
  resizeArea,
  resizeLongEdge,
  rgbFromNested,
  rgbFromRaster,
  specularBands,
  type QuadPoint,
  type RgbF64,
} from "./precheck-reference";

const here = dirname(fileURLToPath(import.meta.url));
const goldens = JSON.parse(readFileSync(join(here, "fixtures/precheck-goldens.json"), "utf8")) as {
  tiny_resize: number[][][];
  tiny_luma: number[][];
  hann8: number[];
  hann1: number[];
  aspect_635_889: number;
  aspect_63_88: number;
  fft8_dc_mag: number;
  fft8_max: number;
  fft8_sum: number;
  small_print_energy: number;
  small_colorfulness: number;
  c16_colorfulness_no_inset: number;
  bordered_rectangle: {
    w: number;
    h: number;
    quad: QuadPoint[];
    card_like: { quad_detected: boolean; aspect_error_pct: number; print_energy: number; colorfulness: number };
    screen: { grid_score: number };
    shape: number[];
  };
  sinusoid_2d: { grid_score: number };
  sinusoid_1d: { grid_score: number };
  rainbow: { grid_score: number };
  sinusoid_2d_raw_grid_score: number;
  hotspot: { m: ReturnType<typeof measureHolderPlastic>; quad: QuadPoint[] };
  double_frame: { m: ReturnType<typeof measureHolderPlastic>; quad: QuadPoint[] };
  printed_inner_border: { m: ReturnType<typeof measureHolderPlastic> };
  edge_glare: { m: ReturnType<typeof measureHolderPlastic> };
  bordered_resize_shape: number[];
};

function loadRgb(name: string): RgbF64 {
  return rgbFromRaster(decodeImage(readFileSync(join(here, "fixtures", name))));
}

function sinusoidGrid(freq = 18, size = 512, oned = false, amp = 40): RgbF64 {
  const data = new Float64Array(size * size * 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const z = oned
        ? 128 + 2 * amp * Math.sin((2 * Math.PI * freq * x) / size)
        : 128 +
          amp * Math.sin((2 * Math.PI * freq * x) / size) +
          amp * Math.sin((2 * Math.PI * freq * y) / size);
      const v = Math.min(255, Math.max(0, z));
      const o = (y * size + x) * 3;
      data[o] = v;
      data[o + 1] = v;
      data[o + 2] = v;
    }
  }
  return { h: size, w: size, data };
}

function rainbowBanding(size = 512, cycles = 3): RgbF64 {
  const data = new Float64Array(size * size * 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const phase = ((2 * Math.PI * x) / size) * cycles + ((2 * Math.PI * y) / size) * 1.2;
      const o = (y * size + x) * 3;
      data[o] = Math.min(255, Math.max(0, 128 + 80 * Math.sin(phase)));
      data[o + 1] = Math.min(255, Math.max(0, 128 + 80 * Math.sin(phase + 2)));
      data[o + 2] = Math.min(255, Math.max(0, 128 + 80 * Math.sin(phase + 4)));
    }
  }
  return { h: size, w: size, data };
}

function close(actual: number, expected: number, abs = 1e-5, rel = 1e-5) {
  const tol = Math.max(abs, Math.abs(expected) * rel);
  expect(Math.abs(actual - expected), `${actual} vs ${expected}`).toBeLessThanOrEqual(tol);
}

describe("precheck_reference.py TypeScript port", () => {
  const rules = GRADE_RULES;
  const checks = Object.fromEntries(cvPrechecks(rules).checks.map((c) => [c.id, c]));

  it("area-average resize and Rec.601 luma match the Python goldens", () => {
    const tiny = rgbFromNested([
      [
        [0, 1, 2],
        [3, 4, 5],
        [6, 7, 8],
        [9, 10, 11],
        [12, 13, 14],
        [15, 16, 17],
      ],
      [
        [18, 19, 20],
        [21, 22, 23],
        [24, 25, 26],
        [27, 28, 29],
        [30, 31, 32],
        [33, 34, 35],
      ],
      [
        [36, 37, 38],
        [39, 40, 41],
        [42, 43, 44],
        [45, 46, 47],
        [48, 49, 50],
        [51, 52, 53],
      ],
      [
        [54, 55, 56],
        [57, 58, 59],
        [60, 61, 62],
        [63, 64, 65],
        [66, 67, 68],
        [69, 70, 71],
      ],
    ]);
    const resized = resizeArea(tiny, 3, 2);
    expect(resized.h).toBe(2);
    expect(resized.w).toBe(3);
    for (let y = 0; y < 2; y++) {
      for (let x = 0; x < 3; x++) {
        for (let c = 0; c < 3; c++) {
          close(resized.data[(y * 3 + x) * 3 + c] ?? 0, goldens.tiny_resize[y]![x]![c]!, 1e-9, 1e-12);
        }
      }
    }
    const L = luma(tiny);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 6; x++) {
        close(L[y * 6 + x] ?? 0, goldens.tiny_luma[y]![x]!, 1e-12, 1e-12);
      }
    }
  });

  it("Hann window, aspect 63.5/88.9, and Hasler–Süsstrunk match", () => {
    const h8 = hann(8);
    for (let i = 0; i < 8; i++) close(h8[i] ?? 0, goldens.hann8[i]!, 1e-12, 1e-12);
    expect([...hann(1)]).toEqual(goldens.hann1);
    close(aspectErrorPct(63.5, 88.9), goldens.aspect_635_889, 1e-12, 1e-12);
    close(aspectErrorPct(63, 88), goldens.aspect_63_88, 1e-12, 1e-12);

    const small = rgbFromNested(
      Array.from({ length: 8 }, (_, y) =>
        Array.from({ length: 8 }, (_, x) => {
          const v = y >= 2 && y < 6 && x >= 2 && x < 6 ? 200 : 128;
          return [v, v, v];
        }),
      ),
    );
    close(printEnergy(small, 0), goldens.small_print_energy, 1e-9, 1e-9);
    close(colorfulness(small, 0), goldens.small_colorfulness, 1e-12, 1e-12);

    const c16 = rgbFromNested(
      Array.from({ length: 16 }, () => Array.from({ length: 16 }, () => [200, 40, 30])),
    );
    close(colorfulness(c16, 0), goldens.c16_colorfulness_no_inset, 1e-6, 1e-6);
  });

  it("unnormalized fft2 + fftshift matches numpy on an 8×8", () => {
    const g = new Float64Array(64);
    g[2 * 8 + 3] = 1;
    const wy = hann(8);
    const wx = hann(8);
    let mean = 0;
    for (let i = 0; i < 64; i++) mean += g[i] ?? 0;
    mean /= 64;
    const windowed = new Float64Array(64);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        windowed[y * 8 + x] = ((g[y * 8 + x] ?? 0) - mean) * (wy[y] ?? 0) * (wx[x] ?? 0);
      }
    }
    const mag = fft2ShiftMag(windowed, 8, 8);
    close(mag[4 * 8 + 4] ?? 0, goldens.fft8_dc_mag, 1e-6, 1e-6);
    let mx = 0;
    let sum = 0;
    for (let i = 0; i < 64; i++) {
      const v = mag[i] ?? 0;
      sum += v;
      if (v > mx) mx = v;
    }
    close(mx, goldens.fft8_max, 1e-6, 1e-6);
    close(sum, goldens.fft8_sum, 1e-5, 1e-6);
  });

  it("bordered rectangle passes card_like (ported Python case)", () => {
    const rgb = loadRgb("bordered_rectangle.png");
    expect([rgb.h, rgb.w]).toEqual(goldens.bordered_rectangle.shape.slice(0, 2));
    const resized = resizeLongEdge(rgb);
    expect(resized.h).toBe(goldens.bordered_resize_shape[0]);
    expect(resized.w).toBe(goldens.bordered_resize_shape[1]);
    const m = measureCardLike(rgb, goldens.bordered_rectangle.w, goldens.bordered_rectangle.h, true);
    expect(m.quad_detected).toBe(true);
    close(m.aspect_error_pct, goldens.bordered_rectangle.card_like.aspect_error_pct, 1e-4, 1e-4);
    close(m.print_energy, goldens.bordered_rectangle.card_like.print_energy, 5e-5, 1e-5);
    close(m.colorfulness, goldens.bordered_rectangle.card_like.colorfulness, 5e-5, 1e-5);
    expect(cardLikeFails(m, checks.card_like!)).toBe(false);
    const sm = measureScreenMoire(rgb);
    close(sm.grid_score, goldens.bordered_rectangle.screen.grid_score, 5e-5, 1e-4);
    expect(screenMoireFails(sm, checks.screen_moire!)).toBe(false);
  });

  it("2D sinusoid grid fails screen_moire; 1D foil and rainbow banding pass", () => {
    const g2 = measureScreenMoire(sinusoidGrid(18));
    close(g2.grid_score, goldens.sinusoid_2d.grid_score, 5e-5, 1e-4);
    expect(g2.grid_score).toBeGreaterThan(0.06);
    expect(screenMoireFails(g2, checks.screen_moire!)).toBe(true);

    const g1 = measureScreenMoire(sinusoidGrid(18, 512, true));
    expect(g1.grid_score).toBe(0);
    expect(g1.grid_score).toBe(goldens.sinusoid_1d.grid_score);

    const rb = measureScreenMoire(rainbowBanding());
    expect(rb.grid_score).toBeLessThanOrEqual(0.06);
    expect(rb.grid_score).toBe(goldens.rainbow.grid_score);
    expect(screenMoireFails(rb, checks.screen_moire!)).toBe(false);

    close(gridScore(sinusoidGrid(18)), goldens.sinusoid_2d_raw_grid_score, 5e-5, 1e-5);
  });

  it("hotspot (glare) does not fail holder; double frame does", () => {
    const hot = measureHolderPlastic(loadRgb("hotspot.png"), goldens.hotspot.quad);
    expect(hot).toEqual(goldens.hotspot.m);
    expect(hot.signal_count).toBeLessThan(2);
    expect(holderPlasticFails(hot, checks.holder_plastic!)).toBe(false);

    const df = measureHolderPlastic(loadRgb("double_frame.png"), goldens.double_frame.quad);
    expect(df).toEqual(goldens.double_frame.m);
    expect(df.signal_count).toBeGreaterThanOrEqual(2);
    expect(df.double_outline).toBe(true);
    expect(df.rigid_outer_edge).toBe(true);
    expect(holderPlasticFails(df, checks.holder_plastic!)).toBe(true);
  });

  it("printed inner border frame is not double_outline", () => {
    const rgb = loadRgb("bordered_rectangle.png");
    const m = measureHolderPlastic(rgb, goldens.bordered_rectangle.quad);
    expect(m).toEqual(goldens.printed_inner_border.m);
    expect(m.double_outline).toBe(false);
    expect(m.rigid_outer_edge).toBe(false);
    expect(m.signal_count).toBeLessThan(2);
    expect(holderPlasticFails(m, checks.holder_plastic!)).toBe(false);
  });

  it("real card plus edge glare stays under the holder threshold", () => {
    const src = loadRgb("bordered_rectangle.png");
    const rgb: RgbF64 = { h: src.h, w: src.w, data: new Float64Array(src.data) };
    const quad = goldens.bordered_rectangle.quad;
    const [x0, y0] = quad[0]!;
    const [x1, y1] = quad[2]!;
    const paint = (xa: number, ya: number, xb: number, yb: number) => {
      const xLo = Math.max(0, Math.min(xa, xb));
      const xHi = Math.min(rgb.w - 1, Math.max(xa, xb));
      const yLo = Math.max(0, Math.min(ya, yb));
      const yHi = Math.min(rgb.h - 1, Math.max(ya, yb));
      for (let y = yLo; y <= yHi; y++) {
        for (let x = xLo; x <= xHi; x++) {
          const o = (y * rgb.w + x) * 3;
          rgb.data[o] = 255;
          rgb.data[o + 1] = 255;
          rgb.data[o + 2] = 255;
        }
      }
    };
    paint(x0, y0, x1, y0 + 4);
    paint(x0, y0, x0 + 4, y1);
    const m = measureHolderPlastic(rgb, quad);
    expect(m).toEqual(goldens.edge_glare.m);
    expect(m.double_outline).toBe(false);
    expect(m.rigid_outer_edge).toBe(false);
    expect(m.slab_label).toBe(false);
    expect(holderPlasticFails(m, checks.holder_plastic!)).toBe(false);
  });

  it("first_failing_reason order", () => {
    const pre = {
      card_like: { quad_detected: false, aspect_error_pct: 50, print_energy: 0, colorfulness: 0 },
      screen_moire: { grid_score: 0.5 },
      holder_plastic: {
        rigid_outer_edge: true,
        double_outline: true,
        edge_specular_bands: true,
        slab_label: false,
        signal_count: 3,
      },
    };
    expect(firstFailingReason(pre, { cv_prechecks: cvPrechecks() })).toBe("precheck_not_card_like");
  });
});

describe("holder specular bands use luma; isGlarePixel stays on max channel", () => {
  /** One channel clipped, S<=25, Rec.601 luma well below 250. */
  const BLEED = { r: 255, g: 200, b: 200 } as const;
  const WHITE = { r: 255, g: 255, b: 255 } as const;

  function pixelRaster(r: number, g: number, b: number) {
    const data = new Uint8ClampedArray([r, g, b, 255]);
    return { width: 1, height: 1, data };
  }

  function cardWithEdgeBands(color: { r: number; g: number; b: number }): { rgb: RgbF64; quad: QuadPoint[]; minSide: number } {
    const w = 200;
    const h = 280;
    const data = new Float64Array(h * w * 3);
    for (let i = 0; i < h * w; i++) {
      data[i * 3] = 40;
      data[i * 3 + 1] = 40;
      data[i * 3 + 2] = 40;
    }
    const paint = (x0: number, y0: number, x1: number, y1: number) => {
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const o = (y * w + x) * 3;
          data[o] = color.r;
          data[o + 1] = color.g;
          data[o + 2] = color.b;
        }
      }
    };
    // Thick bands along the top and left of a card-filling quad.
    paint(0, 0, w - 1, 16);
    paint(0, 0, 16, h - 1);
    const quad: QuadPoint[] = [
      [0, 0],
      [w - 1, 0],
      [w - 1, h - 1],
      [0, h - 1],
    ];
    return { rgb: { h, w, data }, quad, minSide: w };
  }

  it("a single-channel-255 pixel is glare for isGlarePixel but not a specular band", () => {
    const y = 0.299 * BLEED.r + 0.587 * BLEED.g + 0.114 * BLEED.b;
    expect(y).toBeLessThan(250);
    expect(isGlarePixel(pixelRaster(BLEED.r, BLEED.g, BLEED.b), 0, 0)).toBe(true);
    expect(isGlarePixel(pixelRaster(WHITE.r, WHITE.g, WHITE.b), 0, 0)).toBe(true);

    const bleed = cardWithEdgeBands(BLEED);
    expect(specularBands(bleed.rgb, bleed.quad, bleed.minSide)).toBe(false);

    const white = cardWithEdgeBands(WHITE);
    expect(specularBands(white.rgb, white.quad, white.minSide)).toBe(true);
  });
});
