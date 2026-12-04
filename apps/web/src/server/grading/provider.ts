import {
  FRIENDLY_GRADING_BUSY,
  GRADING_UNAVAILABLE_MESSAGE,
  type GradeEstimate,
  type GraderId,
} from "@tencheck/shared";

export type GradeInput = {
  front: Buffer;
  back: Buffer | null;
  cardCategory: string | null;
  cardName: string;
  grader?: GraderId;
};

export type GradeOutput = {
  estimate: GradeEstimate;
  modelVersion: string;
  costUsd: number;
  promptTokens?: number;
  completionTokens?: number;
  sampleGrade: boolean;
};

export interface GradingProvider {
  readonly id: "stub" | "hybrid";
  grade(input: GradeInput): Promise<GradeOutput>;
}

export type GeminiUpstreamInfo = {
  upstreamStatus?: number;
  upstreamError?: string | null;
  upstreamMessage?: string | null;
  model?: string;
  retryAfterMs?: number | null;
  timedOut?: boolean;
  quotaMetric?: string | null;
};

export class GradingUnavailableError extends Error {
  readonly code = "grading_unavailable" as const;
  readonly status: number;
  readonly upstreamStatus?: number;
  readonly upstreamError?: string | null;
  readonly upstreamMessage?: string | null;
  readonly model?: string;
  constructor(
    message = GRADING_UNAVAILABLE_MESSAGE,
    status = 503,
    upstream?: GeminiUpstreamInfo,
  ) {
    super(message);
    this.name = "GradingUnavailableError";
    this.status = status;
    this.upstreamStatus = upstream?.upstreamStatus ?? status;
    this.upstreamError = upstream?.upstreamError;
    this.upstreamMessage = upstream?.upstreamMessage;
    this.model = upstream?.model;
  }
}

export class GradingBusyError extends Error {
  readonly code = "grading_busy" as const;
  readonly status: number;
  readonly upstreamStatus?: number;
  readonly upstreamError?: string | null;
  readonly upstreamMessage?: string | null;
  readonly model?: string;
  readonly retryAfterMs?: number | null;
  readonly timedOut: boolean;
  readonly quotaMetric?: string | null;
  constructor(status = 503, message = FRIENDLY_GRADING_BUSY, upstream?: GeminiUpstreamInfo) {
    super(message);
    this.name = "GradingBusyError";
    this.status = status === 429 ? 429 : 503;
    this.upstreamStatus = upstream?.upstreamStatus ?? (upstream?.timedOut ? undefined : status);
    this.upstreamError = upstream?.upstreamError;
    this.upstreamMessage = upstream?.upstreamMessage;
    this.model = upstream?.model;
    this.retryAfterMs = upstream?.retryAfterMs;
    this.timedOut = Boolean(upstream?.timedOut);
    this.quotaMetric = upstream?.quotaMetric;
  }
}

/**
 * Demo stub is allowed in local/dev, Vercel preview, or when TENCHECK_DEMO_STUB=1.
 * Production (VERCEL_ENV=production, or NODE_ENV=production without VERCEL_ENV=preview)
 * fails closed with no key.
 */
export type StubGateEnv = {
  TENCHECK_DEMO_STUB?: string;
  VERCEL_ENV?: string;
  NODE_ENV?: string;
};

export function isDemoStubAllowed(env: StubGateEnv = process.env): boolean {
  if (env.TENCHECK_DEMO_STUB === "1") return true;
  if (env.VERCEL_ENV === "preview") return true;
  if (env.VERCEL_ENV === "production") return false;
  if (env.NODE_ENV === "production") return false;
  return true;
}

export function warnDemoStubInProduction(
  env: StubGateEnv = process.env,
  log: (msg: string) => void = (msg) => console.warn(msg),
): void {
  if (env.TENCHECK_DEMO_STUB !== "1") return;
  if (env.VERCEL_ENV === "production" || (env.NODE_ENV === "production" && env.VERCEL_ENV !== "preview")) {
    log("TENCHECK_DEMO_STUB=1 is set in production; stub output is labeled as a sample grade, not a real grade.");
  }
}

export function selectGradingProvider(): "stub" | "hybrid" {
  const explicit = process.env.GRADING_PROVIDER?.trim().toLowerCase();
  if (explicit === "hybrid") return "hybrid";
  if (explicit === "stub") {
    return isDemoStubAllowed() ? "stub" : "hybrid";
  }
  if (process.env.GEMINI_API_KEY?.trim()) return "hybrid";
  return isDemoStubAllowed() ? "stub" : "hybrid";
}

