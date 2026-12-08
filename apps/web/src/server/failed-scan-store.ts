import { parseCaptureMetaJson, type CaptureMeta } from "@tencheck/shared";
import type { ScanTimingsMs } from "./scan-request-log";

export const FAILED_SCAN_BLOB_PREFIX = "failed-scans/";

export type FailedScanImageMeta = {
  width: number | null;
  height: number | null;
  bytes: number;
};

export type FailedScanCaptureMeta = {
  scan_id: string;
  reason_codes: string[];
  timings_ms: ScanTimingsMs;
  app_version: string | null;
  app_build: string | null;
  created_at: string;
  front: FailedScanImageMeta;
  back: FailedScanImageMeta | null;
  /** Multipart upload bytes (on-device 1800×2400 JPEG, not Gemini crops), with JPEG EXIF/APPn metadata stripped. */
  image_source: "upload";
  /** Optional client capture telemetry. Numbers/enums only; never used for crop or grade. */
  capture_meta?: CaptureMeta;
};

export class FailedScanCaptureExistsError extends Error {
  constructor(scanId: string) {
    super(`failed-scan capture already exists: ${scanId}`);
    this.name = "FailedScanCaptureExistsError";
  }
}

export type FailedScanCaptureRecord = FailedScanCaptureMeta & {
  front_bytes: Buffer;
  back_bytes: Buffer | null;
};

export interface FailedScanStore {
  put(record: FailedScanCaptureRecord): Promise<void>;
  list(): Promise<FailedScanCaptureMeta[]>;
  get(scanId: string): Promise<FailedScanCaptureRecord | null>;
  delete(scanId: string): Promise<void>;
}

const META_KEYS = [
  "scan_id",
  "reason_codes",
  "timings_ms",
  "app_version",
  "app_build",
  "created_at",
  "front",
  "back",
  "image_source",
  "capture_meta",
] as const;

function asImageMeta(value: unknown): FailedScanImageMeta | null {
  if (!value || typeof value !== "object") return null;
  const rec = value as Record<string, unknown>;
  const bytes = rec.bytes;
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) return null;
  const width = rec.width == null ? null : typeof rec.width === "number" ? rec.width : null;
  const height = rec.height == null ? null : typeof rec.height === "number" ? rec.height : null;
  return { width, height, bytes };
}

export function publicCaptureMeta(value: unknown): FailedScanCaptureMeta | null {
  if (!value || typeof value !== "object") return null;
  const rec = value as Record<string, unknown>;
  if (typeof rec.scan_id !== "string" || !rec.scan_id) return null;
  if (!Array.isArray(rec.reason_codes)) return null;
  const reason_codes = rec.reason_codes.filter((id): id is string => typeof id === "string" && id.length > 0);
  const timings_ms =
    rec.timings_ms && typeof rec.timings_ms === "object" && !Array.isArray(rec.timings_ms)
      ? (rec.timings_ms as ScanTimingsMs)
      : {};
  const front = asImageMeta(rec.front);
  if (!front) return null;
  const back = rec.back == null ? null : asImageMeta(rec.back);
  if (rec.back != null && !back) return null;
  if (typeof rec.created_at !== "string" || !rec.created_at) return null;
  const meta: FailedScanCaptureMeta = {
    scan_id: rec.scan_id,
    reason_codes,
    timings_ms,
    app_version: typeof rec.app_version === "string" ? rec.app_version : null,
    app_build: typeof rec.app_build === "string" ? rec.app_build : null,
    created_at: rec.created_at,
    front,
    back,
    image_source: "upload",
  };
  const capture_meta = rec.capture_meta != null ? parseCaptureMetaJson(rec.capture_meta) : null;
  if (capture_meta) meta.capture_meta = capture_meta;
  return meta;
}

/** Drop anything that is not an allowlisted metadata field (no URLs, no identity). */
export function stripCaptureMeta(meta: FailedScanCaptureMeta): FailedScanCaptureMeta {
  const out = publicCaptureMeta(meta);
  if (!out) {
    const capture_meta = parseCaptureMetaJson(meta.capture_meta);
    return {
      scan_id: meta.scan_id,
      reason_codes: [...meta.reason_codes],
      timings_ms: { ...meta.timings_ms },
      app_version: meta.app_version,
      app_build: meta.app_build,
      created_at: meta.created_at,
      front: { ...meta.front },
      back: meta.back ? { ...meta.back } : null,
      image_source: "upload",
      ...(capture_meta ? { capture_meta } : {}),
    };
  }
  return out;
}

export function captureMetaJson(meta: FailedScanCaptureMeta): string {
  const stripped = stripCaptureMeta(meta);
  const body: Record<string, unknown> = {};
  for (const key of META_KEYS) {
    const value = stripped[key];
    if (value !== undefined) body[key] = value;
  }
  return JSON.stringify(body);
}

