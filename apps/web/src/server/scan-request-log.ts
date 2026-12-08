import { AsyncLocalStorage } from "node:async_hooks";
import type { CaptureMeta } from "@tencheck/shared";

export const GEMINI_LOG_MESSAGE_MAX = 120;
/** Google RPC status strings (UNAVAILABLE, RESOURCE_EXHAUSTED, …) stay short. */
export const GEMINI_RPC_STATUS_MAX = 48;
/** Scan ids are UUIDs; cap anyway so a client-supplied value cannot bloat the log. */
export const SCAN_ID_LOG_MAX = 80;

export type GeminiAttemptOutcome = "ok" | "busy" | "error" | "timeout" | "quota" | "aborted";

/** Per-modality token counts from Gemini `usageMetadata` (e.g. IMAGE vs TEXT). */
export type GeminiModalityTokenCount = {
  modality: string;
  tokenCount: number;
};

/**
 * Token usage copied from Gemini `usageMetadata`. Field names match Gemini's so
 * they can be mapped to cost later. Counts are `null` when missing. Details
 * arrays are omitted unless Gemini sent them.
 */
export type GeminiUsageLog = {
  promptTokenCount: number | null;
  candidatesTokenCount: number | null;
  thoughtsTokenCount: number | null;
  totalTokenCount: number | null;
  /**
   * Estimated USD for this try: prompt input + (candidates + thinking) output
   * at the 3.8/3.6 Flash Standard paid rates. Omitted until the grader stamps it.
   */
  cost_usd?: number;
  promptTokensDetails?: GeminiModalityTokenCount[];
  candidatesTokensDetails?: GeminiModalityTokenCount[];
};

export type GeminiAttemptFlagsLog = {
  /** `is_trading_card.value` from the parsed findings JSON, or `null`. */
  is_trading_card: boolean | null;
  /** `is_trading_card.confidence` from the parsed findings JSON, or `null`. */
  is_trading_card_confidence: number | null;
  /** `flags.holder_present.value` from the parsed findings JSON, or `null`. */
  holder_present: boolean | null;
};

export type GeminiAttemptLog = {
  model: string;
  /** Upstream HTTP status, or `"timeout"` / `"aborted"` when there was no response. */
  status?: number | "timeout" | "aborted";
  /** Google RPC status (UNAVAILABLE, RESOURCE_EXHAUSTED, …) or TIMEOUT/ABORTED. */
  error?: string;
  outcome?: GeminiAttemptOutcome;
  latency_ms?: number;
  quotaMetric?: string;
  retryDelayMs?: number;
  /** Gemini `usageMetadata` for this try, or `null` when missing / failed / timed out. */
  usage: GeminiUsageLog | null;
  is_trading_card: boolean | null;
  is_trading_card_confidence: number | null;
  holder_present: boolean | null;
};

/** First primary try's HTTP status plus Google RPC string, when available. */
export type GeminiPrimaryUpstreamStatus = {
  status?: number | "timeout" | "aborted";
  error?: string;
};

export type GeminiScanLog = {
  gemini_status?: number;
  gemini_error?: string | null;
  gemini_message?: string | null;
  gemini_model?: string;
  gemini_attempts?: number;
  gemini_attempt_log?: GeminiAttemptLog[];
  primary_upstream_status?: GeminiPrimaryUpstreamStatus;
};

/** Outline-fit residual in pixels for each side of the fitted quad (TL-TR, TR-BR, BR-BL, BL-TL). */
export type OutlineFitResidualSides = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

/** Card-vision numbers for one face. Measurements only: no pixels, no card text, no personal data. */
export type PrecheckFaceLog = {
  face: "front" | "back";
  ok: boolean;
  quad_source: string | null;
  outline_confident: boolean | null;
  edge_support_min: number | null;
  aspect_error_pct: number | null;
  print_energy: number | null;
  colorfulness: number | null;
  grid_score: number | null;
  holder_plastic: Record<string, number | boolean> | null;
  image_w: number | null;
  image_h: number | null;
  card_long_side_px: number | null;
  frame_margin_pct: number | null;
  /** RMS outline-fit residual for the chosen quad, same units as photo_quality.quad_fit_residual_px. */
  quad_fit_residual_px: number | null;
  /** Per-side outline-fit residual/error in pixels. */
  outline_fit_residual_px: OutlineFitResidualSides | null;
};

