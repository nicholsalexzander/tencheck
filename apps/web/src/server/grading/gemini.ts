import {
  DEFAULT_GEMINI_FALLBACK_MODEL,
  DEFAULT_GEMINI_MODEL,
  FRIENDLY_GRADING_BUSY,
  FRIENDLY_GRADING_UNAVAILABLE,
  GEMINI_ATTEMPT_TIMEOUT_MAX_MS,
  GEMINI_ATTEMPT_TIMEOUT_MS,
  GEMINI_BUDGET_MS,
  GRADE_RULES,
  hasGradeLikeOutput,
  type CornerFinding,
  type EdgeFinding,
  type GradeFindings,
  type SurfaceItem,
} from "@tencheck/shared";
import {
  geminiUsageFromResponse,
  recordGeminiAttempt,
  sanitizeGeminiLogText,
  type GeminiUsageLog,
} from "../scan-request-log";
import { GradingBusyError, GradingUnavailableError, type GeminiUpstreamInfo } from "./provider";
import { z } from "zod";
import type { RegionCrop } from "./cv/card-vision";

const SEV = GRADE_RULES.severity_order as [string, ...string[]];
const TYPES = [
  ...GRADE_RULES.findings_schema.corners.types,
  ...GRADE_RULES.findings_schema.edges.types,
  ...GRADE_RULES.findings_schema.surface.types,
] as [string, ...string[]];
const CUTS = GRADE_RULES.diamond_cut_order as [string, ...string[]];

export const EXPECTED_CROP_IDS = [
  "front_tl",
  "front_tr",
  "front_bl",
  "front_br",
  "front_top",
  "front_right",
  "front_bottom",
  "front_left",
  "front_surface",
  "back_tl",
  "back_tr",
  "back_bl",
  "back_br",
  "back_top",
  "back_right",
  "back_bottom",
  "back_left",
  "back_surface",
] as const;

const TRADING_CARD_DEFINITION = GRADE_RULES.findings_schema.is_trading_card.definition;

/** Findings-only and company-neutral. The chosen grader's rubric is applied in the rules engine, not here. */
export const GEMINI_FINDINGS_PROMPT = `You are TenCheck's card-condition observer. You only report what you can see in the crops.

You are NOT a grader. You do NOT output, pick, suggest, estimate, or imply a PSA, SGC, CGC, BGS, or numeric grade. You do NOT output grade, grade_range, most_likely, subgrade, score, or company labels. You report observations only and never a grade.

For each crop, emit one or more defects entries (type, severity, location, evidence_crop_id, confidence). Cover every crop id you were given — no extras, no missing ids. A type of "none" is allowed only as that crop's sole entry. If a crop shows more than one defect (for example a scratch and a stain), report each as its own entry.

Also report, with your own 0-1 confidence:
- is_trading_card: {value, confidence}. ${TRADING_CARD_DEFINITION} Explicitly set value to false for: a card on a screen or screenshot (a photo of a phone, monitor, or TV); a printout or proxy; any other rectangle that is not a card; a card in a sleeve, toploader, or slab.
- flags.holder_present (card is in a holder, slab, or sleeve)
- flags.multiple_cards_or_slab (more than one card, or a graded slab)
- flags.alteration_suspected (trimming, coloring, pressing, or other alteration)
- cut.diamond_cut (one of ${CUTS.join(", ")}) and cut.confidence
- design_borderless: {value, confidence}. True when the card is borderless or full-art with no measurable printed frame. This is a finding, not a grade. Do not invent a centering ratio or a numeric grade for it.

If a region is unreadable (blur, glare, crop), set confidence below 0.5 and type "none". Never invent damage you cannot see. Never compensate by guessing a grade.`;

const flagFindingSchema = z.object({
  value: z.boolean(),
  confidence: z.number().min(0).max(1),
});

export const geminiDefectSchema = z.object({
  region: z.string(),
  type: z.string(),
  severity: z.string(),
  location: z.string(),
  evidence_crop_id: z.string(),
  confidence: z.number().min(0).max(1),
});

export const geminiFindingsResponseSchema = z
  .object({
    defects: z.array(geminiDefectSchema),
    is_trading_card: flagFindingSchema,
    flags: z.object({
      holder_present: flagFindingSchema,
      multiple_cards_or_slab: flagFindingSchema,
      alteration_suspected: flagFindingSchema,
    }),
    cut: z.object({
      diamond_cut: z.string(),
      confidence: z.number().min(0).max(1),
    }),
    design_borderless: flagFindingSchema,
  })
  .strict();

export type GeminiFindingsResponse = z.infer<typeof geminiFindingsResponseSchema>;

