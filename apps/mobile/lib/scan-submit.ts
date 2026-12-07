import { getScanDraft, setScanDraft } from "./scan-draft";
import type { ScanDraft, ScanPayload } from "./types";

export type RunScanFn = (
  input: ScanDraft,
  opts?: { signal?: AbortSignal },
) => Promise<ScanPayload>;

type Slot =
  | { status: "pending"; promise: Promise<ScanPayload> }
  | { status: "fulfilled"; result: ScanPayload }
  | { status: "rejected"; error: unknown };

const slots = new Map<string, Slot>();
let retryFailed = false;

export function scanDraftKey(draft: Pick<ScanDraft, "id" | "frontUri" | "backUri">): string {
  return `${draft.id ?? ""}|${draft.frontUri}|${draft.backUri ?? ""}`;
}

export function requestFailedScanRetry() {
  retryFailed = true;
}

export function resetScanSubmitForTests() {
  slots.clear();
  retryFailed = false;
}

function consumeRetry(explicit?: boolean): boolean {
  if (explicit) {
    retryFailed = false;
    return true;
  }
  const next = retryFailed;
  retryFailed = false;
  return next;
}

/**
 * One upload per draft. A remount awaits the in-flight promise or reuses a
 * finished result. An explicit retry resends only after a failed attempt.
 * Do not pass the grading screen's unmount AbortSignal — backing out must not
 * cancel the shared upload.
 */
export function submitScanDraft(
  draft: ScanDraft,
  opts: { retry?: boolean; run: RunScanFn },
): Promise<ScanPayload> {
  const key = scanDraftKey(draft);
  const retry = consumeRetry(opts.retry);
  const existing = slots.get(key);

  if (existing) {
    if (existing.status === "pending") return existing.promise;
    if (existing.status === "fulfilled") return Promise.resolve(existing.result);
    if (!retry) return Promise.reject(existing.error);
    slots.delete(key);
  }

  const run = opts.run;
  const promise = run(draft).then(
    (result) => {
      slots.set(key, { status: "fulfilled", result });
      const current = getScanDraft();
      if (current && scanDraftKey(current) === key) {
        setScanDraft({ ...current, submitted: true });
      }
      return result;
    },
    (error) => {
      slots.set(key, { status: "rejected", error });
      throw error;
    },
  );
  slots.set(key, { status: "pending", promise });
  return promise;
}
