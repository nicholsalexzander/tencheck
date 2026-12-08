import { SCAN_MAX_FILE_BYTES } from "@tencheck/shared";
import { after } from "next/server";
import { GradingBusyError, GradingUnavailableError } from "./grading";
import { inspectImage } from "./image-meta";
import { newId } from "./ids";
import { InvalidGraderError, PaywallError, type ScanResult } from "./scan-service";
import { PayloadTooLargeError } from "./scan-limits";
import type { CaptureMeta } from "@tencheck/shared";
import {
  appVersionFrom,
  captureMetaFromStore,
  scanIdFromStore,
  scanTimingsFromStore,
  type ScanTimingsMs,
} from "./scan-request-log";
import { stripJpegMetadata } from "./failed-scan-jpeg";
import {
  createPrivateBlobFailedScanStore,
  loadPrivateBlobSdk,
  publicCaptureMeta,
  stripCaptureMeta,
  type FailedScanCaptureMeta,
  type FailedScanCaptureRecord,
  type FailedScanStore,
} from "./failed-scan-store";

export const FAILED_SCAN_CAPTURE_FLAG = "FAILED_SCAN_CAPTURE";
export const FAILED_SCAN_RETENTION_DAYS = 7;
export const FAILED_SCAN_RETENTION_MS = FAILED_SCAN_RETENTION_DAYS * 24 * 60 * 60 * 1000;
/** Combined front+back bytes. Same cap as the scan upload budget. */
export const FAILED_SCAN_CAPTURE_MAX_BYTES = SCAN_MAX_FILE_BYTES;

const SCAN_ID_PATH_MAX = 80;
const SCAN_ID_PATH = /^[A-Za-z0-9._-]+$/;

type CaptureTestHooks = {
  store: FailedScanStore | null;
  schedule: ((task: () => Promise<void>) => void) | null;
  nowMs: (() => number) | null;
  after: ((task: () => void) => void) | null;
};

const testHooks: CaptureTestHooks = {
  store: null,
  schedule: null,
  nowMs: null,
  after: null,
};

export function setFailedScanCaptureTestHooks(hooks: Partial<CaptureTestHooks>): void {
  if ("store" in hooks) testHooks.store = hooks.store ?? null;
  if ("schedule" in hooks) testHooks.schedule = hooks.schedule ?? null;
  if ("nowMs" in hooks) testHooks.nowMs = hooks.nowMs ?? null;
  if ("after" in hooks) testHooks.after = hooks.after ?? null;
}

export function resetFailedScanCaptureTestHooks(): void {
  testHooks.store = null;
  testHooks.schedule = null;
  testHooks.nowMs = null;
  testHooks.after = null;
}

export function isFailedScanCaptureEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env[FAILED_SCAN_CAPTURE_FLAG] !== "1") return false;
  if (testHooks.store) return true;
  return Boolean(env.BLOB_READ_WRITE_TOKEN?.trim());
}

export function isFailedScanCaptureExpired(createdAt: string, now = Date.now()): boolean {
  const t = Date.parse(createdAt);
  if (!Number.isFinite(t)) return true;
  return now - t >= FAILED_SCAN_RETENTION_MS;
}

export function sanitizeCaptureScanId(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const cut = trimmed.length > SCAN_ID_PATH_MAX ? trimmed.slice(0, SCAN_ID_PATH_MAX) : trimmed;
  if (!SCAN_ID_PATH.test(cut)) return null;
  return cut;
}

function nowMs(): number {
  return testHooks.nowMs ? testHooks.nowMs() : Date.now();
}

