import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_GEMINI_FALLBACK_MODEL,
  DEFAULT_GEMINI_MODEL,
  HYBRID_PRECHECK_MODEL,
  SCAN_CLIENT_TIMEOUT_MS,
  UNIDENTIFIED_CARD_NAME,
  computeEntitlement,
  hybridModelVersion,
} from "@tencheck/shared";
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
  it("waits 115s on the scan POST so a JSON timeout can arrive before the client aborts", () => {
    expect(SCAN_CLIENT_TIMEOUT_MS).toBe(115_000);
    const src = readFileSync(fileURLToPath(new URL("./scan.ts", import.meta.url)), "utf8");
    expect(src).toContain("timeoutMs: SCAN_CLIENT_TIMEOUT_MS");
    expect(src).toContain("signal: opts?.signal");
  });
});

describe("Expo fetch FormData", () => {
  it("does not append React Native {uri,name,type} parts or construct Blobs from bytes", () => {
    const src = readFileSync(fileURLToPath(new URL("./scan.ts", import.meta.url)), "utf8");
    expect(src).not.toMatch(/uri:\s*part\.uri/);
    expect(src).toContain("buildScanUploadForm");
    const formSrc = readFileSync(fileURLToPath(new URL("./scan-form.ts", import.meta.url)), "utf8");
    expect(formSrc).not.toMatch(/new Blob\s*\(/);
    expect(formSrc).toContain("bytes:");
  });
});

describe("post-200 reshoot payload", () => {
  it("accepts a 200 not-a-card body with an id and null grade_range", () => {
    const payload = scanPayloadFromApiJson(
      {
        id: "7900bec5-94a2-4961-a8ca-80398b58e3cd",
        grader: "PSA",
        estimate: {
          reshoot_required: true,
          retake_reasons: ["precheck_not_card_like"],
          grade_range: { low: null, high: null },
          confidence: null,
        },
        grade: { low: null, high: null, confidence: null },
        verdict: { kind: "reshoot", label: "Reshoot", grader: "PSA" },
        entitlement,
      },
      false,
      { front: "file://front.jpg", back: "file://back.jpg" },
    );
    expect(payload.id).toBe("7900bec5-94a2-4961-a8ca-80398b58e3cd");
    expect(payload.estimate.reshoot_required).toBe(true);
    expect(payload.grade.low).toBeNull();
    expect(payload.card.cardName).toBe(UNIDENTIFIED_CARD_NAME);
    expect(payload.card.cardName).not.toMatch(/Charizard/i);
    expect(payload.card.raw).toBe(0);
    expect(payload.verdict.kind).toBe("reshoot");
  });

  it("does not throw when card, verdict, or grade_range are missing", () => {
    const payload = scanPayloadFromApiJson({ id: "s-sparse", grader: "PSA" }, false);
    expect(payload.id).toBe("s-sparse");
    expect(payload.card.cardName).toBe(UNIDENTIFIED_CARD_NAME);
    expect(payload.card.cardName).not.toMatch(/Charizard/i);
    expect(payload.verdict.kind).toBe("reshoot");
    expect(payload.grade.low).toBeNull();
  });
});

describe("scan card identity", () => {
  it("does not hardcode Charizard on the live scan draft or remote upload", () => {
    const scanSrc = readFileSync(fileURLToPath(new URL("./scan.ts", import.meta.url)), "utf8");
    const screenSrc = readFileSync(fileURLToPath(new URL("../app/scan.tsx", import.meta.url)), "utf8");
    const payloadSrc = readFileSync(fileURLToPath(new URL("./scan-payload.ts", import.meta.url)), "utf8");
    expect(screenSrc).not.toContain("charizard-base-holo");
    expect(screenSrc).not.toContain("SAMPLE_PRICE_CARD_ID");
    expect(scanSrc).not.toContain("charizard-base-holo");
    expect(payloadSrc).not.toContain("charizard-base-holo");
  });

  it("keeps a known catalog card when the API identifies one", () => {
    const payload = scanPayloadFromApiJson(
      {
        id: "s-known",
        grader: "PSA",
        card: { cardId: "gengar-fossil-holo", cardName: "Gengar Holo" },
        entitlement,
      },
      false,
    );
    expect(payload.card.cardId).toBe("gengar-fossil-holo");
    expect(payload.card.cardName).toBe("Gengar Holo");
    expect(payload.card.raw).toBeGreaterThan(0);
  });
});

describe("single-grader capture contract", () => {
  it("sends the capture-screen grader with the scan and persists it as the default", () => {
    const scanSrc = readFileSync(fileURLToPath(new URL("./scan.ts", import.meta.url)), "utf8");
    const screenSrc = readFileSync(fileURLToPath(new URL("../app/scan.tsx", import.meta.url)), "utf8");
    const resultSrc = readFileSync(fileURLToPath(new URL("../app/result/[id].tsx", import.meta.url)), "utf8");
    expect(screenSrc).toContain("GraderPicker");
    expect(screenSrc).toContain("setPreferredGrader");
    expect(screenSrc).not.toContain("showGrader");
    expect(scanSrc).toContain('action: "start"');
    expect(scanSrc).toContain("cardId: input.cardId");
    expect(scanSrc).toContain("grader,");
    expect(resultSrc).not.toContain("Compare all three");
    expect(resultSrc).not.toContain("GraderPicker");
  });
});

describe("optional grading model fields", () => {
  it("keeps parsing when grading_model and graded_by_backup are omitted", () => {
    const payload = scanPayloadFromApiJson(
      {
        id: "s-old",
        grader: "PSA",
        model_version: hybridModelVersion(DEFAULT_GEMINI_MODEL),
        entitlement,
      },
      false,
    );
    expect(payload.id).toBe("s-old");
    expect(payload.grading_model).toBe(DEFAULT_GEMINI_MODEL);
    expect(payload.graded_by_backup).toBe(false);
  });

  it("derives a backup grade from model_version when the new fields are missing", () => {
    const payload = scanPayloadFromApiJson(
      {
        id: "s-fallback",
        grader: "PSA",
        model_version: hybridModelVersion(DEFAULT_GEMINI_FALLBACK_MODEL),
        entitlement,
      },
      false,
    );
    expect(payload.grading_model).toBe(DEFAULT_GEMINI_FALLBACK_MODEL);
    expect(payload.graded_by_backup).toBe(true);
  });

  it("does not invent a Gemini id for a precheck model_version", () => {
    const payload = scanPayloadFromApiJson(
      {
        id: "s-precheck",
        grader: "PSA",
        model_version: hybridModelVersion(HYBRID_PRECHECK_MODEL),
        estimate: { reshoot_required: true, retake_reasons: ["precheck_not_card_like"] },
        entitlement,
      },
      false,
    );
    expect(payload.grading_model).toBeNull();
    expect(payload.graded_by_backup).toBe(false);
    expect(payload.model_version).not.toContain("gemini");
  });
});

describe("capture telemetry upload", () => {
  it("sends optional capture_meta with the multipart scan and shows the surface hint", () => {
    const scanSrc = readFileSync(fileURLToPath(new URL("./scan.ts", import.meta.url)), "utf8");
    const formSrc = readFileSync(fileURLToPath(new URL("./scan-form.ts", import.meta.url)), "utf8");
    const screenSrc = readFileSync(fileURLToPath(new URL("../app/scan.tsx", import.meta.url)), "utf8");
    expect(scanSrc).toContain("serializeCaptureMeta");
    expect(scanSrc).toContain("capture_meta");
    expect(formSrc).toContain('form.append("capture_meta"');
    expect(formSrc).not.toContain("capture_hint");
    expect(screenSrc).toContain("SCAN_SURFACE_HINT");
    expect(screenSrc).toContain("buildCaptureMetaFace");
    expect(screenSrc).toContain("captureMetaFront");
  });
});