export function createMemoryFailedScanStore(
  records: Map<string, FailedScanCaptureRecord> = new Map(),
): FailedScanStore {
  return {
    async put(record) {
      if (records.has(record.scan_id)) throw new FailedScanCaptureExistsError(record.scan_id);
      records.set(record.scan_id, {
        ...stripCaptureMeta(record),
        front_bytes: Buffer.from(record.front_bytes),
        back_bytes: record.back_bytes ? Buffer.from(record.back_bytes) : null,
      });
    },
    async list() {
      return [...records.values()].map((row) => stripCaptureMeta(row));
    },
    async get(scanId) {
      const hit = records.get(scanId);
      if (!hit) return null;
      return {
        ...stripCaptureMeta(hit),
        front_bytes: Buffer.from(hit.front_bytes),
        back_bytes: hit.back_bytes ? Buffer.from(hit.back_bytes) : null,
      };
    },
    async delete(scanId) {
      records.delete(scanId);
    },
  };
}

function blobPaths(scanId: string) {
  const root = `${FAILED_SCAN_BLOB_PREFIX}${scanId}`;
  return {
    meta: `${root}/meta.json`,
    front: `${root}/front`,
    back: `${root}/back`,
  };
}

export type PrivateBlobSdk = {
  put: (
    pathname: string,
    body: Buffer | string,
    options: {
      access: "private";
      addRandomSuffix: boolean;
      allowOverwrite: boolean;
      ttlDays: number;
      contentType: string;
      cacheControlMaxAge?: number;
    },
  ) => Promise<unknown>;
  list: (options: { prefix: string; cursor?: string; limit?: number }) => Promise<{
    blobs: { pathname: string }[];
    cursor?: string;
    hasMore: boolean;
  }>;
  get: (
    pathname: string,
    options: { access: "private" },
  ) => Promise<{ statusCode: number; stream: ReadableStream<Uint8Array> | null } | null>;
  del: (pathnames: string | string[]) => Promise<void>;
};

async function streamToBuffer(stream: ReadableStream<Uint8Array> | null): Promise<Buffer | null> {
  if (!stream) return null;
  const buf = Buffer.from(await new Response(stream).arrayBuffer());
  return buf;
}

function imageContentType(buf: Buffer): string {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return "image/png";
  }
  return "application/octet-stream";
}

export const FAILED_SCAN_BLOB_TTL_DAYS = 7;
const PRIVATE_PUT = {
  access: "private" as const,
  addRandomSuffix: false,
  allowOverwrite: false,
  ttlDays: FAILED_SCAN_BLOB_TTL_DAYS,
  cacheControlMaxAge: 60,
};

export function createPrivateBlobFailedScanStore(sdk: PrivateBlobSdk): FailedScanStore {
  return {
    async put(record) {
      const paths = blobPaths(record.scan_id);
      const meta = captureMetaJson(record);
      await sdk.put(paths.meta, meta, { ...PRIVATE_PUT, contentType: "application/json" });
      await sdk.put(paths.front, record.front_bytes, {
        ...PRIVATE_PUT,
        contentType: imageContentType(record.front_bytes),
      });
      if (record.back_bytes) {
        await sdk.put(paths.back, record.back_bytes, {
          ...PRIVATE_PUT,
          contentType: imageContentType(record.back_bytes),
        });
      }
    },
    async list() {
      const metas: FailedScanCaptureMeta[] = [];
      let cursor: string | undefined;
      do {
        const page = await sdk.list({ prefix: FAILED_SCAN_BLOB_PREFIX, cursor, limit: 1000 });
        for (const blob of page.blobs) {
          if (!blob.pathname.endsWith("/meta.json")) continue;
          const got = await sdk.get(blob.pathname, { access: "private" });
          if (!got || got.statusCode !== 200) continue;
          const buf = await streamToBuffer(got.stream);
          if (!buf) continue;
          try {
            const parsed = publicCaptureMeta(JSON.parse(buf.toString("utf8")));
            if (parsed) metas.push(parsed);
          } catch {
            /* skip unreadable meta */
          }
        }
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
      return metas;
    },
    async get(scanId) {
      const paths = blobPaths(scanId);
      const metaGot = await sdk.get(paths.meta, { access: "private" });
      if (!metaGot || metaGot.statusCode !== 200) return null;
      const metaBuf = await streamToBuffer(metaGot.stream);
      if (!metaBuf) return null;
      let parsed: FailedScanCaptureMeta | null = null;
      try {
        parsed = publicCaptureMeta(JSON.parse(metaBuf.toString("utf8")));
      } catch {
        return null;
      }
      if (!parsed) return null;
      const frontGot = await sdk.get(paths.front, { access: "private" });
      if (!frontGot || frontGot.statusCode !== 200) return null;
      const front_bytes = await streamToBuffer(frontGot.stream);
      if (!front_bytes) return null;
      let back_bytes: Buffer | null = null;
      if (parsed.back) {
        const backGot = await sdk.get(paths.back, { access: "private" });
        if (backGot && backGot.statusCode === 200) {
          back_bytes = await streamToBuffer(backGot.stream);
        }
      }
      return { ...parsed, front_bytes, back_bytes };
    },
    async delete(scanId) {
      const paths = blobPaths(scanId);
      await sdk.del([paths.meta, paths.front, paths.back]);
    },
  };
}

export async function loadPrivateBlobSdk(): Promise<PrivateBlobSdk> {
  const mod = await import("@vercel/blob");
  return {
    put: mod.put as PrivateBlobSdk["put"],
    list: mod.list as PrivateBlobSdk["list"],
    get: mod.get as PrivateBlobSdk["get"],
    del: mod.del as PrivateBlobSdk["del"],
  };
}
