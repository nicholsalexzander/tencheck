import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cvPrechecks, firstFailingReason } from "@tencheck/shared";
import {
  enclosedByObject,
  lastLocateDrop,
  locateCard,
  pick,
  quadArea,
  quadIoU,
  type Candidate,
  type EdgeMap,
  type Quad,
  type SideSupport,
} from "./card-locator";
import { cardOnDarkClothOverTable, fillRect, woodRaster } from "./card-locator.test.helpers";
import { inspectCardImage } from "./card-vision";
import { decodeImage, encodePng } from "./image";
import { physicalCardPng, syntheticCardPng } from "./synthetic";

// Locator-only: a flat white border can look like a sleeve band (CALIBRATION-TODO.md item 3).
process.env.TENCHECK_SLEEVE_BAND = "0";

const reasonOf = (precheck: unknown) => firstFailingReason(precheck, { cv_prechecks: cvPrechecks() });
const FX = join(dirname(fileURLToPath(import.meta.url)), "fixtures");

const FRONT = { face: "front" as const, heightFrac: 0.81, leftFrac: 0.095, topFrac: 0.0585 };
const BACK = { face: "back" as const, heightFrac: 0.78, leftFrac: 0.08, topFrac: 0.107 };

function support(min = 1, mean = 1, minStep = 80): SideSupport {
  return { sides: [min, min, min, min], min, mean, continued: false, steady: true, minStep };
}

function cand(quad: Quad, minStep = 80, score = 2): Candidate {
  const s = support(1, 1, minStep);
  return { quad, support: s, score, area: quadArea(quad) };
}

function blankEm(w: number, h: number): EdgeMap {
  const n = w * h;
  const luma = new Float32Array(n);
  return { w, h, edge: new Uint8Array(n), dir: new Float32Array(n), mag: new Float32Array(n), luma, chans: [luma] };
}

describe("light-bordered card on a dark cloth over a pink table", () => {
  for (const spec of [FRONT, BACK]) {
    it(`${spec.face}: locates the card, not precheck_card_not_found`, () => {
      const { png, gt } = cardOnDarkClothOverTable(spec);
      const work = decodeImage(png);
      const located = locateCard(work, undefined, { maxAspectPct: 4, cleanCorners: true });
      expect(lastLocateDrop.step).toBe("returned");
      expect(located).not.toBeNull();
      expect(quadIoU(located!.quad, gt)).toBeGreaterThan(0.95);

      const result = inspectCardImage(png, spec.face);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.precheck.card_like.outline_confident).toBe(true);
      expect(result.quad.source).toBe("located");
      expect(quadIoU(result.quad.points, gt)).toBeGreaterThan(0.95);
      expect(reasonOf(result.precheck)).not.toBe("precheck_card_not_found");
    }, 120000);
  }
});

describe("pick() does not pass over a higher-support, better-aspect card", () => {
  it("a lower-support worse-aspect ring with a huge contrast step loses to the true card", () => {
    const cardQ: Quad = [
      { x: 80, y: 40 },
      { x: 180, y: 40 },
      { x: 180, y: 180 },
      { x: 80, y: 180 },
    ];
    const worseQ: Quad = [
      { x: 70, y: 40 },
      { x: 180, y: 40 },
      { x: 180, y: 180 },
      { x: 70, y: 180 },
    ];
    const card: Candidate = {
      quad: cardQ,
      support: support(1, 1, 80),
      score: 2,
      area: quadArea(cardQ),
    };
    const worse: Candidate = {
      quad: worseQ,
      support: support(0.7, 0.8, 200),
      score: 2,
      area: quadArea(worseQ),
    };
    const chosen = pick(blankEm(260, 220), [worse, card]);
    expect(chosen).not.toBeNull();
    expect(quadIoU(chosen!.quad, cardQ)).toBeGreaterThan(0.99);
  });
});

describe("existing vetoes still fire", () => {
  it("print-window inside a bigger object is never the card", () => {
    const img = woodRaster();
    fillRect(img, 590, 230, 1010, 960, [226, 214, 188]);
    const inner: Quad = [
      { x: 635, y: 270 },
      { x: 965, y: 270 },
      { x: 965, y: 731 },
      { x: 635, y: 731 },
    ];
    fillRect(img, inner[0].x, inner[0].y, inner[2].x, inner[2].y, [40, 58, 108]);
    fillRect(img, 680, 330, 920, 520, [180, 120, 70]);
    const png = encodePng(img);
    const located = locateCard(decodeImage(png));
    if (located) expect(quadIoU(located.quad, inner)).toBeLessThan(0.8);
    const result = inspectCardImage(png, "front");
    if (result.ok) expect(quadIoU(result.quad.points, inner)).toBeLessThan(0.8);
    else expect(result.photo.quad_detected).toBe(false);
  }, 60000);

  it("holder synthetic still fails as precheck_holder", () => {
    const result = inspectCardImage(physicalCardPng({ variant: "reject_holder" }), "front");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(reasonOf(result.precheck)).toBe("precheck_holder");
  }, 60000);

  it("screenshot/screen-grid synthetic still fails as precheck_screen", () => {
    const result = inspectCardImage(physicalCardPng({ variant: "reject_screen_grid" }), "front");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(reasonOf(result.precheck)).toBe("precheck_screen");
  }, 60000);

  it("blank card-shaped sheet is still not card-like", () => {
    const result = inspectCardImage(syntheticCardPng({ variant: "reject_not_card_like" }), "front");
    expect(["precheck_not_card_like", "precheck_card_not_found"]).toContain(reasonOf(result.precheck));
  }, 60000);

  it("sleeve fixture is still flagged as precheck_sleeve_band with the rule on", () => {
    process.env.TENCHECK_SLEEVE_BAND = "1";
    try {
      const result = inspectCardImage(readFileSync(join(FX, "sleeve-sample1p06.jpg")), "front");
      expect(result.ok).toBe(false);
      expect(result.precheck?.card_like.sleeve_band).toBe(true);
      expect(reasonOf(result.precheck)).toBe("precheck_sleeve_band");
    } finally {
      process.env.TENCHECK_SLEEVE_BAND = "0";
    }
  }, 60000);
});

describe("enclosedByObject still needs a band on all four sides", () => {
  it("does not veto a card when the outer only extends one side (cloth edge)", () => {
    const innerQ: Quad = [
      { x: 70, y: 55 },
      { x: 134, y: 55 },
      { x: 134, y: 145 },
      { x: 70, y: 145 },
    ];
    const outerQ: Quad = [
      { x: 50, y: 55 },
      { x: 134, y: 55 },
      { x: 134, y: 145 },
      { x: 50, y: 145 },
    ];
    const inner = cand(innerQ, 40);
    const outer = cand(outerQ, 40);
    const em = blankEm(200, 200);
    expect(enclosedByObject(em, [inner, outer], inner)).toBe(false);
  });
});