function logCaptureError(err: unknown, extra?: Record<string, unknown>): void {
  let message = err instanceof Error ? err.message : "unknown";
  message = message.replace(/https?:\/\/[^\s"'\\]+/gi, "[redacted-url]");
  console.error(JSON.stringify({ event: "failed_scan_capture", error: message, ...extra }));
}

function cloneTimings(timings: ScanTimingsMs | undefined): ScanTimingsMs {
  if (!timings) return {};
  const out: ScanTimingsMs = { ...timings };
  if (timings.front) out.front = { ...timings.front };
  if (timings.back) out.back = { ...timings.back };
  return out;
}

export function reasonCodesFromScanResult(result: {
  estimate?: { retake_reasons?: string[] | null; reshoot_required?: boolean };
  verdict?: { kind?: string };
}): string[] {
  const reasons = result.estimate?.retake_reasons;
  if (Array.isArray(reasons)) {
    const ids = reasons.filter((id): id is string => typeof id === "string" && id.length > 0);
    if (ids.length) return ids;
  }
  if (result.estimate?.reshoot_required === true) return ["reshoot_required"];
  if (result.verdict?.kind === "reshoot") return ["reshoot_required"];
  return [];
}

export function isRetakeScanResult(result: {
  estimate?: { retake_reasons?: string[] | null; reshoot_required?: boolean };
  verdict?: { kind?: string };
}): boolean {
  return reasonCodesFromScanResult(result).length > 0;
}

/** Client / paywall / size errors are not failed-scan captures. */
export function isCaptureableServerError(err: unknown): boolean {
  if (err instanceof InvalidGraderError) return false;
  if (err instanceof PaywallError) return false;
  if (err instanceof PayloadTooLargeError) return false;
  return true;
}

export function reasonCodesFromServerError(err: unknown): string[] {
  if (err instanceof GradingBusyError) return ["grading_busy"];
  if (err instanceof GradingUnavailableError) return ["grading_unavailable"];
  if (err instanceof Error && (err.name === "ScanTimeoutError" || err.name === "AbortError" || err.name === "TimeoutError")) {
    return ["timeout"];
  }
  if (err instanceof Error && /timeout|timed out|aborted/i.test(err.message)) return ["timeout"];
  return ["internal_error"];
}

function appBuildFromRequest(request: Request): string | null {
  const value = request.headers.get("x-app-build")?.trim();
  return value || null;
}

function imageMetaFrom(buf: Buffer): FailedScanCaptureMeta["front"] {
  const inspected = inspectImage(buf);
  return {
    width: inspected.width,
    height: inspected.height,
    bytes: buf.byteLength,
  };
}

async function resolveStore(): Promise<FailedScanStore | null> {
  if (testHooks.store) return testHooks.store;
  if (!process.env.BLOB_READ_WRITE_TOKEN?.trim()) return null;
  const sdk = await loadPrivateBlobSdk();
  return createPrivateBlobFailedScanStore(sdk);
}

function scheduleAfterResponse(task: () => Promise<void>): void {
  const run = () =>
    task().catch((err) => {
      logCaptureError(err);
    });
  if (testHooks.schedule) {
    testHooks.schedule(run);
    return;
  }
  const schedule = testHooks.after ?? after;
  try {
    schedule(run);
  } catch (err) {
    logCaptureError(err, { skipped: "after_unavailable" });
  }
}

function overSizeCap(front: Buffer, back: Buffer | null): boolean {
  return front.byteLength + (back?.byteLength ?? 0) > FAILED_SCAN_CAPTURE_MAX_BYTES;
}

export type FailedScanCaptureInput = {
  scanId?: string | null;
  reasonCodes: string[];
  timings?: ScanTimingsMs;
  appVersion: string | null;
  appBuild: string | null;
  captureMeta?: CaptureMeta | null;
  front: Buffer;
  back: Buffer | null;
  createdAt?: string;
};

export function buildFailedScanCaptureRecord(input: FailedScanCaptureInput): FailedScanCaptureRecord | null {
  const scan_id = sanitizeCaptureScanId(input.scanId) ?? newId();
  if (overSizeCap(input.front, input.back)) return null;
  const front = stripJpegMetadata(input.front);
  const back = input.back ? stripJpegMetadata(input.back) : null;
  const created_at = input.createdAt ?? new Date(nowMs()).toISOString();
  return {
    scan_id,
    reason_codes: [...input.reasonCodes],
    timings_ms: cloneTimings(input.timings),
    app_version: input.appVersion,
    app_build: input.appBuild,
    created_at,
    front: imageMetaFrom(front),
    back: back ? imageMetaFrom(back) : null,
    image_source: "upload",
    ...(input.captureMeta ? { capture_meta: input.captureMeta } : {}),
    front_bytes: front,
    back_bytes: back,
  };
}

export async function persistFailedScanCapture(input: FailedScanCaptureInput): Promise<void> {
  try {
    if (!isFailedScanCaptureEnabled()) return;
    if (overSizeCap(input.front, input.back)) {
      console.info(
        JSON.stringify({
          event: "failed_scan_capture",
          skipped: "over_size_cap",
          bytes: input.front.byteLength + (input.back?.byteLength ?? 0),
          scan_id: sanitizeCaptureScanId(input.scanId) ?? null,
        }),
      );
      return;
    }
    const record = buildFailedScanCaptureRecord(input);
    if (!record) return;
    const store = await resolveStore();
    if (!store) return;
    await store.put(record);
  } catch (err) {
    logCaptureError(err);
  }
}

export function queueFailedScanCapture(input: FailedScanCaptureInput): void {
  try {
    if (!isFailedScanCaptureEnabled()) return;
    if (!input.reasonCodes.length) return;
    if (!input.front) return;
    scheduleAfterResponse(() => persistFailedScanCapture(input));
  } catch (err) {
    logCaptureError(err);
  }
}

export function queueFailedScanCaptureFromResult(input: {
  result: ScanResult;
  front: Buffer;
  back: Buffer | null;
  request: Request;
}): void {
  try {
    if (!isFailedScanCaptureEnabled()) return;
    if (!isRetakeScanResult(input.result)) return;
    queueFailedScanCapture({
      scanId: input.result.id,
      reasonCodes: reasonCodesFromScanResult(input.result),
      timings: scanTimingsFromStore(),
      appVersion: appVersionFrom(input.request),
      appBuild: appBuildFromRequest(input.request),
      captureMeta: captureMetaFromStore() ?? null,
      front: input.front,
      back: input.back,
    });
  } catch (err) {
    logCaptureError(err);
  }
}

export function queueFailedScanCaptureFromError(input: {
  err: unknown;
  front: Buffer;
  back: Buffer | null;
  request: Request;
  scanId?: string | null;
}): void {
  try {
    if (!isFailedScanCaptureEnabled()) return;
    if (!isCaptureableServerError(input.err)) return;
    queueFailedScanCapture({
      scanId: input.scanId ?? scanIdFromStore() ?? null,
      reasonCodes: reasonCodesFromServerError(input.err),
      timings: scanTimingsFromStore(),
      appVersion: appVersionFrom(input.request),
      appBuild: appBuildFromRequest(input.request),
      captureMeta: captureMetaFromStore() ?? null,
      front: input.front,
      back: input.back,
    });
  } catch (err) {
    logCaptureError(err);
  }
}

async function withExpiryGuard<T>(
  store: FailedScanStore,
  meta: FailedScanCaptureMeta,
  load: () => Promise<T | null>,
): Promise<T | null> {
  if (isFailedScanCaptureExpired(meta.created_at, nowMs())) {
    await store.delete(meta.scan_id).catch((err) => logCaptureError(err, { scan_id: meta.scan_id }));
    return null;
  }
  return load();
}

export async function listFailedScanCaptures(): Promise<FailedScanCaptureMeta[]> {
  const store = await resolveStore();
  if (!store) return [];
  const rows = await store.list();
  const kept: FailedScanCaptureMeta[] = [];
  for (const row of rows) {
    const meta = publicCaptureMeta(row) ?? stripCaptureMeta(row);
    const live = await withExpiryGuard(store, meta, async () => meta);
    if (live) kept.push(stripCaptureMeta(live));
  }
  return kept;
}

export async function getFailedScanCapture(scanId: string): Promise<FailedScanCaptureRecord | null> {
  const id = sanitizeCaptureScanId(scanId);
  if (!id) return null;
  const store = await resolveStore();
  if (!store) return null;
  const record = await store.get(id);
  if (!record) return null;
  const meta = stripCaptureMeta(record);
  return withExpiryGuard(store, meta, async () => ({
    ...meta,
    front_bytes: record.front_bytes,
    back_bytes: record.back_bytes,
  }));
}

export async function deleteExpiredFailedScanCaptures(): Promise<{ deleted: string[] }> {
  const store = await resolveStore();
  if (!store) return { deleted: [] };
  const rows = await store.list();
  const deleted: string[] = [];
  for (const row of rows) {
    if (!isFailedScanCaptureExpired(row.created_at, nowMs())) continue;
    try {
      await store.delete(row.scan_id);
      deleted.push(row.scan_id);
    } catch (err) {
      logCaptureError(err, { scan_id: row.scan_id, skipped: "delete_failed" });
    }
  }
  return { deleted };
}

export async function purgeAllFailedScanCaptures(): Promise<{ deleted: string[] }> {
  const store = await resolveStore();
  if (!store) return { deleted: [] };
  const rows = await store.list();
  const deleted: string[] = [];
  for (const row of rows) {
    await store.delete(row.scan_id);
    deleted.push(row.scan_id);
  }
  return { deleted };
}
