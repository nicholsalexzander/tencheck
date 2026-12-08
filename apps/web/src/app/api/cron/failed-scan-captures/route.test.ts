import { afterEach, describe, expect, it, vi } from "vitest";
import {
  resetFailedScanCaptureTestHooks,
  setFailedScanCaptureTestHooks,
} from "@/server/failed-scan-capture";
import { createMemoryFailedScanStore, type FailedScanCaptureRecord } from "@/server/failed-scan-store";
import { tinyPng } from "@/server/image-meta";
import { GET } from "./route";

const KEYS = ["CRON_SECRET", "FAILED_SCAN_CAPTURE", "BLOB_READ_WRITE_TOKEN"] as const;
const original = Object.fromEntries(KEYS.map((k) => [k, process.env[k]])) as Record<
  (typeof KEYS)[number],
  string | undefined
>;

function restoreEnv() {
  for (const key of KEYS) {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }
  resetFailedScanCaptureTestHooks();
}

afterEach(restoreEnv);

function record(id: string, createdAt: string): FailedScanCaptureRecord {
  const front = tinyPng();
  return {
    scan_id: id,
    reason_codes: ["not_a_card"],
    timings_ms: {},
    app_version: "13",
    app_build: null,
    created_at: createdAt,
    front: { width: 32, height: 48, bytes: front.byteLength },
    back: null,
    image_source: "upload",
    front_bytes: front,
    back_bytes: null,
  };
}

describe("failed-scan capture cron", () => {
  it("rejects a missing CRON_SECRET", async () => {
    delete process.env.CRON_SECRET;
    const res = await GET(
      new Request("http://localhost/api/cron/failed-scan-captures", {
        headers: { authorization: "Bearer not-configured" },
      }),
    );
    expect(res.status).toBe(401);
  });

  it("rejects a wrong CRON_SECRET", async () => {
    process.env.CRON_SECRET = "correct-cron-secret-dddd";
    const res = await GET(
      new Request("http://localhost/api/cron/failed-scan-captures", {
        headers: { authorization: "Bearer wrong-cron-secret-dddd" },
      }),
    );
    expect(res.status).toBe(401);
  });

  it("deletes expired captures and keeps fresh ones", async () => {
    process.env.CRON_SECRET = "correct-cron-secret-dddd";
    process.env.FAILED_SCAN_CAPTURE = "1";
    process.env.BLOB_READ_WRITE_TOKEN = "test-blob-token";
    const store = createMemoryFailedScanStore();
    await store.put(record("old-scan", "2026-01-01T00:00:00.000Z"));
    await store.put(record("new-scan", new Date().toISOString()));
    setFailedScanCaptureTestHooks({ store });
    const res = await GET(
      new Request("http://localhost/api/cron/failed-scan-captures", {
        headers: { authorization: "Bearer correct-cron-secret-dddd" },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { deleted: number; scan_ids: string[] };
    expect(body.deleted).toBe(1);
    expect(body.scan_ids).toEqual(["old-scan"]);
    expect(await store.get("old-scan")).toBeNull();
    expect(await store.get("new-scan")).not.toBeNull();
  });

  it("keeps deleting after a single failed delete", async () => {
    process.env.CRON_SECRET = "correct-cron-secret-dddd";
    process.env.FAILED_SCAN_CAPTURE = "1";
    process.env.BLOB_READ_WRITE_TOKEN = "test-blob-token";
    const deleted: string[] = [];
    setFailedScanCaptureTestHooks({
      store: {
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
      },
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await GET(
      new Request("http://localhost/api/cron/failed-scan-captures", {
        headers: { authorization: "Bearer correct-cron-secret-dddd" },
      }),
    );
    error.mockRestore();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { deleted: number; scan_ids: string[] };
    expect(body.scan_ids).toEqual(["old-b"]);
    expect(deleted).toEqual(["old-b"]);
  });
});
