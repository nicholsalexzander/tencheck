import { afterEach, describe, expect, it } from "vitest";
import {
  detectionEdges,
  locateCard,
  matchesLongSidePrior,
  quadDims,
  quadIoU,
  type Quad,
} from "./card-locator";
import { cardOnCardboard, cardOnDark, darkRaster, faintCardOnGrey } from "./card-locator.test.helpers";
import { SLEEVE_BAND_ENV, confidentLongSidePx, inspectCardImage, inspectCardPair } from "./card-vision";
import { decodeImage, encodePng } from "./image";

const savedSleeve = process.env[SLEEVE_BAND_ENV];
afterEach(() => {
  if (savedSleeve === undefined) delete process.env[SLEEVE_BAND_ENV];
  else process.env[SLEEVE_BAND_ENV] = savedSleeve;
});

describe("symmetric size prior", () => {
  it("seeds the back from a confident front and the front from a confident back", () => {
    process.env[SLEEVE_BAND_ENV] = "0";
    const easy = cardOnDark();
    const cardboard = cardOnCardboard();
    const faint = faintCardOnGrey();

    const pairFrontFails = inspectCardPair(cardboard.png, easy.png);
    expect(pairFrontFails.back?.ok).toBe(true);
    expect(pairFrontFails.front.ok).toBe(true);
    if (pairFrontFails.front.ok) {
      expect(pairFrontFails.front.precheck.card_like.outline_confident).toBe(true);
      expect(quadIoU(pairFrontFails.front.quad.points as unknown as Quad, cardboard.gt)).toBeGreaterThan(0.8);
    }

    const pairBackFails = inspectCardPair(easy.png, faint.png);
    expect(pairBackFails.front.ok).toBe(true);
    expect(pairBackFails.back?.ok).toBe(true);
    if (pairBackFails.back?.ok) {
      expect(pairBackFails.back.precheck.card_like.outline_confident).toBe(true);
      expect(quadIoU(pairBackFails.back.quad.points as unknown as Quad, faint.gt)).toBeGreaterThan(0.8);
    }
  });

  it("retries a blank face from a confident other face and still refuses it", () => {
    const easy = cardOnDark();
    const empty = encodePng(darkRaster());
    const pair = inspectCardPair(empty, easy.png);
    expect(pair.back?.ok).toBe(true);
    expect(pair.front.ok).toBe(false);
    expect(confidentLongSidePx(pair.front)).toBeUndefined();
  });

  it("does not seed from a non-confident outline, and a wild prior cannot invent a quad past the gates", () => {
    const empty = encodePng(darkRaster());
    const emptyResult = inspectCardImage(empty, "back");
    expect(emptyResult.ok).toBe(false);
    expect(confidentLongSidePx(emptyResult)).toBeUndefined();

    const { png, gt } = cardOnDark();
    const work = decodeImage(png);
    const det = detectionEdges(work);
    const trueLong = quadDims(gt).height;
    const seeded = locateCard(work, det, { expectedLongSidePx: trueLong });
    expect(seeded).not.toBeNull();
    expect(matchesLongSidePrior(seeded!.height, trueLong)).toBe(true);

    const wild = locateCard(work, det, { expectedLongSidePx: trueLong * 1.5 });
    if (wild) expect(quadIoU(wild.quad, gt)).toBeGreaterThan(0.9);
  });
});
