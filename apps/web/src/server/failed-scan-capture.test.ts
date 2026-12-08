import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/scans/route";
import { resetDefaultDb } from "./db";
import { GradingBusyError } from "./grading";
import { tinyPng } from "./image-meta";
import { syntheticCardPng } from "./grading/cv/synthetic";
import { InvalidGraderError, PaywallError } from "./scan-service";
import { PayloadTooLargeError } from "./scan-limits";
import {
  FAILED_SCAN_CAPTURE_MAX_BYTES,
  buildFailedScanCaptureRecord,
  isCaptureableServerError,
  isFailedScanCaptureEnabled,
  isFailedScanCaptureExpired,
  isRetakeScanResult,
  persistFailedScanCapture,
  queueFailedScanCaptureFromError,
  queueFailedScanCaptureFromResult,
  reasonCodesFromScanResult,
  reasonCodesFromServerError,
  resetFailedScanCaptureTestHooks,
  setFailedScanCaptureTestHooks,
} from "./failed-scan-capture";
import { createMemoryFailedScanStore, type FailedScanStore } from "./failed-scan-store";

process.env.TENCHECK_SLEEVE_BAND = "0";

const ENV_KEYS = [
  "FAILED_SCAN_CAPTURE",
  "BLOB_READ_WRITE_TOKEN",
  "DATABASE_PATH",
  "DATA_DIR",
  "VERCEL",
] as const;
const originalEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]])) as Record<
  (typeof ENV_KEYS)[number],
  string | undefined
>;

const CARD_MM = { w: 63.5, h: 88.9 };
const CARD_H = 1760;
const CARD_W = Math.round((CARD_H * CARD_MM.w) / CARD_MM.h);
const MARGIN = 80;
const LARGE = { width: CARD_W + MARGIN * 2, height: CARD_H + MARGIN * 2, margin: MARGIN };

function realCardPng(face: "front" | "back" = "front") {
  return syntheticCardPng({ ...LARGE, face, left: 55, right: 45, top: 52, bottom: 48 });
}

/** POST /api/scans caps Content-Length; PNG fixtures are too large, JPEGs of the same pixels are not. */
function realCardJpeg(face: "front" | "back" = "front") {
  const png = PNG.sync.read(realCardPng(face));
  return Buffer.from(jpeg.encode({ data: png.data, width: png.width, height: png.height }, 55).data);
}

let tmp = "";

function restoreEnv() {
  for (const key of ENV_KEYS) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
  resetFailedScanCaptureTestHooks();
  resetDefaultDb();
  if (tmp) {
    fs.rmSync(tmp, { recursive: true, force: true });
    tmp = "";
  }
}

afterEach(restoreEnv);

function enableFlag() {
  process.env.FAILED_SCAN_CAPTURE = "1";
  process.env.BLOB_READ_WRITE_TOKEN = "test-blob-token";
}

function identityLeak(value: unknown): string[] {
  const json = JSON.stringify(value);
  const hits: string[] = [];
  for (const needle of [
    "user_id",
    "userId",
    "device_id",
    "deviceId",
    "device-cap",
    "anonymous-web",
    "@example.com",
    "authorization",
    "x-device-id",
    "127.0.0.1",
    "blob.vercel-storage",
  ]) {
    if (json.toLowerCase().includes(needle.toLowerCase())) hits.push(needle);
  }
  return hits;
}

describe("failed-scan capture flag", () => {
  it("is off unless FAILED_SCAN_CAPTURE=1 and a blob token is present", () => {
    delete process.env.FAILED_SCAN_CAPTURE;
    process.env.BLOB_READ_WRITE_TOKEN = "token";
    expect(isFailedScanCaptureEnabled()).toBe(false);
    process.env.FAILED_SCAN_CAPTURE = "1";
    delete process.env.BLOB_READ_WRITE_TOKEN;
    expect(isFailedScanCaptureEnabled()).toBe(false);
    process.env.BLOB_READ_WRITE_TOKEN = "token";
    expect(isFailedScanCaptureEnabled()).toBe(true);
    process.env.FAILED_SCAN_CAPTURE = "0";
    expect(isFailedScanCaptureEnabled()).toBe(false);
  });
});

describe("failed-scan capture selection", () => {
  it("captures any retake reason including not_a_card, and skips graded scans", () => {
    expect(isRetakeScanResult({ estimate: { retake_reasons: ["not_a_card"], reshoot_required: true } })).toBe(true);
    expect(reasonCodesFromScanResult({ estimate: { retake_reasons: ["not_a_card"] } })).toEqual(["not_a_card"]);
    expect(
      isRetakeScanResult({
        estimate: { reshoot_required: false, retake_reasons: [], grade_range: { low: 8, high: 9 } } as never,
        verdict: { kind: "submit" },
      }),
    ).toBe(false);
    expect(isCaptureableServerError(new GradingBusyError())).toBe(true);
    expect(isCaptureableServerError(new InvalidGraderError())).toBe(false);
    expect(isCaptureableServerError(new PayloadTooLargeError())).toBe(false);
    expect(isCaptureableServerError(new PaywallError({ canScan: false } as never))).toBe(false);
    expect(reasonCodesFromServerError(new GradingBusyError())).toEqual(["grading_busy"]);
  });

  it("treats captures older than 7 days as expired", () => {
    const now = Date.parse("2026-12-08T00:00:00.000Z");
    expect(isFailedScanCaptureExpired("2026-12-01T00:00:00.000Z", now)).toBe(true);
    expect(isFailedScanCaptureExpired("2026-12-02T00:00:00.001Z", now)).toBe(false);
  });
});

