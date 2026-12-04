import { describe, expect, it } from "vitest";
import { STUB_MODEL_VERSION } from "./constants";
import { gradeWithStub, hashBytesToInt, inspectImageBytes } from "./stub-grader";
import { computeVerdict } from "./verdict";
import { requireSampleCard, sampleValuesFor } from "./sample-prices";

function bytes(text: string, minLength = 16_000): Uint8Array {
  const seed = new TextEncoder().encode(text);
  const out = new Uint8Array(Math.max(minLength, seed.length));
  for (let i = 0; i < out.length; i++) {
    out[i] = seed[i % seed.length]!;
  }
  return out;
}

describe("hashBytesToInt", () => {
  it("is deterministic and order-sensitive", () => {
    const a = bytes("front-a");
    const b = bytes("back-b");
    expect(hashBytesToInt([a, b])).toBe(hashBytesToInt([a, b]));
    expect(hashBytesToInt([a, b])).not.toBe(hashBytesToInt([b, a]));
  });
});

describe("gradeWithStub", () => {
  it("returns the same estimate for the same photo pair", () => {
    const front = bytes("ember-drake-front");
    const back = bytes("ember-drake-back");
    const input = {
      front,
      back,
      cardCategory: "pokemon" as const,
      cardName: "1999 Base Set Ember Drake",
      grader: "PSA" as const,
    };
    const a = gradeWithStub(input);
    const b = gradeWithStub(input);
    expect(a.estimate).toEqual(b.estimate);
    expect(a.modelVersion).toBe(STUB_MODEL_VERSION);
    expect(a.sampleGrade).toBe(true);
    expect(a.costUsd).toBe(0);
    expect(a.estimate.grade_range!.low).toBeLessThanOrEqual(a.estimate.grade_range!.high);
  });

  it("changes when either photo changes", () => {
    const front = bytes("front-stable");
    const first = gradeWithStub({
      front,
      back: bytes("back-one"),
      cardCategory: "pokemon",
      cardName: "card",
      grader: "PSA",
    });
    const second = gradeWithStub({
      front,
      back: bytes("back-two"),
      cardCategory: "pokemon",
      cardName: "card",
      grader: "PSA",
    });
    const sameFrontOnly = gradeWithStub({
      front,
      back: bytes("back-one"),
      cardCategory: "pokemon",
      cardName: "card",
      grader: "PSA",
    });
    expect(first.estimate).toEqual(sameFrontOnly.estimate);
    expect(JSON.stringify(first.estimate)).not.toEqual(JSON.stringify(second.estimate));
  });

  it("never predicts a 10 without a back photo", () => {
    const result = gradeWithStub({
      front: bytes("solo-front"),
      back: null,
      cardCategory: "pokemon",
      cardName: "1999 Base Set Ember Drake",
      grader: "PSA",
    });
    expect(result.estimate.grade_range!.high).toBeLessThanOrEqual(8);
    expect(result.estimate.grade_range!.low).not.toBe(10);
    expect(result.estimate.grade_range!.high).not.toBe(10);
    expect(result.estimate.photo_quality.missing_back).toBe(true);
    expect(result.estimate.reshoot_required).toBe(true);
  });

  it("pairs the stub with bundled sample prices for a verdict", () => {
    const graded = gradeWithStub({
      front: bytes("front-values"),
      back: bytes("back-values"),
      cardCategory: "pokemon",
      cardName: "Charizard Holo",
      grader: "PSA",
    });
    const values = sampleValuesFor(requireSampleCard("charizard-base-holo"));
    const verdict = computeVerdict({ estimate: graded.estimate, values });
    expect(values.sample).toBe(true);
    expect(verdict.samplePrices).toBe(true);
    expect(verdict.fee.tier?.feeUsd).toBeGreaterThan(0);
    expect(["submit", "dont_submit", "borderline", "reshoot", "cannot_grade"]).toContain(verdict.kind);
  });

  it("returns exactly one company prediction for the chosen grader", () => {
    const front = bytes("front-grader");
    const back = bytes("back-grader");
    for (const grader of ["PSA", "CGC", "SGC"] as const) {
      const out = gradeWithStub({
        front,
        back,
        cardCategory: "pokemon",
        cardName: "card",
        grader,
      });
      expect(Object.keys(out.estimate.company_predictions ?? {})).toEqual([grader]);
      expect(out.grader).toBe(grader);
      const pred = out.estimate.company_predictions?.[grader];
      if (pred?.engine_status !== "retake") {
        expect(pred?.engine_status).toBe("stub");
        expect(pred?.engine_status).not.toBe("graded");
      }
    }
  });

  it("throws when grader is omitted instead of silently using PSA", () => {
    expect(() =>
      gradeWithStub({
        front: bytes("front-missing"),
        back: bytes("back-missing"),
        cardCategory: "pokemon",
        cardName: "card",
        grader: undefined as unknown as "PSA",
      }),
    ).toThrow(/grader is required/);
  });
});

describe("inspectImageBytes", () => {
  it("reports byte length for unknown buffers", () => {
    const buf = bytes("not-an-image", 100);
    const meta = inspectImageBytes(buf);
    expect(meta.bytes).toBe(100);
    expect(meta.format).toBe("unknown");
  });
});