export const GEMINI_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    defects: {
      type: "array",
      items: {
        type: "object",
        properties: {
          region: { type: "string" },
          type: { type: "string", enum: TYPES },
          severity: { type: "string", enum: SEV },
          location: { type: "string" },
          evidence_crop_id: { type: "string" },
          confidence: { type: "number" },
        },
        required: ["region", "type", "severity", "location", "evidence_crop_id", "confidence"],
      },
    },
    flags: {
      type: "object",
      properties: {
        holder_present: {
          type: "object",
          properties: { value: { type: "boolean" }, confidence: { type: "number" } },
          required: ["value", "confidence"],
        },
        multiple_cards_or_slab: {
          type: "object",
          properties: { value: { type: "boolean" }, confidence: { type: "number" } },
          required: ["value", "confidence"],
        },
        alteration_suspected: {
          type: "object",
          properties: { value: { type: "boolean" }, confidence: { type: "number" } },
          required: ["value", "confidence"],
        },
      },
      required: ["holder_present", "multiple_cards_or_slab", "alteration_suspected"],
    },
    cut: {
      type: "object",
      properties: {
        diamond_cut: { type: "string", enum: CUTS },
        confidence: { type: "number" },
      },
      required: ["diamond_cut", "confidence"],
    },
    design_borderless: {
      type: "object",
      properties: { value: { type: "boolean" }, confidence: { type: "number" } },
      required: ["value", "confidence"],
    },
    is_trading_card: {
      type: "object",
      properties: { value: { type: "boolean" }, confidence: { type: "number" } },
      required: ["value", "confidence"],
    },
  },
  required: ["defects", "flags", "cut", "design_borderless", "is_trading_card"],
};

export type GeminiCallResult =
  | {
      ok: true;
      findings: GeminiFindingsResponse;
      promptTokens: number;
      completionTokens: number;
      model: string;
      upstreamStatus?: number;
      upstreamError?: string | null;
      upstreamMessage?: string | null;
    }
  | {
      ok: false;
      reason: string;
      promptTokens: number;
      completionTokens: number;
      model: string;
      upstreamStatus?: number;
      upstreamError?: string | null;
      upstreamMessage?: string | null;
    };

export type GeminiTransportResult = {
  ok: boolean;
  json: unknown;
  status?: number;
  retryAfterMs?: number | null;
  timedOut?: boolean;
  elapsedMs?: number;
  quotaMetric?: string | null;
};

export type GeminiTransport = (
  body: unknown,
  model: string,
  key: string,
  opts?: { timeoutMs?: number },
) => Promise<GeminiTransportResult>;

export type GeminiRetryClock = {
  now: () => number;
  sleep: (ms: number) => Promise<void>;
};

/**
 * At most one primary retry, and only when there is no fallback (or the
 * failure is not a 503 / timeout / 429). A primary 503/UNAVAILABLE goes
 * straight to the fallback with no backoff — prod 2026-12-07 6:56 AM ET
 * spent 16.7s on gemini-3.8-flash 503, could not fit a retry under the
 * reserved fallback 18s, then the fallback itself aborted at 18s (38.5s
 * total, grading_busy).
 */
export const GEMINI_PRIMARY_RETRIES = 1;
export const GEMINI_BACKOFF_BASE_MS = 400;
export const GEMINI_BACKOFF_MAX_MS = 4_000;
/** Do not start an attempt if less than this remains in the 45s Gemini budget. */
export const GEMINI_MIN_ATTEMPT_MS = 1_000;

/**
 * Per-attempt abort. Defaults to {@link GEMINI_ATTEMPT_TIMEOUT_MS} (18s).
 * Clamped to [{@link GEMINI_MIN_ATTEMPT_MS}, {@link GEMINI_ATTEMPT_TIMEOUT_MAX_MS}]
 * so two attempts plus 5s slack still fit in {@link GEMINI_BUDGET_MS} (45s):
 *   18s + 18s = 36s  (9s leftover for a fast-503 wait that still reserves 18s)
 *   20s + 20s = 40s  (env max; 5s leftover)
 * Override with GEMINI_ATTEMPT_TIMEOUT_MS (milliseconds).
 */
export function resolveGeminiAttemptTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.GEMINI_ATTEMPT_TIMEOUT_MS?.trim();
  const parsed = raw ? Number(raw) : GEMINI_ATTEMPT_TIMEOUT_MS;
  const n = Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : GEMINI_ATTEMPT_TIMEOUT_MS;
  return Math.min(GEMINI_ATTEMPT_TIMEOUT_MAX_MS, Math.max(GEMINI_MIN_ATTEMPT_MS, n));
}

const defaultRetryClock: GeminiRetryClock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

export function resolveGeminiModel(env: NodeJS.ProcessEnv = process.env): string {
  return env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
}

/**
 * Fallback model used once if the primary stays overloaded.
 * Unset → {@link DEFAULT_GEMINI_FALLBACK_MODEL}. Empty string → skip fallback.
 */
export function resolveGeminiFallbackModel(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = env.GEMINI_FALLBACK_MODEL;
  if (raw !== undefined) {
    const trimmed = raw.trim();
    return trimmed.length ? trimmed : null;
  }
  return DEFAULT_GEMINI_FALLBACK_MODEL;
}

export function geminiHttpKind(status: number): "ok" | "busy" | "error" {
  if (status === 429 || status === 503) return "busy";
  if (status >= 200 && status < 300) return "ok";
  return "error";
}

/** 503/UNAVAILABLE and 429/RESOURCE_EXHAUSTED are retryable. 400/401/403 are not. */
export function isRetryableGeminiBusy(status?: number, rpcStatus?: string | null): boolean {
  if (status === 400 || status === 401 || status === 403) return false;
  if (status === 429 || status === 503) return true;
  const rpc = rpcStatus?.trim().toUpperCase();
  return rpc === "UNAVAILABLE" || rpc === "RESOURCE_EXHAUSTED";
}

