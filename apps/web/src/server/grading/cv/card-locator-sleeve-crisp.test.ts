import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { GRADE_RULES, cvPrecheckUserMessage, cvPrechecks, firstFailingReason, retakeUserMessage } from "@tencheck/shared";
import { SLEEVE_BAND_ENV, inspectCardImage } from "./card-vision";

// PR #27 round 6: the sleeve-band rule must also search inside the chosen outline, the same way
// holdsCardInside does. A crisp sleeve's card edge is often missing from the whole-photo candidate
// list, so without that second search this 1.15x fixture stays trusted and would be graded from
// the sleeve outline. Fixture is synthetic (GL crisp sleeve sweep); no third-party image.
const FX = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const COPY = "If the card is in a sleeve or holder, take it out. Otherwise, try a darker background.";
const saved = process.env[SLEEVE_BAND_ENV];
afterEach(() => {
  if (saved === undefined) delete process.env[SLEEVE_BAND_ENV];
  else process.env[SLEEVE_BAND_ENV] = saved;
});

function inspect(file: string, flag: "1" | "0") {
  process.env[SLEEVE_BAND_ENV] = flag;
  return inspectCardImage(readFileSync(join(FX, file)), "front");
}

describe("sleeve band on a crisp opaque sleeve (inside-crop search)", () => {
  it("flag off: the sleeve outline is still trusted (the known gap without the rule)", () => {
    const r = inspect("sleeve-crisp1p15.jpg", "0");
    expect(r.precheck?.card_like.outline_confident).toBe(true);
    expect(r.precheck?.card_like.sleeve_band).toBeUndefined();
  }, 60000);

  it("flag on: not confident, its own retake, plain copy (fails if sleeveBandHit only searches whole-photo candidates)", () => {
    const r = inspect("sleeve-crisp1p15.jpg", "1");
    expect(r.ok).toBe(false);
    expect(r.precheck?.card_like.outline_confident).toBe(false);
    expect(r.precheck?.card_like.sleeve_band).toBe(true);
    expect(firstFailingReason(r.precheck ?? null, { cv_prechecks: cvPrechecks() })).toBe("precheck_sleeve_band");
    expect(cvPrecheckUserMessage(["precheck_sleeve_band"], cvPrechecks())).toBe(COPY);
    expect(retakeUserMessage(["precheck_sleeve_band"], GRADE_RULES)).toBe(COPY);
  }, 60000);
});
