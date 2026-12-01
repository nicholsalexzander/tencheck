import { describe, expect, it } from "vitest";
import { computeEntitlement } from "@tencheck/shared";
import { scanPayloadFromApiJson } from "./scan-payload";

const entitlement = computeEntitlement({ completedScanCount: 0, plan: "free" });

describe("scanPayloadFromApiJson", () => {
  it("sets preview from sample_grade instead of hard-coding false", () => {
    const stub = scanPayloadFromApiJson(
      {
        id: "s1",
        sample_grade: true,
        grader: "PSA",
        grade: { low: 8, high: 9, confidence: 0.7 },
        estimate: { grade_range: { low: 8, high: 9 }, confidence: 0.7 },
        card: { cardName: "x", set: "y", year: 2026 },
        verdict: { kind: "borderline", label: "maybe", grader: "PSA" },
        entitlement,
      },
      false,
    );
    expect(stub.preview).toBe(true);
    expect(stub.sample_grade).toBe(true);

    const live = scanPayloadFromApiJson(
      {
        id: "s2",
        sample_grade: false,
        grader: "PSA",
        grade: { low: 8, high: 9, confidence: 0.7 },
        estimate: { grade_range: { low: 8, high: 9 }, confidence: 0.7 },
        card: { cardName: "x", set: "y", year: 2026 },
        verdict: { kind: "borderline", label: "maybe", grader: "PSA" },
        entitlement,
      },
      false,
    );
    expect(live.preview).toBe(false);
    expect(live.sample_grade).toBe(false);
  });
});
