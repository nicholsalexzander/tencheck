import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cvPrechecks, firstFailingReason, holderPlasticFails } from "@tencheck/shared";
import {
  enclosedByObject,
  independentOuterSides,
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
import {
  cardOnDarkClothOverTable,
  fillRect,
  woodRaster,
  type ClothCardKind,
  type ClothHold,
} from "./card-locator.test.helpers";
import { inspectCardImage } from "./card-vision";
import { decodeImage, encodePng } from "./image";
import { measureHolderPlastic, rgbFromRaster } from "./precheck-reference";
import { physicalCardPng, syntheticCardPng } from "./synthetic";

const reasonOf = (precheck: unknown) => firstFailingReason(precheck, { cv_prechecks: cvPrechecks() });
const FX = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const holderCheck = cvPrechecks().checks.find((c) => c.id === "holder_plastic")!;

const FRONT = { face: "front" as const, heightFrac: 0.81, leftFrac: 0.095, topFrac: 0.0585 };
const BACK = { face: "back" as const, heightFrac: 0.78, leftFrac: 0.08, topFrac: 0.107 };

const KINDS: ClothCardKind[] = ["light_border", "dark_border", "pokemon_back"];
const HOLDS: ClothHold[] = [
  "bare",
  "toploader_1.03",
  "toploader_1.06",
  "toploader_1.12",
  "sleeve",
  "print_window",
  "print_4x6",
];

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

function inspectFace(kind: ClothCardKind): "front" | "back" {
  return kind === "pokemon_back" ? "back" : "front";
}

function confidentGraded(result: ReturnType<typeof inspectCardImage>): boolean {
  if (!result.ok) return false;
  if (!result.precheck.card_like.outline_confident) return false;
  return reasonOf(result.precheck) == null;
}

describe("light-bordered card on a dark cloth over a pink table", () => {
  for (const spec of [FRONT, BACK]) {
    it(`${spec.face}: locates the card, not precheck_card_not_found or precheck_holder`, () => {
      const { png, gt } = cardOnDarkClothOverTable(spec);
      const work = decodeImage(png);
      const located = locateCard(work, undefined, { maxAspectPct: 4, cleanCorners: true });
      expect(lastLocateDrop.step).toBe("returned");
      expect(located).not.toBeNull();
      expect(quadIoU(located!.quad, gt)).toBeGreaterThan(0.95);

      const holder = measureHolderPlastic(rgbFromRaster(work), gt.map((p) => [p.x, p.y]));
      expect(holder.double_outline).toBe(false);
      expect(holder.slab_label).toBe(false);
      expect(holderPlasticFails(holder, holderCheck)).toBe(false);

      const result = inspectCardImage(png, spec.face);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.precheck.card_like.outline_confident).toBe(true);
      expect(result.quad.source).toBe("located");
      expect(quadIoU(result.quad.points, gt)).toBeGreaterThan(0.95);
      expect(reasonOf(result.precheck)).not.toBe("precheck_card_not_found");
      expect(reasonOf(result.precheck)).not.toBe("precheck_holder");
      expect(holderPlasticFails(result.precheck.holder_plastic, holderCheck)).toBe(false);
    }, 120000);
  }
});

describe("Grading Lead 21-face cloth set", () => {
  const geom = FRONT;
  for (const kind of KINDS) {
    it(`${kind} bare: locates with no holder precheck`, () => {
      const { png, gt } = cardOnDarkClothOverTable({ ...geom, kind, hold: "bare" });
      const result = inspectCardImage(png, inspectFace(kind));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.precheck.card_like.outline_confident).toBe(true);
      expect(quadIoU(result.quad.points, gt)).toBeGreaterThan(0.95);
      expect(reasonOf(result.precheck)).not.toBe("precheck_holder");
      expect(holderPlasticFails(result.precheck.holder_plastic, holderCheck)).toBe(false);
    }, 120000);
  }

  it("holder, sleeve, print-window and 4x6 rows are not confident and graded", () => {
    const holds = HOLDS.filter((h) => h !== "bare");
    const failures: string[] = [];
    for (const kind of KINDS) {
      for (const hold of holds) {
        const { png, gt } = cardOnDarkClothOverTable({ ...geom, kind, hold });
        const result = inspectCardImage(png, inspectFace(kind));
        if (confidentGraded(result)) {
          const iou = result.ok ? quadIoU(result.quad.points, gt).toFixed(3) : "n/a";
          failures.push(`${kind} ${hold} IoU=${iou} reason=${reasonOf(result.precheck)}`);
        }
      }
    }
    expect(failures, failures.join("; ")).toEqual([]);
  }, 360000);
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

  it("sleeve fixture is still flagged as precheck_sleeve_band", () => {
    const result = inspectCardImage(readFileSync(join(FX, "sleeve-sample1p06.jpg")), "front");
    expect(result.ok).toBe(false);
    expect(result.precheck?.card_like.sleeve_band).toBe(true);
    expect(reasonOf(result.precheck)).toBe("precheck_sleeve_band");
  }, 60000);
});

describe("enclosedByObject needs four independent outer sides", () => {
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
    expect(independentOuterSides(outerQ, innerQ)).toBeLessThan(4);
    const inner = cand(innerQ, 40);
    const outer = cand(outerQ, 40);
    const em = blankEm(200, 200);
    expect(enclosedByObject(em, [inner, outer], inner)).toBe(false);
  });

  it("counts four independent sides on a uniformly larger holder", () => {
    const innerQ: Quad = [
      { x: 80, y: 60 },
      { x: 160, y: 60 },
      { x: 160, y: 172 },
      { x: 80, y: 172 },
    ];
    const outerQ: Quad = [
      { x: 70, y: 46 },
      { x: 170, y: 46 },
      { x: 170, y: 186 },
      { x: 70, y: 186 },
    ];
    expect(independentOuterSides(outerQ, innerQ)).toBe(4);
  });
});