/**
 * Free-tier quota is per model. 429/RESOURCE_EXHAUSTED on the primary should
 * skip remaining primary retries and go to the fallback immediately.
 * Prod logs for the TestFlight 11 hang showed 503 UNAVAILABLE, not 429;
 * quota parsing stays as a safeguard.
 */
export function isGeminiQuotaBusy(status?: number, rpcStatus?: string | null): boolean {
  if (status === 400 || status === 401 || status === 403) return false;
  if (status === 429) return true;
  return rpcStatus?.trim().toUpperCase() === "RESOURCE_EXHAUSTED";
}

/** Upstream 503 / Google RPC UNAVAILABLE. Distinct from 429 quota. */
export function isGeminiUnavailableBusy(status?: number, rpcStatus?: string | null): boolean {
  if (status === 400 || status === 401 || status === 403) return false;
  if (status === 503) return true;
  return rpcStatus?.trim().toUpperCase() === "UNAVAILABLE";
}

/**
 * Skip remaining primary retries and go to fallback: timeout, per-model
 * quota (429), or a primary 503/UNAVAILABLE (fast fallback, no backoff).
 * 4xx other than those stay as they are (not busy, not retried).
 */
export function shouldSkipPrimaryRetries(err: GradingBusyError): boolean {
  if (err.timedOut) return true;
  if (isGeminiQuotaBusy(err.upstreamStatus, err.upstreamError)) return true;
  return isGeminiUnavailableBusy(err.upstreamStatus, err.upstreamError);
}

/**
 * Fallback per-try abort. 429 and timeout keep the usual 18s cap.
 * After a primary 503, spend the leftover 45s budget (at least 18s when
 * leftover allows it; never past remaining, so the total stays inside
 * {@link GEMINI_BUDGET_MS}).
 */
export function geminiFallbackTimeoutMs(input: {
  remainingMs: number;
  attemptTimeoutMs: number;
  useRemainingBudget?: boolean;
}): number {
  const leftover = Math.max(1, Math.floor(input.remainingMs));
  if (input.useRemainingBudget) return leftover;
  return Math.min(input.attemptTimeoutMs, leftover);
}

export type GeminiQuotaInfo = {
  quotaMetric: string | null;
  quotaId: string | null;
  retryDelayMs: number | null;
};

function quotaMetricFromUnknown(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  return null;
}

/**
 * Pull free-tier quota identity out of a Gemini 429 / RESOURCE_EXHAUSTED body.
 * Google puts the metric on `error.details[].violations[].quotaMetric` (QuotaFailure)
 * and the wait on `error.details[].retryDelay` (RetryInfo). The human message
 * sometimes repeats `Quota exceeded for metric: <id>`.
 */
export function parseGeminiQuotaInfo(json: unknown): GeminiQuotaInfo {
  const empty: GeminiQuotaInfo = { quotaMetric: null, quotaId: null, retryDelayMs: retryDelayMsFromGeminiJson(json) };
  if (!json || typeof json !== "object") return empty;
  const error = (json as { error?: unknown }).error;
  if (!error || typeof error !== "object") return empty;
  const rec = error as { details?: unknown; message?: unknown; status?: unknown };
  let quotaMetric: string | null = null;
  let quotaId: string | null = null;
  if (Array.isArray(rec.details)) {
    for (const detail of rec.details) {
      if (!detail || typeof detail !== "object") continue;
      const d = detail as { violations?: unknown; quotaMetric?: unknown; quotaId?: unknown };
      if (!quotaMetric) quotaMetric = quotaMetricFromUnknown(d.quotaMetric);
      if (!quotaId) quotaId = quotaMetricFromUnknown(d.quotaId);
      if (Array.isArray(d.violations)) {
        for (const violation of d.violations) {
          if (!violation || typeof violation !== "object") continue;
          const v = violation as { quotaMetric?: unknown; quotaId?: unknown };
          if (!quotaMetric) quotaMetric = quotaMetricFromUnknown(v.quotaMetric);
          if (!quotaId) quotaId = quotaMetricFromUnknown(v.quotaId);
        }
      }
    }
  }
  if (!quotaMetric && typeof rec.message === "string") {
    const match = rec.message.match(/quota exceeded for metric:\s*([a-z0-9./_-]+)/i);
    if (match?.[1]) quotaMetric = match[1];
  }
  return {
    quotaMetric,
    quotaId,
    retryDelayMs: empty.retryDelayMs,
  };
}

