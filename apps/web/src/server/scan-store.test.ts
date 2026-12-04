import { afterEach, describe, expect, it } from "vitest";
import {
  createDefaultScanStore,
  createMemoryScanStore,
  createNoopScanStore,
  createRuntimeCacheScanStore,
  isScanReplicaRecord,
  lookupReplicatedScan,
  replicateScan,
  type RuntimeCacheLike,
  type ScanReplicaRecord,
} from "./scan-store";

const KEYS = ["VERCEL"] as const;
const original = Object.fromEntries(KEYS.map((key) => [key, process.env[key]])) as Record<
  (typeof KEYS)[number],
  string | undefined
>;

function sampleRecord(id = "scan-1"): ScanReplicaRecord {
  return {
    deviceId: "device-a",
    scan: {
      id,
      userId: "user-a",
      cardId: "griffey-1989-ud",
      grader: "PSA",
      graderDefaulted: false,
      graderSource: "request",
      frontPath: "/tmp/front.bin",
      backPath: null,
      estimateJson: "{\"schema_version\":\"tencheck-grade-v0\"}",
      modelVersion: "tencheck-stub-v0",
      costUsd: 0,
      verdictJson: "{\"kind\":\"reshoot\"}",
      sharePath: null,
      createdAt: "2026-12-03T00:00:00.000Z",
    },
  };
}

function memoryCache(backend: Map<string, unknown> = new Map()): RuntimeCacheLike {
  return {
    async get(key) {
      return backend.get(key);
    },
    async set(key, value) {
      backend.set(key, value);
    },
  };
}

afterEach(() => {
  for (const key of KEYS) {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }
});

describe("scan replica store", () => {
  it("treats a no-op store as empty (local sqlite-only fallback)", async () => {
    const store = createNoopScanStore();
    await replicateScan(store, sampleRecord());
    await expect(lookupReplicatedScan(store, "scan-1")).resolves.toBeNull();
  });

  it("round-trips metadata through a memory store without image bytes", async () => {
    const store = createMemoryScanStore();
    const record = sampleRecord();
    await store.put(record);
    const hit = await store.get("scan-1");
    expect(hit).toEqual(record);
    expect(hit).not.toHaveProperty("front");
    expect(JSON.stringify(hit)).not.toMatch(/data:image|\u0089PNG/);
  });

  it("does not see a put on a separate memory store instance", async () => {
    const writer = createMemoryScanStore();
    const reader = createMemoryScanStore();
    await writer.put(sampleRecord());
    await expect(reader.get("scan-1")).resolves.toBeNull();
  });

  it("finds a scan from a fresh Runtime Cache store instance that shares the backend", async () => {
    const backend = new Map<string, unknown>();
    const writer = createRuntimeCacheScanStore(memoryCache(backend));
    const reader = createRuntimeCacheScanStore(memoryCache(backend));
    await writer.put(sampleRecord("scan-shared"));
    const hit = await reader.get("scan-shared");
    expect(hit?.scan.id).toBe("scan-shared");
    expect(hit?.deviceId).toBe("device-a");
  });

  it("createDefaultScanStore stays local/no-op when VERCEL is unset", async () => {
    delete process.env.VERCEL;
    const store = createDefaultScanStore();
    await store.put(sampleRecord());
    await expect(store.get("scan-1")).resolves.toBeNull();
  });

  it("rejects malformed replica payloads", () => {
    expect(isScanReplicaRecord(null)).toBe(false);
    expect(isScanReplicaRecord({ deviceId: "x" })).toBe(false);
    expect(isScanReplicaRecord(sampleRecord())).toBe(true);
  });
});