describe("failed-scan persist", () => {
  it("stores the expected fields from an upload and no identity", async () => {
    enableFlag();
    const store = createMemoryFailedScanStore();
    setFailedScanCaptureTestHooks({ store });
    const front = tinyPng(32, 48, 180);
    const back = tinyPng(32, 48, 80);
    await persistFailedScanCapture({
      scanId: "scan-persist-1",
      reasonCodes: ["not_a_card"],
      timings: { multipart_parse: 11, gemini: 900 },
      appVersion: "13",
      appBuild: "13",
      front,
      back,
      createdAt: "2026-12-08T01:00:00.000Z",
    });
    const hit = await store.get("scan-persist-1");
    expect(hit).toMatchObject({
      scan_id: "scan-persist-1",
      reason_codes: ["not_a_card"],
      timings_ms: { multipart_parse: 11, gemini: 900 },
      app_version: "13",
      app_build: "13",
      created_at: "2026-12-08T01:00:00.000Z",
      image_source: "upload",
      front: { width: 32, height: 48, bytes: front.byteLength },
      back: { width: 32, height: 48, bytes: back.byteLength },
    });
    expect(hit?.front_bytes.equals(front)).toBe(true);
    expect(hit?.back_bytes?.equals(back)).toBe(true);
    const { front_bytes: _f, back_bytes: _b, ...meta } = hit!;
    expect(identityLeak(meta)).toEqual([]);
    expect(Object.keys(meta).sort()).toEqual(
      [
        "app_build",
        "app_version",
        "back",
        "created_at",
        "front",
        "image_source",
        "reason_codes",
        "scan_id",
        "timings_ms",
      ].sort(),
    );
  });

  it("skips over-size uploads and swallows storage throws", async () => {
    enableFlag();
    const put = vi.fn(async () => {
      throw new Error("blob down https://store.private.blob.vercel-storage.com/x");
    });
    const store: FailedScanStore = {
      put,
      async list() {
        return [];
      },
      async get() {
        return null;
      },
      async delete() {},
    };
    setFailedScanCaptureTestHooks({ store });
    const huge = Buffer.alloc(FAILED_SCAN_CAPTURE_MAX_BYTES + 1, 1);
    await persistFailedScanCapture({
      scanId: "too-big",
      reasonCodes: ["internal_error"],
      appVersion: null,
      appBuild: null,
      front: huge,
      back: null,
    });
    expect(put).not.toHaveBeenCalled();
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    await persistFailedScanCapture({
      scanId: "scan-throw",
      reasonCodes: ["internal_error"],
      appVersion: null,
      appBuild: null,
      front: tinyPng(),
      back: null,
    });
    expect(put).toHaveBeenCalledTimes(1);
    expect(err).toHaveBeenCalled();
    const logged = String(err.mock.calls[0]?.[0]);
    expect(logged).toMatch(/blob down/);
    expect(logged).not.toMatch(/https?:\/\//);
    err.mockRestore();
  });
});

describe("failed-scan capture POST /api/scans", () => {
  function setupDb() {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tencheck-cap-"));
    process.env.DATABASE_PATH = path.join(tmp, "t.sqlite");
    process.env.DATA_DIR = tmp;
    delete process.env.VERCEL;
    resetDefaultDb();
  }

  function multipart(front: Buffer, back: Buffer | null, extra?: { deviceId?: string; version?: string }) {
    const form = new FormData();
    form.append("front", new File([new Uint8Array(front)], "front.jpg", { type: "image/jpeg" }));
    if (back) form.append("back", new File([new Uint8Array(back)], "back.jpg", { type: "image/jpeg" }));
    form.append("cardId", "griffey-1989-ud");
    return new Request("http://localhost/api/scans", {
      method: "POST",
      headers: {
        "x-device-id": extra?.deviceId ?? "device-cap",
        "x-app-version": extra?.version ?? "13",
        "x-app-build": extra?.version ?? "13",
      },
      body: form,
    });
  }

  it("does not call storage when the flag is off", async () => {
    setupDb();
    delete process.env.FAILED_SCAN_CAPTURE;
    process.env.BLOB_READ_WRITE_TOKEN = "test-blob-token";
    const put = vi.fn(async () => {});
    const store: FailedScanStore = {
      put,
      async list() {
        return [];
      },
      async get() {
        return null;
      },
      async delete() {},
    };
    const schedule = vi.fn();
    setFailedScanCaptureTestHooks({ store, schedule });
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const res = await POST(multipart(realCardJpeg(), null));
    info.mockRestore();
    expect(res.status).toBe(200);
    const json = (await res.json()) as { estimate?: { reshoot_required?: boolean } };
    expect(json.estimate?.reshoot_required).toBe(true);
    expect(schedule).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });

  it("stores a failed (retake) scan with expected fields and no identity", async () => {
    setupDb();
    enableFlag();
    const store = createMemoryFailedScanStore();
    let pending: Promise<void> | undefined;
    setFailedScanCaptureTestHooks({
      store,
      schedule: (task) => {
        pending = task();
      },
    });
    const front = realCardJpeg();
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const res = await POST(multipart(front, null));
    info.mockRestore();
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      id: string;
      user_id: string;
      estimate: { reshoot_required?: boolean; retake_reasons?: string[] };
    };
    expect(json.user_id).toBeTruthy();
    expect(json.estimate.reshoot_required === true || (json.estimate.retake_reasons?.length ?? 0) > 0).toBe(true);
    await pending;
    const listed = await store.list();
    expect(listed).toHaveLength(1);
    expect(listed[0]?.scan_id).toBe(json.id);
    expect(listed[0]?.reason_codes.length).toBeGreaterThan(0);
    expect(listed[0]?.app_version).toBe("13");
    expect(listed[0]?.app_build).toBe("13");
    expect(listed[0]?.image_source).toBe("upload");
    expect(listed[0]?.front.bytes).toBe(front.byteLength);
    expect(listed[0]?.timings_ms).toBeTruthy();
    expect(identityLeak(listed)).toEqual([]);
    const hit = await store.get(json.id);
    expect(hit?.front_bytes.equals(front)).toBe(true);
    expect(JSON.stringify(listed[0])).not.toBe(JSON.stringify(json));
  });

  it("stores nothing for a graded scan when the flag is on", async () => {
    setupDb();
    enableFlag();
    const store = createMemoryFailedScanStore();
    let pending: Promise<void> | undefined;
    const schedule = vi.fn((task: () => Promise<void>) => {
      pending = task();
    });
    setFailedScanCaptureTestHooks({ store, schedule });
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const res = await POST(multipart(realCardJpeg(), realCardJpeg("back")));
    info.mockRestore();
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      estimate: { reshoot_required?: boolean; retake_reasons?: string[] };
      grade: { low: number | null };
    };
    expect(json.estimate.reshoot_required).toBe(false);
    expect(json.estimate.retake_reasons ?? []).toEqual([]);
    expect(json.grade.low).not.toBeNull();
    if (pending) await pending;
    expect(await store.list()).toEqual([]);
    expect(schedule).not.toHaveBeenCalled();
  });

  it("does not change the response when storage throws", async () => {
    setupDb();
    enableFlag();
    const store: FailedScanStore = {
      async put() {
        throw new Error("blob down");
      },
      async list() {
        return [];
      },
      async get() {
        return null;
      },
      async delete() {},
    };
    let pending: Promise<void> | undefined;
    setFailedScanCaptureTestHooks({
      store,
      schedule: (task) => {
        pending = task();
      },
    });
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await POST(multipart(realCardJpeg(), null));
    const status = res.status;
    const json = await res.json();
    await pending;
    info.mockRestore();
    error.mockRestore();
    expect(status).toBe(200);
    expect((json as { estimate?: { reshoot_required?: boolean } }).estimate?.reshoot_required).toBe(true);
    expect((json as { id?: string }).id).toBeTruthy();
  });
});

