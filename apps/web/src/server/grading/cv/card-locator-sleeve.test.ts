import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { GRADE_RULES, cvPrecheckUserMessage, cvPrechecks, firstFailingReason, retakeUserMessage } from "@tencheck/shared";
import { SLEEVE_BAND_ENV, inspectCardImage, sleeveBandActive } from "./card-vision";

// PR #27 round 5: sleeve-band rule (grade-rules.json `sleeve_band`, assumption, measured on synthetic
// images only). A trusted outline with a uniform light band to a clean card-shaped quad inside it
// is a sleeve, toploader or very light flat border: never graded, retaken with its own copy.
// Fixtures are synthetic (GL sleeve sweep, E2 dark-border card, GL toploader); no third-party image.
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

describe("sleeveBandActive", () => {
  it("env override wins in both directions; unset uses the rules value", () => {
    expect(sleeveBandActive({ [SLEEVE_BAND_ENV]: "1" })).toBe(true);
    expect(sleeveBandActive({ [SLEEVE_BAND_ENV]: "on" })).toBe(true);
    expect(sleeveBandActive({ [SLEEVE_BAND_ENV]: "0" })).toBe(false);
    expect(sleeveBandActive({ [SLEEVE_BAND_ENV]: "off" })).toBe(false);
    expect(sleeveBandActive({})).toBe(true);
    expect(sleeveBandActive({ [SLEEVE_BAND_ENV]: "maybe" })).toBe(GRADE_RULES.sleeve_band?.enabled === true);
  });
});

describe("sleeve band on a card in an opaque sleeve", () => {
  it("flag off: the sleeve outline is still trusted (the known gap)", () => {
    const r = inspect("sleeve-sample1p06.jpg", "0");
    expect(r.precheck?.card_like.outline_confident).toBe(true);
    expect(r.precheck?.card_like.sleeve_band).toBeUndefined();
  }, 60000);

  it("flag on: not confident, its own retake, plain copy, never graded", () => {
    const r = inspect("sleeve-sample1p06.jpg", "1");
    expect(r.ok).toBe(false);
    expect(r.precheck?.card_like.outline_confident).toBe(false);
    expect(r.precheck?.card_like.sleeve_band).toBe(true);
    expect(firstFailingReason(r.precheck ?? null, { cv_prechecks: cvPrechecks() })).toBe("precheck_sleeve_band");
    expect(cvPrecheckUserMessage(["precheck_sleeve_band"], cvPrechecks())).toBe(COPY);
    expect(retakeUserMessage(["precheck_sleeve_band"], GRADE_RULES)).toBe(COPY);
  }, 60000);
});