export function isGeminiAbortError(err: unknown): boolean {
  if (typeof DOMException !== "undefined" && err instanceof DOMException && err.name === "AbortError") {
    return true;
  }
  if (err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError")) return true;
  const message = err instanceof Error ? err.message : "";
  return /gemini_attempt_timeout|the operation was aborted/i.test(message);
}

export function jitteredBackoffMs(retryIndex: number, random: () => number = Math.random): number {
  const exp = Math.min(GEMINI_BACKOFF_MAX_MS, GEMINI_BACKOFF_BASE_MS * 2 ** retryIndex);
  return Math.round(exp * (0.5 + random()));
}

export function parseRetryAfterMs(header: string | null | undefined, now = Date.now()): number | null {
  if (!header?.trim()) return null;
  const raw = header.trim();
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
  const date = Date.parse(raw);
  if (Number.isFinite(date)) return Math.max(0, date - now);
  return null;
}

export function retryDelayMsFromGeminiJson(json: unknown): number | null {
  if (!json || typeof json !== "object") return null;
  const details = (json as { error?: { details?: unknown } }).error?.details;
  if (!Array.isArray(details)) return null;
  for (const detail of details) {
    if (!detail || typeof detail !== "object") continue;
    const delay = (detail as { retryDelay?: unknown }).retryDelay;
    if (typeof delay === "string") {
      const match = delay.trim().match(/^(\d+(?:\.\d+)?)s$/i);
      if (match) return Math.round(Number(match[1]) * 1000);
    }
    if (delay && typeof delay === "object") {
      const rec = delay as { seconds?: unknown; nanos?: unknown };
      const sec = typeof rec.seconds === "number" ? rec.seconds : Number(rec.seconds);
      const nanos = typeof rec.nanos === "number" ? rec.nanos : 0;
      if (Number.isFinite(sec)) return Math.max(0, Math.round(sec * 1000 + nanos / 1e6));
    }
  }
  return null;
}

export function geminiRetryWaitMs(input: {
  retryIndex: number;
  remainingMs: number;
  minAttemptMs: number;
  /** Extra budget to leave after this wait (e.g. one fallback attempt). */
  reserveMs?: number;
  retryAfterMs?: number | null;
  random?: () => number;
}): number | null {
  const maxWait = input.remainingMs - input.minAttemptMs - (input.reserveMs ?? 0);
  if (maxWait <= 0) return null;
  const desired =
    input.retryAfterMs != null && input.retryAfterMs > 0
      ? input.retryAfterMs
      : jitteredBackoffMs(input.retryIndex, input.random);
  return Math.min(Math.max(0, desired), maxWait);
}

export function geminiUpstreamFrom(json: unknown, httpStatus?: number): GeminiUpstreamInfo {
  let statusStr: string | null = null;
  let message: string | null = null;
  if (json && typeof json === "object" && "error" in json) {
    const err = (json as { error?: unknown }).error;
    if (typeof err === "string" && err.trim()) {
      message = sanitizeGeminiLogText(err);
    } else if (err && typeof err === "object") {
      const rec = err as { status?: unknown; message?: unknown };
      if (typeof rec.status === "string" && rec.status.trim()) statusStr = rec.status.trim();
      if (typeof rec.message === "string" && rec.message.trim()) {
        message = sanitizeGeminiLogText(rec.message);
      }
    }
  }
  return {
    upstreamStatus: httpStatus,
    upstreamError: statusStr,
    upstreamMessage: message,
  };
}

function rememberGeminiCall(
  json: unknown,
  httpStatus: number | undefined,
  model: string,
  extra?: {
    outcome?: "ok" | "busy" | "error" | "timeout" | "quota" | "aborted";
    latencyMs?: number;
    quotaMetric?: string | null;
    retryDelayMs?: number | null;
    timedOut?: boolean;
    aborted?: boolean;
    error?: string | null;
    message?: string | null;
  },
): GeminiUpstreamInfo {
  const upstream = geminiUpstreamFrom(json, httpStatus);
  const quota = parseGeminiQuotaInfo(json);
  const quotaMetric = extra?.quotaMetric ?? quota.quotaMetric;
  const retryDelayMs = extra?.retryDelayMs ?? quota.retryDelayMs;
  const timedOut = Boolean(extra?.timedOut);
  const aborted = Boolean(extra?.aborted);
  const quotaBusy = isGeminiQuotaBusy(httpStatus, upstream.upstreamError);
  const outcome =
    extra?.outcome ??
    (timedOut
      ? "timeout"
      : aborted
        ? "aborted"
        : quotaBusy
          ? "quota"
          : isRetryableGeminiBusy(httpStatus, upstream.upstreamError)
            ? "busy"
            : httpStatus != null && httpStatus >= 200 && httpStatus < 300
              ? "ok"
              : "error");
  const error =
    extra?.error ?? (timedOut ? "TIMEOUT" : aborted ? "ABORTED" : upstream.upstreamError);
  const message = extra?.message ?? upstream.upstreamMessage;
  const status: number | "timeout" | "aborted" | undefined = timedOut
    ? "timeout"
    : aborted
      ? "aborted"
      : upstream.upstreamStatus;
  recordGeminiAttempt({
    model,
    status,
    error,
    message,
    outcome,
    latencyMs: extra?.latencyMs,
    quotaMetric,
    retryDelayMs,
    usage: geminiUsageLogWithCost(geminiUsageFromResponse(json)),
    json,
  });
  return {
    ...upstream,
    model,
    timedOut,
    quotaMetric,
    retryAfterMs: retryDelayMs,
    upstreamError: error,
    upstreamMessage: message,
  };
}

const GEMINI_URL = (model: string) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

export async function defaultGeminiTransport(
  body: unknown,
  model: string,
  key: string,
  opts?: { timeoutMs?: number },
): Promise<GeminiTransportResult> {
  const timeoutMs = opts?.timeoutMs ?? resolveGeminiAttemptTimeoutMs();
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1, timeoutMs));
  try {
    const response = await fetch(GEMINI_URL(model), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": key,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const json: unknown = await response.json().catch(() => null);
    const quota = parseGeminiQuotaInfo(json);
    return {
      ok: response.ok,
      json,
      status: response.status,
      retryAfterMs: parseRetryAfterMs(response.headers.get("retry-after")) ?? quota.retryDelayMs,
      elapsedMs: Date.now() - started,
      quotaMetric: quota.quotaMetric,
    };
  } catch (err) {
    if (controller.signal.aborted || isGeminiAbortError(err)) {
      return { ok: false, json: null, timedOut: true, elapsedMs: Date.now() - started };
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function withAttemptTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error("gemini_attempt_timeout");
          err.name = "AbortError";
          reject(err);
        }, Math.max(1, timeoutMs));
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function extractText(payload: unknown): { text: string; prompt: number; completion: number } {
  const p = payload as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = p.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
  const usage = geminiUsageTokensFromJson(payload);
  return {
    text,
    prompt: usage.promptTokens,
    // Google bills thinking tokens as output. Missing thoughts count as 0.
    completion: geminiBilledOutputTokens(usage.candidatesTokens, usage.thoughtsTokens),
  };
}

function invalid(reason: string, model: string): GeminiCallResult {
  return { ok: false, reason, promptTokens: 0, completionTokens: 0, model };
}

export function parseGeminiFindingsPayload(raw: unknown, cropIds: readonly string[] = []): GeminiCallResult {
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  if (hasGradeLikeOutput(raw)) {
    return invalid(
      "Gemini response contained grade-like fields or labels; treating as a retake, not a grade",
      model,
    );
  }
  const parsed = geminiFindingsResponseSchema.safeParse(raw);
  if (!parsed.success) {
    return invalid(
      `Malformed Gemini findings JSON: ${parsed.error.issues
        .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
        .join("; ")}`,
      model,
    );
  }
  const types = new Set(TYPES);
  const sevs = new Set(SEV);
  const cuts = new Set(CUTS);
  for (const defect of parsed.data.defects) {
    if (!types.has(defect.type)) {
      return invalid(`Gemini returned unknown defect type '${defect.type}' on ${defect.region}`, model);
    }
    if (!sevs.has(defect.severity)) {
      return invalid(`Gemini returned unknown severity '${defect.severity}' on ${defect.region}`, model);
    }
  }
  if (!cuts.has(parsed.data.cut.diamond_cut)) {
    return invalid(`Gemini returned unknown diamond_cut '${parsed.data.cut.diamond_cut}'`, model);
  }
  if (cropIds.length) {
    const byCrop = new Map<string, typeof parsed.data.defects>();
    for (const defect of parsed.data.defects) {
      const id = defect.evidence_crop_id || defect.region;
      const list = byCrop.get(id) ?? [];
      list.push(defect);
      byCrop.set(id, list);
    }
    for (const id of cropIds) {
      const entries = byCrop.get(id) ?? [];
      if (entries.length < 1) {
        return invalid(`model_output_invalid: expected at least one findings entry for crop '${id}'`, model);
      }
      const noneCount = entries.filter((e) => e.type === "none").length;
      if (noneCount > 0 && entries.length !== 1) {
        return invalid(
          `model_output_invalid: 'none' must be the sole entry for crop '${id}'`,
          model,
        );
      }
    }
    if (byCrop.size !== cropIds.length) {
      return invalid("model_output_invalid: extra crop ids in Gemini findings", model);
    }
  }
  return { ok: true, findings: parsed.data, promptTokens: 0, completionTokens: 0, model };
}

function geminiFindingsBody(cardName: string, crops: RegionCrop[]) {
  const cropIds = crops.map((c) => c.id);
  const parts: Array<Record<string, unknown>> = [
    {
      text: `${GEMINI_FINDINGS_PROMPT}\n\nCard: ${cardName}. Crops (ids): ${cropIds.join(", ")}.`,
    },
  ];
  for (const crop of crops) {
    parts.push({ text: `Crop id: ${crop.id}` });
    parts.push({
      inlineData: {
        mimeType: "image/png",
        data: crop.png.toString("base64"),
      },
    });
  }
  return {
    cropIds,
    body: {
      systemInstruction: { parts: [{ text: GEMINI_FINDINGS_PROMPT }] },
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature: 0,
        responseMimeType: "application/json",
        responseSchema: GEMINI_RESPONSE_SCHEMA,
      },
    },
  };
}

