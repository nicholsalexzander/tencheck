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
  deleteExpiredFailedScanCaptures,
  isCaptureableServerError,
  isFailedScanCaptureEnabled,
  isFailedScanCaptureExpired,
  isRetakeScanResult,
  persistFailedScanCapture,
  queueFailedScanCapture,
  queueFailedScanCaptureFromError,
  queueFailedScanCaptureFromResult,
  reasonCodesFromScanResult,
  reasonCodesFromServerError,
  resetFailedScanCaptureTestHooks,
  setFailedScanCaptureTestHooks,
} from "./failed-scan-capture";
import { stripJpegMetadata } from "./failed-scan-jpeg";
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

function tinyJpeg(): Buffer {
  const width = 8;
  const height = 8;
  const data = Buffer.alloc(width * height * 4, 120);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return Buffer.from(jpeg.encode({ data, width, height }, 80).data);
}

function jpegWithExifGps(base: Buffer): Buffer {
  const payload = Buffer.concat([
    Buffer.from("Exif\0\0", "binary"),
    Buffer.from("II"),
    Buffer.from([42, 0]),
    Buffer.from([8, 0, 0, 0]),
    Buffer.from([1, 0]),
    Buffer.from([0x25, 0x88, 0x04, 0x00, 0x01, 0x00, 0x00, 0x00, 26, 0, 0, 0]),
    Buffer.from("GPS"),
  ]);
  const app1 = Buffer.alloc(4 + payload.length);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1.writeUInt16BE(2 + payload.length, 2);
  payload.copy(app1, 4);
  return Buffer.concat([base.subarray(0, 2), app1, base.subarray(2)]);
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

  it("strips EXIF GPS from stored JPEG bytes and size fields", async () => {
    enableFlag();
    const store = createMemoryFailedScanStore();
    setFailedScanCaptureTestHooks({ store });
    const original = jpegWithExifGps(tinyJpeg());
    expect(original.includes(Buffer.from("Exif"))).toBe(true);
    expect(original.includes(Buffer.from("GPS"))).toBe(true);
    const stripped = stripJpegMetadata(original);
    await persistFailedScanCapture({
      scanId: "scan-exif",
      reasonCodes: ["not_a_card"],
      appVersion: null,
      appBuild: null,
      front: original,
      back: null,
    });
    const hit = await store.get("scan-exif");
    expect(hit?.front_bytes.includes(Buffer.from("Exif"))).toBe(false);
    expect(hit?.front_bytes.includes(Buffer.from("GPS"))).toBe(false);
    expect(hit?.front_bytes.equals(stripped)).toBe(true);
    expect(hit?.front.bytes).toBe(stripped.byteLength);
    expect(hit?.front.bytes).toBeLessThan(original.byteLength);
  });

  it("does not replace an existing capture when the same scanId is persisted again", async () => {
    enableFlag();
    const store = createMemoryFailedScanStore();
    setFailedScanCaptureTestHooks({ store });
    const first = tinyPng(32, 48, 180);
    const second = tinyPng(16, 24, 10);
    await persistFailedScanCapture({
      scanId: "scan-once",
      reasonCodes: ["not_a_card"],
      appVersion: "13",
      appBuild: null,
      front: first,
      back: null,
      createdAt: "2026-12-08T01:00:00.000Z",
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await persistFailedScanCapture({
      scanId: "scan-once",
      reasonCodes: ["replaced"],
      appVersion: "99",
      appBuild: null,
      front: second,
      back: null,
      createdAt: "2026-12-08T02:00:00.000Z",
    });
    error.mockRestore();
    const hit = await store.get("scan-once");
    expect(hit?.reason_codes).toEqual(["not_a_card"]);
    expect(hit?.app_version).toBe("13");
    expect(hit?.front_bytes.equals(first)).toBe(true);
    expect(hit?.created_at).toBe("2026-12-08T01:00:00.000Z");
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

  function multipart(
    front: Buffer,
    back: Buffer | null,
    extra?: { deviceId?: string; version?: string; captureMeta?: unknown },
  ) {
    const form = new FormData();
    form.append("front", new File([new Uint8Array(front)], "front.jpg", { type: "image/jpeg" }));
    if (back) form.append("back", new File([new Uint8Array(back)], "back.jpg", { type: "image/jpeg" }));
    form.append("cardId", "griffey-1989-ud");
    if (extra?.captureMeta != null) {
      form.append(
        "capture_meta",
        typeof extra.captureMeta === "string" ? extra.captureMeta : JSON.stringify(extra.captureMeta),
      );
    }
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

  it("stores capture_meta on a failed scan and ignores unknown keys", async () => {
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
    const captureMeta = {
      app_version: "0.1.0",
      app_build: "20",
      user_id: "should-drop",
      front: {
        source: "live_finder_auto",
        zoom: {
          applied: 2.5,
          computed: 2.8,
          clamped: 2.5,
          lens: "builtInWideAngleCamera",
          min_focus_distance_mm: 150,
          model: "iPhone14,5",
        },
        lock: {
          margin_left_pct: 12.1,
          margin_right_pct: 11.8,
          margin_top_pct: 10,
          margin_bottom_pct: 10.2,
          card_height_pct: 79.8,
          aspect_error_pct: 2.4,
          confidence: 0.91,
          margin_ok: true,
          height_ok: true,
        },
        photo_size: { before: { w: 3024, h: 4032 }, after: { w: 1800, h: 2400 } },
      },
    };
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const res = await POST(
      multipart(realCardJpeg(), null, { deviceId: "device-cap-meta", captureMeta }),
    );
    expect(res.status).toBe(200);
    await pending;
    const logged = info.mock.calls
      .map((c) => {
        try {
          return JSON.parse(String(c[0])) as {
            event?: string;
            capture_meta?: { front?: { source?: string }; user_id?: string };
          };
        } catch {
          return null;
        }
      })
      .find((row) => row?.event === "scans");
    info.mockRestore();
    expect(logged?.capture_meta?.front?.source).toBe("live_finder_auto");
    expect(logged?.capture_meta).not.toHaveProperty("user_id");
    const listed = await store.list();
    expect(listed[0]?.capture_meta?.front?.source).toBe("live_finder_auto");
    expect(listed[0]?.capture_meta?.front?.zoom?.model).toBe("iPhone14,5");
    expect(JSON.stringify(listed[0]?.capture_meta)).not.toMatch(/user_id|should-drop/);
    expect(identityLeak(listed)).toEqual([]);
  });

  it("does not change the verdict when capture_meta is present", async () => {
    setupDb();
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const withoutRes = await POST(multipart(realCardJpeg(), realCardJpeg("back"), { deviceId: "device-cap-a" }));
    const withRes = await POST(
      multipart(realCardJpeg(), realCardJpeg("back"), {
        deviceId: "device-cap-b",
        captureMeta: {
          app_build: "20",
          front: { source: "library", photo_size: { before: { w: 3024, h: 4032 }, after: { w: 1800, h: 2400 } } },
          back: { source: "expo_camera_fallback" },
        },
      }),
    );
    info.mockRestore();
    expect(withoutRes.status).toBe(200);
    expect(withRes.status).toBe(200);
    const without = (await withoutRes.json()) as {
      verdict: unknown;
      grade: unknown;
      estimate: { retake_reasons?: string[]; reshoot_required?: boolean };
    };
    const withMeta = (await withRes.json()) as {
      verdict: unknown;
      grade: unknown;
      estimate: { retake_reasons?: string[]; reshoot_required?: boolean };
    };
    expect(withMeta.verdict).toEqual(without.verdict);
    expect(withMeta.grade).toEqual(without.grade);
    expect(withMeta.estimate.retake_reasons ?? []).toEqual(without.estimate.retake_reasons ?? []);
    expect(withMeta.estimate.reshoot_required).toBe(without.estimate.reshoot_required);
  });

  it("ignores oversized capture_meta and still returns a scan", async () => {
    setupDb();
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const res = await POST(
      multipart(realCardJpeg(), null, {
        deviceId: "device-cap-oversize",
        captureMeta: "x".repeat(9000),
      }),
    );
    const json = (await res.json()) as { estimate?: { reshoot_required?: boolean }; capture_meta?: unknown };
    const logged = info.mock.calls
      .map((c) => {
        try {
          return JSON.parse(String(c[0])) as { event?: string; capture_meta?: unknown };
        } catch {
          return null;
        }
      })
      .find((row) => row?.event === "scans");
    info.mockRestore();
    expect(res.status).toBe(200);
    expect(json.estimate?.reshoot_required).toBe(true);
    expect(json).not.toHaveProperty("capture_meta");
    expect(logged?.capture_meta).toBeUndefined();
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

  it("skips capture when after() throws instead of firing an unawaited task", () => {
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
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    setFailedScanCaptureTestHooks({
      store,
      after: () => {
        throw new Error("after() requires a request scope");
      },
    });
    queueFailedScanCapture({
      scanId: "scan-after",
      reasonCodes: ["not_a_card"],
      appVersion: null,
      appBuild: null,
      front: tinyPng(),
      back: null,
    });
    expect(put).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
    const logged = String(error.mock.calls[0]?.[0]);
    expect(logged).toMatch(/after_unavailable|request scope/);
    error.mockRestore();
  });
});

describe("failed-scan capture expiry purge", () => {
  it("keeps deleting after a single failed delete", async () => {
    enableFlag();
    const deleted: string[] = [];
    const store: FailedScanStore = {
      async put() {},
      async list() {
        return [
          {
            scan_id: "old-a",
            reason_codes: ["not_a_card"],
            timings_ms: {},
            app_version: null,
            app_build: null,
            created_at: "2020-01-01T00:00:00.000Z",
            front: { width: 32, height: 48, bytes: 10 },
            back: null,
            image_source: "upload",
          },
          {
            scan_id: "old-b",
            reason_codes: ["not_a_card"],
            timings_ms: {},
            app_version: null,
            app_build: null,
            created_at: "2020-01-01T00:00:00.000Z",
            front: { width: 32, height: 48, bytes: 10 },
            back: null,
            image_source: "upload",
          },
        ];
      },
      async get() {
        return null;
      },
      async delete(id) {
        if (id === "old-a") throw new Error("blob delete failed");
        deleted.push(id);
      },
    };
    setFailedScanCaptureTestHooks({ store });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await deleteExpiredFailedScanCaptures();
    expect(result.deleted).toEqual(["old-b"]);
    expect(deleted).toEqual(["old-b"]);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
