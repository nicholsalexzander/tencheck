import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { SLEEVE_BAND_ENV, inspectCardImage } from "./card-vision";

// PR #27 round 5: the sleeve-band rule must not change dark-border cards or toploaders (own file so
// each test file stays well under the CI worker time limit). Fixtures are synthetic.
const FX = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const saved = process.env[SLEEVE_BAND_ENV];
afterEach(() => {
  if (saved === undefined) delete process.env[SLEEVE_BAND_ENV];
  else process.env[SLEEVE_BAND_ENV] = saved;
});

function inspect(file: string, flag: "1" | "0") {
  process.env[SLEEVE_BAND_ENV] = flag;
  return inspectCardImage(readFileSync(join(FX, file)), "front");
}

describe("sleeve band leaves these alone", () => {
  for (const file of ["e2-modern-dark-f35-u1600.jpg", "e2-modern-dark-f50-u1600.jpg", "held-modern-toploader1p12.jpg"]) {
    it(`${file}: same result flag on and off`, () => {
      const off = inspect(file, "0");
      const on = inspect(file, "1");
      expect(on.ok).toBe(off.ok);
      expect(on.precheck?.card_like.sleeve_band).toBeUndefined();
    }, 120000);
  }
});