async function requestGeminiFindingsOnce(input: {
  body: unknown;
  cropIds: readonly string[];
  key: string;
  model: string;
  transport: GeminiTransport;
  timeoutMs: number;
  now: () => number;
}): Promise<GeminiCallResult> {
  const started = input.now();
  let logged = false;
  const logAttempt = (
    json: unknown,
    httpStatus: number | undefined,
    extra: NonNullable<Parameters<typeof rememberGeminiCall>[3]>,
  ) => {
    logged = true;
    return rememberGeminiCall(json, httpStatus, input.model, extra);
  };
  try {
    const transportResult = await withAttemptTimeout(
      input.transport(input.body, input.model, input.key, { timeoutMs: input.timeoutMs }),
      input.timeoutMs,
    );
    const latencyMs = transportResult.elapsedMs ?? Math.max(0, input.now() - started);
    if (transportResult.timedOut) {
      const upstream = logAttempt(transportResult.json, undefined, {
        timedOut: true,
        outcome: "timeout",
        latencyMs,
        error: "TIMEOUT",
      });
      throw new GradingBusyError(503, FRIENDLY_GRADING_BUSY, { ...upstream, timedOut: true });
    }
    const { ok, json, status, retryAfterMs, quotaMetric } = transportResult;
    const quota = parseGeminiQuotaInfo(json);
    const retryAfter = retryAfterMs ?? quota.retryDelayMs;
    const upstream = logAttempt(json, status, {
      latencyMs,
      quotaMetric: quotaMetric ?? quota.quotaMetric,
      retryDelayMs: retryAfter,
    });
    if (isRetryableGeminiBusy(status, upstream.upstreamError)) {
      throw new GradingBusyError(status ?? 503, undefined, {
        ...upstream,
        retryAfterMs: retryAfter,
        quotaMetric: quota.quotaMetric,
      });
    }
    const extracted = extractText(json);
    if (!ok || !extracted.text) {
      return {
        ok: false,
        reason: "Gemini request failed or returned empty findings",
        promptTokens: extracted.prompt,
        completionTokens: extracted.completion,
        model: input.model,
        ...upstream,
      };
    }
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(extracted.text);
    } catch {
      return {
        ok: false,
        reason: "Gemini response was not valid JSON",
        promptTokens: extracted.prompt,
        completionTokens: extracted.completion,
        model: input.model,
        ...upstream,
      };
    }
    const result = parseGeminiFindingsPayload(parsedJson, input.cropIds);
    return {
      ...result,
      promptTokens: extracted.prompt,
      completionTokens: extracted.completion,
      model: input.model,
      ...upstream,
    };
  } catch (err) {
    if (err instanceof GradingBusyError) throw err;
    const latencyMs = Math.max(0, input.now() - started);
    const timeout = isGeminiAbortError(err);
    const message = err instanceof Error ? err.message : "";
    const isTimer = /gemini_attempt_timeout/i.test(message);
    if (timeout || isTimer) {
      const upstream = logAttempt(null, undefined, {
        timedOut: true,
        aborted: !isTimer,
        outcome: isTimer ? "timeout" : "aborted",
        latencyMs,
        error: isTimer ? "TIMEOUT" : "ABORTED",
      });
      throw new GradingBusyError(503, FRIENDLY_GRADING_BUSY, { ...upstream, timedOut: true });
    }
    throw err;
  } finally {
    // Hung generateContent used to leave no row (prod: fallback never appeared
    // in gemini_attempt_log). Always record model + latency, even on abort.
    if (!logged) {
      logAttempt(null, undefined, {
        aborted: true,
        outcome: "aborted",
        latencyMs: Math.max(0, input.now() - started),
        error: "ABORTED",
      });
    }
  }
}

