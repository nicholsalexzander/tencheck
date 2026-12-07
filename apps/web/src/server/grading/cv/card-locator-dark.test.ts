import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { inspectCardImage } from "./card-vision";
import { quadIoU, type Quad } from "./card-locator";

// PR #27 round 4 regression (Grading Lead, 6 Dec 2026): a dark-border modern card on a dark
// background. The fitted luma blob is the print window (~12% small, aspect ~3.6%). Since e5fa030c any
// steady colour channel may vouch for a side (needed for the white Underwood back on wood), so the
// print window passes the edge check; the fitted path then trusted it (card_like cap 20%) and the user
// saw "This card size isn't supported yet". Fix: a fitted blob more than 1.5% off card shape is
// trusted only if the locator finds the same object. Fixtures: Grading Lead review set E2 (synthetic card labelled SYNTHETIC,
// generated for the precheck set; no third-party image), 1200x1600 upload.
const FX = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const CASES: [string, number[][]][] = [
  ["e2-modern-dark-f50-u1600.jpg", [[285.8, 420.4], [856.5, 380.0], [913.1, 1178.4], [343.1, 1219.2]]],
  ["e2-modern-dark-f35-u1600.jpg", [[380.7, 534.3], [779.5, 505.7], [819.2, 1065.0], [419.5, 1092.1]]],
];

describe("dark-border card on a dark background (E2 regression)", () => {
  for (const [file, gt] of CASES) {
    it(`${file}: the whole card, never the print window`, () => {
      const r = inspectCardImage(readFileSync(join(FX, file)), "front");
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const truth = gt.map(([x, y]) => ({ x: x!, y: y! })) as unknown as Quad;
      expect(quadIoU(r.quad.points as unknown as Quad, truth)).toBeGreaterThanOrEqual(0.95);
      expect(r.photo.rectified_aspect_error_pct).toBeLessThan(1.5);
      expect(r.precheck.card_like.outline_confident).toBe(true);
    }, 60000);
  }
});
