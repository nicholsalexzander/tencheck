import { describe, expect, it } from "vitest";
import { GRADE_RULES } from "@tencheck/shared";
import { sharePageCopy } from "./copy";

describe("public share page copy", () => {
  it("shows the JSON SGC back-centering label when the grader is SGC", () => {
    const fromJson = GRADE_RULES.graders.sgc.back_centering?.display_label;
    expect(fromJson).toBe("SGC back centering: TenCheck interpretation");
    expect(sharePageCopy("SGC").backCenteringNote).toBe(fromJson);
  });

  it("omits the back-centering label for PSA and CGC", () => {
    expect(sharePageCopy("PSA").backCenteringNote).toBeNull();
    expect(sharePageCopy("CGC").backCenteringNote).toBeNull();
  });
});