export async function requestGeminiFindings(input: {
  crops: RegionCrop[];
  cardName: string;
  key: string;
  model?: string;
  fallbackModel?: string | null;
  transport?: GeminiTransport;
  budgetMs?: number;
  maxRetries?: number;
  minAttemptMs?: number;
  attemptTimeoutMs?: number;
  clock?: GeminiRetryClock;
  startedAt?: number;
  random?: () => number;
}): Promise<GeminiCallResult> {
  const model = input.model || resolveGeminiModel();
  const resolvedFallback =
    input.fallbackModel === undefined ? resolveGeminiFallbackModel() : input.fallbackModel;
  const fallbackModel = resolvedFallback && resolvedFallback !== model ? resolvedFallback : null;
  const maxRetries = input.maxRetries ?? GEMINI_PRIMARY_RETRIES;
  const budgetMs = input.budgetMs ?? GEMINI_BUDGET_MS;
  const minAttemptMs = input.minAttemptMs ?? GEMINI_MIN_ATTEMPT_MS;
  const attemptTimeoutMs = input.attemptTimeoutMs ?? resolveGeminiAttemptTimeoutMs();
  const clock = input.clock ?? defaultRetryClock;
  const startedAt = input.startedAt ?? clock.now();
  const usageTotals = { promptTokens: 0, completionTokens: 0 };
  const innerTransport = input.transport ?? defaultGeminiTransport;
  const transport: GeminiTransport = async (body, model, key, opts) => {
    const result = await innerTransport(body, model, key, opts);
    const usage = geminiUsageTokensFromJson(result.json);
    usageTotals.promptTokens += usage.promptTokens;
    usageTotals.completionTokens += geminiBilledOutputTokens(
      usage.candidatesTokens,
      usage.thoughtsTokens,
    );
    return result;
  };
  const withUsageTotals = (result: GeminiCallResult): GeminiCallResult => ({
    ...result,
    promptTokens: usageTotals.promptTokens,
    completionTokens: usageTotals.completionTokens,
  });
  const { cropIds, body } = geminiFindingsBody(input.cardName, input.crops);

  const remaining = () => budgetMs - (clock.now() - startedAt);
  // Reserve the fallback's usual 18s abort so a primary hang cannot spend it.
  // A primary 503 skips retry and may then give leftover budget to fallback.
  const fallbackReserveMs = fallbackModel ? attemptTimeoutMs : 0;

  const runAttempt = (currentModel: string, reserveMs = 0, timeoutOverrideMs?: number) => {
    const leftover = Math.max(1, remaining() - reserveMs);
    const timeoutMs =
      timeoutOverrideMs != null
        ? Math.min(Math.max(1, timeoutOverrideMs), leftover)
        : Math.min(attemptTimeoutMs, leftover);
    return requestGeminiFindingsOnce({
      body,
      cropIds,
      key: input.key,
      model: currentModel,
      transport,
      timeoutMs,
      now: clock.now,
    });
  };

  const runWithRetries = async (currentModel: string, retries: number): Promise<GeminiCallResult> => {
    let lastBusy: GradingBusyError | null = null;
    for (let attempt = 0; attempt <= retries; attempt++) {
      if (attempt > 0) {
        // Leave room for this retry's 18s abort AND the reserved fallback 18s.
        const wait = geminiRetryWaitMs({
          retryIndex: attempt - 1,
          remainingMs: remaining(),
          minAttemptMs,
          reserveMs: attemptTimeoutMs + fallbackReserveMs,
          retryAfterMs: lastBusy?.retryAfterMs,
          random: input.random,
        });
        if (wait == null) break;
        await clock.sleep(wait);
      }
      if (remaining() - fallbackReserveMs < minAttemptMs) break;
      try {
        return await runAttempt(currentModel, fallbackReserveMs);
      } catch (err) {
        if (err instanceof GradingBusyError) {
          lastBusy = err;
          if (fallbackModel && shouldSkipPrimaryRetries(err)) {
            break;
          }
          continue;
        }
        if (isGeminiAbortError(err)) {
          lastBusy = new GradingBusyError(503, FRIENDLY_GRADING_BUSY, {
            model: currentModel,
            timedOut: true,
          });
          break;
        }
        throw err;
      }
    }
    if (lastBusy) throw lastBusy;
    throw new GradingBusyError(503, FRIENDLY_GRADING_BUSY, { model: currentModel, upstreamStatus: 503 });
  };

  try {
    return withUsageTotals(await runWithRetries(model, maxRetries));
  } catch (err) {
    if (isGeminiAbortError(err)) {
      throw new GradingBusyError(503, FRIENDLY_GRADING_BUSY, { model, timedOut: true });
    }
    if (!(err instanceof GradingBusyError) || !fallbackModel) throw err;
    if (remaining() < minAttemptMs) throw err;
    const useRemainingBudget =
      !err.timedOut && isGeminiUnavailableBusy(err.upstreamStatus, err.upstreamError);
    const fallbackTimeoutMs = geminiFallbackTimeoutMs({
      remainingMs: remaining(),
      attemptTimeoutMs,
      useRemainingBudget,
    });
    const fallback = await runAttempt(fallbackModel, 0, fallbackTimeoutMs);
    const unavailable = unavailableFromFallback(fallback);
    if (unavailable) throw unavailable;
    return withUsageTotals(fallback);
  }
}