export type PrecheckScanLog = {
  /** First failing CV pre-check reason id, or null when every pre-check passed. */
  reason: string | null;
  /** True when Gemini was skipped (CV pre-check fail or cheap photo-quality reject). */
  skipped_vision: boolean;
  faces: PrecheckFaceLog[];
};

/** Per-face CV step times in milliseconds. Log-only; omitted keys were not run. */
export type FaceCvTimingsMs = {
  decode?: number;
  downscale?: number;
  outline?: number;
  warp?: number;
  crops?: number;
  glare?: number;
  precheck?: number;
  encode?: number;
};

/**
 * Wall-clock steps on the `scans` log (`timings_ms`). Numbers are milliseconds.
 * Gemini per-attempt latency is also on `gemini_attempt_log[].latency_ms`.
 */
export type ScanTimingsMs = {
  multipart_parse?: number;
  inspect_front?: number;
  inspect_back?: number;
  gemini?: number;
  persist?: number;
  front?: FaceCvTimingsMs;
  back?: FaceCvTimingsMs;
};

type ScanLogStore = {
  gemini?: GeminiScanLog;
  precheck?: PrecheckScanLog;
  scanId?: string;
  /** Final retake reason codes shown to the user (estimate.retake_reasons). */
  retakeReasons?: string[];
  timings?: ScanTimingsMs;
  /** Client capture telemetry. Log/failed-scan only — never grading input. */
  captureMeta?: CaptureMeta;
};

const scanLogAls = new AsyncLocalStorage<ScanLogStore>();

export function withScanLogContext<T>(fn: () => T): T {
  return scanLogAls.run({}, fn);
}

