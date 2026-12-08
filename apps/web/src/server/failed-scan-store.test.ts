import { describe, expect, it } from "vitest";
import { tinyPng } from "./image-meta";
import {
  FAILED_SCAN_BLOB_TTL_DAYS,
  FailedScanCaptureExistsError,
  captureMetaJson,
  createMemoryFailedScanStore,
  createPrivateBlobFailedScanStore,
  publicCaptureMeta,
  type FailedScanCaptureRecord,
  type PrivateBlobSdk,
} from "./failed-scan-store";

function sampleRecord(id = "scan-abc"): FailedScanCaptureRecord {
  const front = tinyPng(32, 48, 180);
  const back = tinyPng(32, 48, 90);
  return {
    scan_id: id,
    reason_codes: ["not_a_card"],
    timings_ms: { multipart_parse: 12, inspect_front: 40 },
    app_version: "13",
    app_build: "13",
    created_at: "2026-12-08T00:00:00.000Z",
    front: { width: 32, height: 48, bytes: front.byteLength },
    back: { width: 32, height: 48, bytes: back.byteLength },
    image_source: "upload",
    front_bytes: front,
    back_bytes: back,
  };
}

function mockBlobSdk(objects: Map<string, Buffer> = new Map()) {
  const puts: { pathname: string; options: Record<string, unknown>; url: string }[] = [];
  const sdk: PrivateBlobSdk = {
    async put(pathname, body, options) {
      if (options.allowOverwrite === false && objects.has(pathname)) {
        throw new Error(`blob already exists: ${pathname}`);
      }
      const url = `https://storeid.private.blob.vercel-storage.com/${pathname}`;
      puts.push({ pathname, options: { ...options }, url });
      objects.set(pathname, Buffer.isBuffer(body) ? Buffer.from(body) : Buffer.from(String(body)));
      return { url, pathname, downloadUrl: `${url}?download=1` };
    },
    async list({ prefix }) {
      const blobs = [...objects.keys()]
        .filter((key) => key.startsWith(prefix))
        .map((pathname) => ({ pathname }));
      return { blobs, hasMore: false };
    },
    async get(pathname, options) {
      if (options.access !== "private") throw new Error("get must use access private");
      const buf = objects.get(pathname);
      if (!buf) return null;
      return { statusCode: 200, stream: new Blob([new Uint8Array(buf)]).stream() };
    },
    async del(pathnames) {
      for (const key of Array.isArray(pathnames) ? pathnames : [pathnames]) objects.delete(key);
    },
  };
  return { sdk, puts, objects };
}

describe("failed-scan memory store", () => {
  it("round-trips upload bytes and metadata without identity fields", async () => {
    const store = createMemoryFailedScanStore();
    const record = sampleRecord();
    await store.put(record);
    const hit = await store.get("scan-abc");
    expect(hit?.reason_codes).toEqual(["not_a_card"]);
    expect(hit?.front_bytes.equals(record.front_bytes)).toBe(true);
    expect(hit?.back_bytes?.equals(record.back_bytes!)).toBe(true);
    const listed = await store.list();
    const json = JSON.stringify(listed);
    expect(json).not.toMatch(/user_id|userId|device_id|deviceId|email|authorization|blob\.vercel-storage/i);
    expect(listed[0]).not.toHaveProperty("front_bytes");
    expect(listed[0]?.image_source).toBe("upload");
  });

  it("refuses a second put with the same scanId", async () => {
    const store = createMemoryFailedScanStore();
    const first = sampleRecord("scan-once");
    await store.put(first);
    const replacement = sampleRecord("scan-once");
    replacement.reason_codes = ["replaced"];
    replacement.front_bytes = tinyPng(16, 24, 10);
    await expect(store.put(replacement)).rejects.toBeInstanceOf(FailedScanCaptureExistsError);
    const hit = await store.get("scan-once");
    expect(hit?.reason_codes).toEqual(["not_a_card"]);
    expect(hit?.front_bytes.equals(first.front_bytes)).toBe(true);
  });
});

describe("failed-scan private blob store", () => {
  it("puts with access private and a 7-day TTL, and never persists public URLs in meta", async () => {
    const { sdk, puts, objects } = mockBlobSdk();
    const store = createPrivateBlobFailedScanStore(sdk);
    const record = sampleRecord("scan-blob");
    await store.put(record);
    expect(puts.length).toBe(3);
    for (const put of puts) {
      expect(put.options.access).toBe("private");
      expect(put.options.ttlDays).toBe(FAILED_SCAN_BLOB_TTL_DAYS);
      expect(put.options.addRandomSuffix).toBe(false);
      expect(put.options.allowOverwrite).toBe(false);
    }
    const metaBuf = objects.get("failed-scans/scan-blob/meta.json")!;
    const meta = publicCaptureMeta(JSON.parse(metaBuf.toString("utf8")));
    expect(meta?.scan_id).toBe("scan-blob");
    expect(JSON.stringify(meta)).not.toMatch(/https?:\/\//);
    expect(JSON.stringify(meta)).not.toMatch(/blob\.vercel-storage/);
    const hit = await store.get("scan-blob");
    expect(hit?.front_bytes.equals(record.front_bytes)).toBe(true);
    const listed = await store.list();
    expect(listed).toHaveLength(1);
    expect(JSON.stringify(listed)).not.toMatch(/https?:\/\//);
  });

  it("strips unknown fields such as user_id from meta JSON", () => {
    const json = captureMetaJson({
      ...sampleRecord(),
      user_id: "user-should-not-store",
      url: "https://storeid.private.blob.vercel-storage.com/secret",
    } as ReturnType<typeof sampleRecord>);
    expect(json).not.toMatch(/user-should-not-store/);
    expect(json).not.toMatch(/https?:\/\//);
    expect(json).toMatch(/"not_a_card"/);
  });

  it("keeps stripped capture_meta and drops unknown keys inside it", () => {
    const json = captureMetaJson({
      ...sampleRecord(),
      capture_meta: {
        app_build: "20",
        user_id: "nope",
        front: {
          source: "live_finder_manual",
          photo_size: { before: { w: 3024, h: 4032 }, after: { w: 1800, h: 2400 } },
        },
      } as never,
    });
    const parsed = JSON.parse(json) as { capture_meta?: { app_build?: string; front?: { source?: string } } };
    expect(parsed.capture_meta?.app_build).toBe("20");
    expect(parsed.capture_meta?.front?.source).toBe("live_finder_manual");
    expect(json).not.toMatch(/user_id|"nope"/);
  });

  it("does not replace an existing capture when the same scanId is put again", async () => {
    const { sdk, objects } = mockBlobSdk();
    const store = createPrivateBlobFailedScanStore(sdk);
    const first = sampleRecord("scan-once");
    await store.put(first);
    const replacement = sampleRecord("scan-once");
    replacement.reason_codes = ["replaced"];
    replacement.front_bytes = tinyPng(16, 24, 10);
    await expect(store.put(replacement)).rejects.toThrow(/already exists/);
    const hit = await store.get("scan-once");
    expect(hit?.reason_codes).toEqual(["not_a_card"]);
    expect(hit?.front_bytes.equals(first.front_bytes)).toBe(true);
    const meta = JSON.parse(objects.get("failed-scans/scan-once/meta.json")!.toString("utf8")) as {
      reason_codes: string[];
    };
    expect(meta.reason_codes).toEqual(["not_a_card"]);
  });
});
