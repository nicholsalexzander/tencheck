import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { computeEntitlement } from "@tencheck/shared";
import { clearScanDraft, getScanDraft, setScanDraft } from "./scan-draft";
import {
  requestFailedScanRetry,
  resetScanSubmitForTests,
  scanDraftKey,
  submitScanDraft,
} from "./scan-submit";
import type { ScanDraft, ScanPayload } from "./types";

const entitlement = computeEntitlement({ completedScanCount: 0, plan: "free" });

function payload(id: string): ScanPayload {
  return {
    id,
    created_at: "2026-12-07T00:00:00.000Z",
    preview: false,
    front_uri: "file://front.jpg",
    back_uri: "file://back.jpg",
    grader: "PSA",
    grade: { low: 8, high: 9, confidence: 0.7 },
    grade_labels: { low: "8", high: "9" },
    limiting_factor: "unknown",
    photo_quality: [],
    model_version: "test",
    cost_usd: 0,
    estimate: { grade_range: { low: 8, high: 9 }, confidence: 0.7 },
    card: { cardName: "x", set: "y", year: 2026, label: "sample" },
    verdict: { kind: "borderline", label: "maybe", grader: "PSA" },
    share_image_url: "",
    disclaimer: "",
    sample_prices_label: "",
    entitlement,
  } as unknown as ScanPayload;
}

const draft: ScanDraft = {
  id: "dft_1",
  frontUri: "file://front.jpg",
  backUri: "file://back.jpg",
};

afterEach(() => {
  resetScanSubmitForTests();
  clearScanDraft();
});

describe("submitScanDraft", () => {
  it("keys a draft by id and photo URIs", () => {
    expect(scanDraftKey(draft)).toBe("dft_1|file://front.jpg|file://back.jpg");
  });

  it("a remount does not double-upload; it awaits or reuses the same result", async () => {
    let calls = 0;
    let release: (value: ScanPayload) => void = () => {};
    const first = payload("scan-1");
    const run = async () => {
      calls += 1;
      return new Promise<ScanPayload>((resolve) => {
        release = resolve;
      });
    };

    setScanDraft(draft);
    const inFlight = submitScanDraft(draft, { run });
    const remount = submitScanDraft(draft, { run });
    expect(calls).toBe(1);

    release(first);
    await expect(inFlight).resolves.toMatchObject({ id: "scan-1" });
    await expect(remount).resolves.toMatchObject({ id: "scan-1" });
    expect(calls).toBe(1);
    expect(getScanDraft()?.submitted).toBe(true);

    const afterFinish = await submitScanDraft(draft, { run });
    expect(afterFinish.id).toBe("scan-1");
    expect(calls).toBe(1);
  });

  it("explicit retry after failure resends; a remount without retry does not", async () => {
    const ok = payload("scan-2");
    let calls = 0;
    const run = async () => {
      calls += 1;
      if (calls === 1) throw new Error("grading_busy");
      return ok;
    };

    await expect(submitScanDraft(draft, { run })).rejects.toThrow("grading_busy");
    expect(calls).toBe(1);

    await expect(submitScanDraft(draft, { run })).rejects.toThrow("grading_busy");
    expect(calls).toBe(1);

    await expect(submitScanDraft(draft, { run, retry: true })).resolves.toMatchObject({ id: "scan-2" });
    expect(calls).toBe(2);
  });

  it("requestFailedScanRetry lets the next submit resend a failed attempt", async () => {
    const ok = payload("scan-3");
    let calls = 0;
    const run = async () => {
      calls += 1;
      if (calls === 1) throw new Error("network");
      return ok;
    };

    await expect(submitScanDraft(draft, { run })).rejects.toThrow("network");
    requestFailedScanRetry();
    await expect(submitScanDraft(draft, { run })).resolves.toMatchObject({ id: "scan-3" });
    expect(calls).toBe(2);
  });

  it("retry does not start a second upload of an in-flight or finished scan", async () => {
    const ok = payload("scan-4");
    let calls = 0;
    const run = async () => {
      calls += 1;
      return ok;
    };
    await submitScanDraft(draft, { run });
    await submitScanDraft(draft, { run, retry: true });
    expect(calls).toBe(1);
  });
});

describe("grading and scan wiring", () => {
  it("grading reuses submitScanDraft, Retry requests a failed resend, and Use photo can disable", () => {
    const grading = readFileSync(fileURLToPath(new URL("../app/grading.tsx", import.meta.url)), "utf8");
    const scanScreen = readFileSync(fileURLToPath(new URL("../app/scan.tsx", import.meta.url)), "utf8");
    expect(grading).toContain("submitScanDraft(draft, { run: runScan })");
    expect(grading).toContain("requestFailedScanRetry");
    expect(grading).toContain("clearScanDraft");
    expect(grading).not.toContain("runScan(draft");
    expect(scanScreen).toContain("disabled={usePhotoLocked}");
    expect(scanScreen).toContain("confirmScanPhotoTap");
  });
});
