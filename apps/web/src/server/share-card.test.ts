import { describe, expect, it } from "vitest";
import { GRADE_RULES } from "@tencheck/shared";
import { shareCardCopy, type ShareCardInput } from "./share-card";

const fromJson = GRADE_RULES.graders.sgc.back_centering?.display_label;

function input(grader: string): ShareCardInput {
  return {
    cardName: "Ember Drake",
    setLine: "2026 · Origin Set",
    grader,
    grade: { low: 9.5, high: 10, confidence: 0.82 },
    values: { raw: 64, grade9: 151, grade10: 333 },
    verdict: { kind: "submit", label: "Submit to SGC", expectedNetUsd: 40 },
  };
}

describe("share card copy", () => {
  it("shows the JSON SGC back-centering label on an SGC share image", () => {
    expect(fromJson).toBe("SGC back centering: TenCheck interpretation");
    const copy = shareCardCopy(input("SGC"));
    expect(copy.backCenteringNote).toBe(fromJson);
    expect(copy.range).toBe("9.5–10");
  });

  it("omits the back-centering label for PSA and CGC share images", () => {
    expect(shareCardCopy(input("PSA")).backCenteringNote).toBeNull();
    expect(shareCardCopy(input("CGC")).backCenteringNote).toBeNull();
  });
});
