import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SCAN_CLIENT_TIMEOUT_MS, computeEntitlement } from "@tencheck/shared";
import { scanPayloadFromApiJson } from "./scan-payload";
import { scanPhotoSources, scanUploadParts, uploadUsesCapturedPhotos } from "./scan-photos";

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

  it("keeps captured photo URIs on the payload the grading/result screens read", () => {
    const front = "file://captured-front.jpg";
    const back = "file://captured-back.jpg";
    const payload = scanPayloadFromApiJson(
      {
        id: "s3",
        sample_grade: false,
        grader: "PSA",
        grade: { low: 8, high: 9, confidence: 0.7 },
        estimate: { grade_range: { low: 8, high: 9 }, confidence: 0.7 },
        card: { cardName: "Real card", set: "Origin Set", year: 2026 },
        verdict: { kind: "borderline", label: "maybe", grader: "PSA" },
        entitlement,
      },
      false,
      { front, back },
    );
    expect(payload.front_uri).toBe(front);
    expect(payload.back_uri).toBe(back);
    const shown = scanPhotoSources(
      { frontUri: payload.front_uri, backUri: payload.back_uri },
      { front: 1, back: 2 },
    );
    expect(shown.front).toEqual({ uri: front });
    expect(shown.back).toEqual({ uri: back });
    expect(shown.usedBundledSample).toBe(false);
    const parts = scanUploadParts({ frontUri: front, backUri: back });
    expect(uploadUsesCapturedPhotos(parts, { frontUri: front, backUri: back })).toBe(true);
  });
});

describe("remote scan client timeout", () => {
  it("waits 55s on the scan POST so a JSON timeout can arrive before the client aborts", () => {
    expect(SCAN_CLIENT_TIMEOUT_MS).toBe(55_000);
    const src = readFileSync(fileURLToPath(new URL("./scan.ts", import.meta.url)), "utf8");
    expect(src).toContain("timeoutMs: SCAN_CLIENT_TIMEOUT_MS");
  });
});