function finiteTokenCount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function booleanOrNull(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

const EMPTY_ATTEMPT_FLAGS: GeminiAttemptFlagsLog = {
  is_trading_card: null,
  is_trading_card_confidence: null,
  holder_present: null,
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function findingsObjectFromGeminiResponse(json: unknown): Record<string, unknown> | null {
  const envelope = asRecord(json);
  if (!envelope) return null;
  const candidates = envelope.candidates;
  if (Array.isArray(candidates) && candidates[0]) {
    const parts = asRecord(asRecord(candidates[0])?.content)?.parts;
    const text = Array.isArray(parts)
      ? parts
          .map((part) => {
            const raw = asRecord(part)?.text;
            return typeof raw === "string" ? raw : "";
          })
          .join("")
      : "";
    if (text) {
      try {
        const parsed = JSON.parse(text) as unknown;
        const findings = asRecord(parsed);
        if (findings) return findings;
      } catch {
        /* unparsable model text */
      }
    }
  }
  if (envelope.is_trading_card != null || envelope.flags != null) return envelope;
  return null;
}

function flagValue(flag: unknown): boolean | null {
  if (typeof flag === "boolean") return flag;
  return booleanOrNull(asRecord(flag)?.value);
}

/**
 * Pull `is_trading_card` / `holder_present` from one attempt's Gemini JSON.
 * Never throws. Missing or unparsable fields are `null`. Does not copy prompt
 * text, images, URLs, or keys.
 */
export function geminiAttemptFlagsFromResponse(json: unknown): GeminiAttemptFlagsLog {
  try {
    const findings = findingsObjectFromGeminiResponse(json);
    if (!findings) return { ...EMPTY_ATTEMPT_FLAGS };
    const card = findings.is_trading_card;
    const cardRec = asRecord(card);
    return {
      is_trading_card: flagValue(card),
      is_trading_card_confidence: finiteTokenCount(cardRec?.confidence),
      holder_present: flagValue(asRecord(findings.flags)?.holder_present),
    };
  } catch {
    return { ...EMPTY_ATTEMPT_FLAGS };
  }
}

function modalityTokenCountsFrom(value: unknown): GeminiModalityTokenCount[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const out: GeminiModalityTokenCount[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const rec = item as { modality?: unknown; tokenCount?: unknown };
    if (typeof rec.modality !== "string" || !rec.modality.trim()) continue;
    const tokenCount = finiteTokenCount(rec.tokenCount);
    if (tokenCount == null) continue;
    out.push({ modality: rec.modality, tokenCount });
  }
  return out.length ? out : undefined;
}

/**
 * Copy Gemini `usageMetadata` onto the scans log. Never throws: missing or
 * malformed metadata becomes `null`. Does not include prompt text, images,
 * keys, or any other request/response body fields.
 */
export function geminiUsageFromResponse(json: unknown): GeminiUsageLog | null {
  try {
    if (!json || typeof json !== "object") return null;
    const meta = (json as { usageMetadata?: unknown }).usageMetadata;
    if (!meta || typeof meta !== "object") return null;
    const rec = meta as Record<string, unknown>;
    const usage: GeminiUsageLog = {
      promptTokenCount: finiteTokenCount(rec.promptTokenCount),
      candidatesTokenCount: finiteTokenCount(rec.candidatesTokenCount),
      thoughtsTokenCount: finiteTokenCount(rec.thoughtsTokenCount),
      totalTokenCount: finiteTokenCount(rec.totalTokenCount),
    };
    const promptTokensDetails = modalityTokenCountsFrom(rec.promptTokensDetails);
    const candidatesTokensDetails = modalityTokenCountsFrom(rec.candidatesTokensDetails);
    if (promptTokensDetails) usage.promptTokensDetails = promptTokensDetails;
    if (candidatesTokensDetails) usage.candidatesTokensDetails = candidatesTokensDetails;
    return usage;
  } catch {
    return null;
  }
}

/**
 * Strip API keys and URL query strings (including `?key=`) before any Gemini
 * error text is copied onto the scans log line. Never pass images or the prompt
 * into this helper.
 */
export function sanitizeGeminiLogText(raw: string, max = GEMINI_LOG_MESSAGE_MAX): string {
  let msg = raw
    .replace(/https?:\/\/[^\s"'\\]+/gi, (url) => url.replace(/\?[\s\S]*$/, ""))
    .replace(/[?&](?:key|api[_-]?key)=[^&\s"'\\]+/gi, "")
    .replace(/\b(?:x-goog-api-key|api[_-]?key)\s*[:=]\s*\S+/gi, "[redacted]")
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "[redacted]")
    .replace(/\s+/g, " ")
    .trim();
  if (msg.length > max) msg = `${msg.slice(0, max - 1)}…`;
  return msg;
}

/**
 * Google RPC status (`UNAVAILABLE`, `RESOURCE_EXHAUSTED`, …). Same key
 * stripping as {@link sanitizeGeminiLogText}, capped shorter. Never logs
 * prompt text, images, or API keys.
 */
export function sanitizeGeminiRpcStatus(
  raw: string | null | undefined,
  max = GEMINI_RPC_STATUS_MAX,
): string | undefined {
  if (typeof raw !== "string" || !raw.trim()) return undefined;
  const cleaned = sanitizeGeminiLogText(raw, max);
  return cleaned || undefined;
}

/** Keep this request's scan id for the scans log line. Never throws. */
export function recordScanId(scanId: string | null | undefined): void {
  const store = scanLogAls.getStore();
  if (!store) return;
  if (typeof scanId !== "string") return;
  const trimmed = scanId.trim();
  if (!trimmed) return;
  store.scanId = trimmed.length > SCAN_ID_LOG_MAX ? trimmed.slice(0, SCAN_ID_LOG_MAX) : trimmed;
}

export function scanIdFromStore(): string | undefined {
  return scanLogAls.getStore()?.scanId;
}

export function recordGeminiScanLog(info: {
  status?: number;
  error?: string | null;
  message?: string | null;
  model?: string;
}): void {
  const store = scanLogAls.getStore();
  if (!store) return;
  const prev = store.gemini ?? {};
  const next: GeminiScanLog = { ...prev };
  if (info.status != null) next.gemini_status = info.status;
  if (info.error) next.gemini_error = info.error;
  else if (info.status != null && info.status < 400) delete next.gemini_error;
  if (info.message) next.gemini_message = info.message;
  else if (info.status != null && info.status < 400) delete next.gemini_message;
  if (info.model) next.gemini_model = info.model;
  store.gemini = next;
}

/** Append one Gemini HTTP attempt (model + status/outcome) onto the scans log. */
export function recordGeminiAttempt(info: {
  model: string;
  status?: number | "timeout" | "aborted";
  error?: string | null;
  message?: string | null;
  outcome?: GeminiAttemptOutcome;
  latencyMs?: number;
  quotaMetric?: string | null;
  retryDelayMs?: number | null;
  usage?: GeminiUsageLog | null;
  /** Raw generateContent JSON for this try. Only flag fields are copied onto the log. */
  json?: unknown;
}): void {
  const store = scanLogAls.getStore();
  if (!store) return;
  const prev = store.gemini ?? {};
  const rpc = sanitizeGeminiRpcStatus(info.error);
  const flags = geminiAttemptFlagsFromResponse(info.json);
  const entry: GeminiAttemptLog = {
    model: info.model,
    usage: info.usage ?? null,
    is_trading_card: flags.is_trading_card,
    is_trading_card_confidence: flags.is_trading_card_confidence,
    holder_present: flags.holder_present,
  };
  if (info.status != null) entry.status = info.status;
  if (rpc) entry.error = rpc;
  if (info.outcome) entry.outcome = info.outcome;
  if (info.latencyMs != null) entry.latency_ms = info.latencyMs;
  if (info.quotaMetric) entry.quotaMetric = info.quotaMetric;
  if (info.retryDelayMs != null) entry.retryDelayMs = info.retryDelayMs;
  const log = [...(prev.gemini_attempt_log ?? []), entry];
  const next: GeminiScanLog = {
    ...prev,
    gemini_model: info.model,
    gemini_attempts: log.length,
    gemini_attempt_log: log,
  };
  if (typeof info.status === "number") next.gemini_status = info.status;
  if (rpc) next.gemini_error = rpc;
  else delete next.gemini_error;
  if (info.message) next.gemini_message = info.message;
  else delete next.gemini_message;
  if (!prev.primary_upstream_status && (info.status != null || rpc)) {
    const primary: GeminiPrimaryUpstreamStatus = {};
    if (info.status != null) primary.status = info.status;
    if (rpc) primary.error = rpc;
    next.primary_upstream_status = primary;
  }
  store.gemini = next;
}

/** Keep the CV pre-check numbers for this request's log line. Never throws. */
export function recordPrecheckLog(info: PrecheckScanLog): void {
  const store = scanLogAls.getStore();
  if (!store) return;
  store.precheck = info;
}

export function precheckScanLogFromStore(): PrecheckScanLog | undefined {
  return scanLogAls.getStore()?.precheck;
}

/** Keep the user-facing retake reason codes for this request's log line. Never throws. */
export function recordRetakeReasons(reasons: string[] | null | undefined): void {
  const store = scanLogAls.getStore();
  if (!store) return;
  if (!Array.isArray(reasons)) return;
  store.retakeReasons = reasons.filter((id) => typeof id === "string" && id.length > 0);
}

export function retakeReasonsFromStore(): string[] | undefined {
  return scanLogAls.getStore()?.retakeReasons;
}

function mergeFaceTimings(prev: FaceCvTimingsMs | undefined, next: FaceCvTimingsMs): FaceCvTimingsMs {
  return { ...prev, ...next };
}

/** Keep wall-clock step times for this request's log line. Never throws. */
export function recordScanTimings(partial: ScanTimingsMs): void {
  const store = scanLogAls.getStore();
  if (!store) return;
  const prev = store.timings ?? {};
  const next: ScanTimingsMs = { ...prev, ...partial };
  if (partial.front) next.front = mergeFaceTimings(prev.front, partial.front);
  if (partial.back) next.back = mergeFaceTimings(prev.back, partial.back);
  store.timings = next;
}

/** Keep one face's CV step times. Never throws. */
export function recordFaceCvTimings(face: "front" | "back", faceTimings: FaceCvTimingsMs): void {
  recordScanTimings({ [face]: faceTimings });
}

export function scanTimingsFromStore(): ScanTimingsMs | undefined {
  return scanLogAls.getStore()?.timings;
}

/** Keep optional client capture telemetry for this request's log line. Never throws. */
export function recordCaptureMeta(meta: CaptureMeta | null | undefined): void {
  const store = scanLogAls.getStore();
  if (!store) return;
  if (!meta) return;
  store.captureMeta = meta;
}

export function captureMetaFromStore(): CaptureMeta | undefined {
  return scanLogAls.getStore()?.captureMeta;
}

export function geminiScanLogFromStore(): GeminiScanLog | undefined {
  return scanLogAls.getStore()?.gemini;
}

export function requestIdFrom(request: Request): string {
  return request.headers.get("x-vercel-id")?.trim() || request.headers.get("x-request-id")?.trim() || "local";
}

export function appVersionFrom(request: Request): string | null {
  const value = request.headers.get("x-app-version")?.trim();
  return value || null;
}

export function scanRequestLogLine(input: {
  requestId: string;
  status: number;
  durationMs: number;
  appVersion: string | null;
  scanId?: string | null;
  geminiStatus?: number;
  geminiError?: string | null;
  geminiMessage?: string | null;
  geminiModel?: string;
  geminiAttempts?: number;
  geminiAttemptLog?: GeminiAttemptLog[];
  primaryUpstreamStatus?: GeminiPrimaryUpstreamStatus;
  precheck?: PrecheckScanLog;
  retakeReasons?: string[];
  timings?: ScanTimingsMs;
  captureMeta?: CaptureMeta;
}): string {
  const payload: Record<string, unknown> = {
    event: "scans",
    request_id: input.requestId,
    status: input.status,
    duration_ms: input.durationMs,
    app_version: input.appVersion,
  };
  if (input.scanId) payload.scan_id = input.scanId;
  if (input.geminiStatus != null) payload.gemini_status = input.geminiStatus;
  if (input.geminiError) payload.gemini_error = input.geminiError;
  if (input.geminiMessage) payload.gemini_message = input.geminiMessage;
  if (input.geminiModel) payload.gemini_model = input.geminiModel;
  if (input.geminiAttempts != null) payload.gemini_attempts = input.geminiAttempts;
  if (input.geminiAttemptLog?.length) payload.gemini_attempt_log = input.geminiAttemptLog;
  if (input.primaryUpstreamStatus) payload.primary_upstream_status = input.primaryUpstreamStatus;
  if (input.precheck) payload.precheck = input.precheck;
  if (input.retakeReasons?.length) payload.retake_reasons = input.retakeReasons;
  if (input.timings && Object.keys(input.timings).length > 0) payload.timings_ms = input.timings;
  if (input.captureMeta) payload.capture_meta = input.captureMeta;
  return JSON.stringify(payload);
}

export function logScanRequest(request: Request, status: number, startedAt: number): void {
  const gemini = geminiScanLogFromStore();
  const precheck = precheckScanLogFromStore();
  console.info(
    scanRequestLogLine({
      requestId: requestIdFrom(request),
      status,
      durationMs: Date.now() - startedAt,
      appVersion: appVersionFrom(request),
      scanId: scanIdFromStore(),
      geminiStatus: gemini?.gemini_status,
      geminiError: gemini?.gemini_error,
      geminiMessage: gemini?.gemini_message,
      geminiModel: gemini?.gemini_model,
      geminiAttempts: gemini?.gemini_attempts,
      geminiAttemptLog: gemini?.gemini_attempt_log,
      primaryUpstreamStatus: gemini?.primary_upstream_status,
      precheck,
      retakeReasons: retakeReasonsFromStore(),
      timings: scanTimingsFromStore(),
      captureMeta: captureMetaFromStore(),
    }),
  );
}