function unavailableFromFallback(result: GeminiCallResult): GradingUnavailableError | null {
  if (result.ok) return null;
  const status = result.upstreamStatus;
  if (status == null) return null;
  if (isRetryableGeminiBusy(status, result.upstreamError)) return null;
  if (geminiHttpKind(status) !== "error") return null;
  return new GradingUnavailableError(FRIENDLY_GRADING_UNAVAILABLE, status, {
    upstreamStatus: status,
    upstreamError: result.upstreamError,
    upstreamMessage: result.upstreamMessage,
    model: result.model,
  });
}

const CORNER_POS: Record<string, CornerFinding["position"]> = {
  tl: "top_left",
  tr: "top_right",
  bl: "bottom_left",
  br: "bottom_right",
};
const EDGE_POS: Record<string, EdgeFinding["position"]> = {
  top: "top",
  right: "right",
  bottom: "bottom",
  left: "left",
};

function si(s: string): number {
  const idx = GRADE_RULES.severity_order.indexOf(s);
  return idx < 0 ? GRADE_RULES.severity_order.length + 1 : idx;
}

function worseCorner(prev: CornerFinding | undefined, next: CornerFinding): CornerFinding {
  if (!prev) return next;
  const worse = si(next.severity) > si(prev.severity) || next.confidence < prev.confidence;
  return worse
    ? { ...next, confidence: Math.min(prev.confidence, next.confidence) }
    : { ...prev, confidence: Math.min(prev.confidence, next.confidence) };
}

function worseEdge(prev: EdgeFinding | undefined, next: EdgeFinding): EdgeFinding {
  if (!prev) return next;
  const worse = si(next.severity) > si(prev.severity) || next.confidence < prev.confidence;
  return worse
    ? { ...next, confidence: Math.min(prev.confidence, next.confidence) }
    : { ...prev, confidence: Math.min(prev.confidence, next.confidence) };
}

