import { afterEach, describe, expect, it } from "vitest";
import {
  resetFailedScanCaptureTestHooks,
  setFailedScanCaptureTestHooks,
} from "@/server/failed-scan-capture";
import { createMemoryFailedScanStore, type FailedScanCaptureRecord } from "@/server/failed-scan-store";
import { tinyPng } from "@/server/image-meta";
import { GET as listCaptures } from "./route";
import { GET as getCapture } from "./[id]/route";

const KEYS = ["FAILED_SCAN_CAPTURE_TOKEN", "FAILED_SCAN_CAPTURE", "BLOB_READ_WRITE_TOKEN"] as const;
const original = Object.fromEntries(KEYS.map((k) => [k, process.env[k]])) as Record<
  (typeof KEYS)[number],
  string | undefined
>;

afterEach(() => {
  for (const key of KEYS) {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }
  resetFailedScanCaptureTestHooks();
});

const TOKEN = "admin-read-token-eeeeeeee";

function record(id: string, createdAt = new Date().toISOString()): FailedScanCaptureRecord {
  const front = tinyPng(32, 48, 200);
  return {
    scan_id: id,
    reason_codes: ["precheck_not_card_like"],
    timings_ms: { inspect_front: 9 },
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

describe("admin failed-scan capture routes", () => {
  it("rejects a missing token on list and get", async () => {
    delete process.env.FAILED_SCAN_CAPTURE_TOKEN;
    const list = await listCaptures(new Request("http://localhost/api/admin/failed-scan-captures"));
    expect(list.status).toBe(401);
    const get = await getCapture(new Request("http://localhost/api/admin/failed-scan-captures/x"), {
      params: Promise.resolve({ id: "x" }),
    });
    expect(get.status).toBe(401);
  });

  it("rejects a wrong token on list and get", async () => {
    process.env.FAILED_SCAN_CAPTURE_TOKEN = TOKEN;
    const list = await listCaptures(
      new Request("http://localhost/api/admin/failed-scan-captures", {
        headers: { authorization: "Bearer wrong-admin-token-eeeeeeee" },
      }),
    );
    expect(list.status).toBe(401);
    const get = await getCapture(
      new Request("http://localhost/api/admin/failed-scan-captures/x", {
        headers: { authorization: "Bearer wrong-admin-token-eeeeeeee" },
      }),
      { params: Promise.resolve({ id: "x" }) },
    );
    expect(get.status).toBe(401);
  });

  it("lists metadata and downloads bytes without public URLs, and hides expired rows", async () => {
    process.env.FAILED_SCAN_CAPTURE_TOKEN = TOKEN;
    process.env.FAILED_SCAN_CAPTURE = "1";
    process.env.BLOB_READ_WRITE_TOKEN = "test-blob-token";
    const store = createMemoryFailedScanStore();
    const live = record("live-scan");
    await store.put(live);
    await store.put(record("expired-scan", "2020-01-01T00:00:00.000Z"));
    setFailedScanCaptureTestHooks({ store });

    const list = await listCaptures(
      new Request("http://localhost/api/admin/failed-scan-captures", {
        headers: { authorization: `Bearer ${TOKEN}` },
      }),
    );
    expect(list.status).toBe(200);
    const body = (await list.json()) as { captures: { scan_id: string }[] };
    expect(body.captures.map((row) => row.scan_id)).toEqual(["live-scan"]);
    expect(JSON.stringify(body)).not.toMatch(/https?:\/\//);
    expect(JSON.stringify(body)).not.toMatch(/user_id|device_id|email/i);
    expect(await store.get("expired-scan")).toBeNull();

    const meta = await getCapture(
      new Request("http://localhost/api/admin/failed-scan-captures/live-scan", {
        headers: { authorization: `Bearer ${TOKEN}` },
      }),
      { params: Promise.resolve({ id: "live-scan" }) },
    );
    expect(meta.status).toBe(200);
    const metaJson = await meta.json();
    expect(metaJson.scan_id).toBe("live-scan");
    expect(metaJson.front_bytes).toBeUndefined();
    expect(JSON.stringify(metaJson)).not.toMatch(/https?:\/\//);

    const file = await getCapture(
      new Request("http://localhost/api/admin/failed-scan-captures/live-scan?file=front", {
        headers: { authorization: `Bearer ${TOKEN}` },
      }),
      { params: Promise.resolve({ id: "live-scan" }) },
    );
    expect(file.status).toBe(200);
    expect(file.headers.get("cache-control")).toMatch(/no-store/);
    const bytes = Buffer.from(await file.arrayBuffer());
    expect(bytes.equals(live.front_bytes)).toBe(true);
  });
});
