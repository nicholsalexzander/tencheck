import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { inspectCardImage } from "./card-vision";
import { quadIoU, type Quad } from "./card-locator";

// PR #27 round 5 (Grading Lead review of 0a07ffdd, 6 Dec 2026): plain cards on wood with a
// card-shaped print window inside a white, yellow or black border (1.08-1.14x), and dark-border
// cards whose window sits at 1.15x. Round 4's held-card test rejected these as holders. Each must
// come back located and confident on the card's own outline. Fixtures: GL ratio and dark sets
// (synthetic card on synthetic wood, review27-r4/gen_ratio.py and gen_dark.py; no third-party
// image), downscaled to a 1200x1600 upload. Truth in working-raster coordinates.
// These test the locator only. A flat white or yellow border can look like a sleeve band to the
// sleeve-band rule (CALIBRATION-TODO.md), so the rule is turned off here.
process.env.TENCHECK_SLEEVE_BAND = "0";
const FX = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const RATIO_CARD: number[][] = [[335.6, 385.6], [906.3, 415.5], [864.4, 1214.4], [293.7, 1184.5]];
const DARK_CARD: number[][] = [[379.7, 454.7], [855.2, 479.6], [820.3, 1145.3], [344.8, 1120.4]];
const CASES: [string, number[][]][] = [
  ["plain-white-window1p08.jpg", RATIO_CARD],
  ["plain-yellow-window1p12.jpg", RATIO_CARD],
  ["plain-black-window1p14.jpg", RATIO_CARD],
  ["plain-darkborder-1000.jpg", DARK_CARD],
  ["plain-navy-tall1000.jpg", DARK_CARD],
];

describe("plain bordered card on wood", () => {
  for (const [file, card] of CASES) {
    it(`${file}: located and confident on the card`, () => {
      const r = inspectCardImage(readFileSync(join(FX, file)), "front");
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.precheck.card_like.outline_confident).toBe(true);
      const truth = card.map(([x, y]) => ({ x: x!, y: y! })) as unknown as Quad;
      expect(quadIoU(r.quad.points as unknown as Quad, truth)).toBeGreaterThanOrEqual(0.97);
    }, 60000);
  }
});