/** Map Gemini observations onto findings. Never seeds clean none@0.95 defaults. */
export function applyGeminiToFindings(
  base: GradeFindings,
  gemini: GeminiFindingsResponse,
): GradeFindings {
  const corners = new Map<CornerFinding["position"], CornerFinding>();
  const edges = new Map<EdgeFinding["position"], EdgeFinding>();
  const surface: SurfaceItem[] = [];
  const scan: { front?: number; back?: number } = {};

  for (const defect of gemini.defects) {
    const id = defect.evidence_crop_id || defect.region;
    const cornerKey = id.match(/_(tl|tr|bl|br)$/)?.[1];
    const edgeKey = id.match(/_(top|right|bottom|left)$/)?.[1];
    const face: "front" | "back" = id.startsWith("back_") ? "back" : "front";
    if (cornerKey && CORNER_POS[cornerKey]) {
      const position = CORNER_POS[cornerKey];
      const next: CornerFinding = {
        position,
        type: defect.type === "none" ? "none" : defect.type,
        severity: defect.type === "none" ? "none" : defect.severity,
        confidence: defect.confidence,
        evidence_crop: id,
        face_worst: face,
      };
      corners.set(position, worseCorner(corners.get(position), next));
    } else if (edgeKey && EDGE_POS[edgeKey] && !cornerKey) {
      const position = EDGE_POS[edgeKey];
      const next: EdgeFinding = {
        position,
        type: defect.type === "none" ? "none" : defect.type,
        severity: defect.type === "none" ? "none" : defect.severity,
        confidence: defect.confidence,
        evidence_crop: id,
        face_worst: face,
      };
      edges.set(position, worseEdge(edges.get(position), next));
    } else if (id.endsWith("_surface")) {
      scan[face] = Math.min(scan[face] ?? 1, defect.confidence);
      if (defect.type !== "none") {
        surface.push({
          type: defect.type,
          face,
          severity: defect.severity,
          count: 1,
          confidence: defect.confidence,
          evidence_crop: id,
        });
      }
    }
  }

  return {
    ...base,
    centering: {
      ...base.centering,
      design_borderless: {
        value: gemini.design_borderless.value,
        confidence: gemini.design_borderless.confidence,
      },
    },
    corners: [...corners.values()],
    edges: [...edges.values()],
    surface,
    surface_scan_confidence: {
      front: scan.front ?? 0,
      back: scan.back ?? 0,
    },
    cut: { diamond_cut: gemini.cut.diamond_cut, confidence: gemini.cut.confidence },
    is_trading_card: {
      value: gemini.is_trading_card.value,
      confidence: gemini.is_trading_card.confidence,
    },
    flags: {
      holder_present: gemini.flags.holder_present.value,
      multiple_cards_or_slab: gemini.flags.multiple_cards_or_slab.value,
      card_category: base.flags.card_category,
      alteration_suspected: {
        value: gemini.flags.alteration_suspected.value,
        confidence: gemini.flags.alteration_suspected.confidence,
      },
    },
  };
}

export function geminiFlagConfidences(gemini: GeminiFindingsResponse): number[] {
  return [
    gemini.flags.holder_present.confidence,
    gemini.flags.multiple_cards_or_slab.confidence,
    gemini.flags.alteration_suspected.confidence,
    ...(gemini.cut ? [gemini.cut.confidence] : []),
  ];
}

/**
 * Standard paid-tier rates for Gemini 3.8 Flash and 3.6 Flash
 * (https://ai.google.dev/gemini-api/docs/pricing). Both models are $0.75/1M
 * input and $3.75/1M output through 2026-12-31. Output includes thinking
 * tokens. Cached-token discounts are not modelled.
 */
export const GEMINI_INPUT_USD_PER_TOKEN = 0.75 / 1_000_000;
export const GEMINI_OUTPUT_USD_PER_TOKEN = 3.75 / 1_000_000;

function finiteUsageCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** Token counts copied from Gemini `usageMetadata`. Missing fields are 0. */
export function geminiUsageTokensFromJson(json: unknown): {
  promptTokens: number;
  candidatesTokens: number;
  thoughtsTokens: number;
} {
  if (!json || typeof json !== "object") {
    return { promptTokens: 0, candidatesTokens: 0, thoughtsTokens: 0 };
  }
  const meta = (json as { usageMetadata?: unknown }).usageMetadata;
  if (!meta || typeof meta !== "object") {
    return { promptTokens: 0, candidatesTokens: 0, thoughtsTokens: 0 };
  }
  const rec = meta as {
    promptTokenCount?: unknown;
    candidatesTokenCount?: unknown;
    thoughtsTokenCount?: unknown;
  };
  return {
    promptTokens: finiteUsageCount(rec.promptTokenCount),
    candidatesTokens: finiteUsageCount(rec.candidatesTokenCount),
    thoughtsTokens: finiteUsageCount(rec.thoughtsTokenCount),
  };
}

/** Output tokens Google bills: candidates + thinking. Missing thoughts → 0. */
export function geminiBilledOutputTokens(candidatesTokens: number, thoughtsTokens = 0): number {
  return candidatesTokens + thoughtsTokens;
}

/**
 * USD for prompt input + billed output. Pass candidates and thoughts
 * separately, or pass already-billed output as `candidatesTokens` with
 * `thoughtsTokens` omitted (0).
 */
export function estimateGeminiCostUsd(
  promptTokens: number,
  candidatesTokens: number,
  thoughtsTokens = 0,
): number {
  const usd =
    promptTokens * GEMINI_INPUT_USD_PER_TOKEN +
    geminiBilledOutputTokens(candidatesTokens, thoughtsTokens) * GEMINI_OUTPUT_USD_PER_TOKEN;
  return Math.round(usd * 1e6) / 1e6;
}

/** Stamp `cost_usd` onto a scans-log usage object. Null usage stays null. */
export function geminiUsageLogWithCost(usage: GeminiUsageLog | null): GeminiUsageLog | null {
  if (!usage) return null;
  return {
    ...usage,
    cost_usd: estimateGeminiCostUsd(
      usage.promptTokenCount ?? 0,
      usage.candidatesTokenCount ?? 0,
      usage.thoughtsTokenCount ?? 0,
    ),
  };
}