describe("queue helpers do not throw", () => {
  it("ignores graded results and client errors even when enabled", () => {
    enableFlag();
    const put = vi.fn(async () => {});
    const store: FailedScanStore = {
      put,
      async list() {
        return [];
      },
      async get() {
        return null;
      },
      async delete() {},
    };
    const schedule = vi.fn();
    setFailedScanCaptureTestHooks({ store, schedule });
    const request = new Request("http://localhost/api/scans", {
      headers: { "x-app-version": "13", "x-device-id": "device-cap" },
    });
    queueFailedScanCaptureFromResult({
      result: {
        id: "graded",
        estimate: { reshoot_required: false, retake_reasons: [] },
        verdict: { kind: "submit" },
      } as never,
      front: tinyPng(),
      back: tinyPng(),
      request,
    });
    queueFailedScanCaptureFromError({
      err: new InvalidGraderError(),
      front: tinyPng(),
      back: null,
      request,
      scanId: "nope",
    });
    expect(schedule).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });

  it("buildFailedScanCaptureRecord uses upload pixels and byte size", () => {
    const front = tinyPng(40, 60, 100);
    const record = buildFailedScanCaptureRecord({
      scanId: "scan-meta",
      reasonCodes: ["missing_back"],
      appVersion: "13",
      appBuild: null,
      front,
      back: null,
      timings: { persist: 4 },
    });
    expect(record?.front).toEqual({ width: 40, height: 60, bytes: front.byteLength });
    expect(record?.back).toBeNull();
    expect(record?.timings_ms).toEqual({ persist: 4 });
  });
});
