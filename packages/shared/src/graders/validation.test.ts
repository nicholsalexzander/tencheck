import { describe, expect, it } from "vitest";
import { GRADER_IDS } from "./ids";
import { OFFICIAL_GRADED_SAMPLE_COUNT, VALIDATION_MIN_N, validationFor } from "./validation";

describe("grader validation", () => {
  it("defaults CGC and SGC official labeled samples to 0 and flags n<30 unvalidated", () => {
    expect(VALIDATION_MIN_N).toBe(30);
    expect(OFFICIAL_GRADED_SAMPLE_COUNT.CGC).toBe(0);
    expect(OFFICIAL_GRADED_SAMPLE_COUNT.SGC).toBe(0);
    for (const grader of GRADER_IDS) {
      const meta = validationFor(grader);
      expect(meta.officialGradedSampleCount).toBeLessThan(VALIDATION_MIN_N);
      expect(meta.validation).toBe("unvalidated");
    }
  });
});
