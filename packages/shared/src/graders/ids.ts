import { z } from "zod";
import { DISCLAIMER } from "../constants";

export const GRADER_IDS = ["PSA", "CGC", "SGC"] as const;
export type GraderId = (typeof GRADER_IDS)[number];

/** Product default until the user picks a company in settings or per scan. */
export const DEFAULT_GRADER: GraderId = "PSA";

export const graderIdSchema = z.enum(GRADER_IDS);

export type GraderMeta = {
  id: GraderId;
  displayName: string;
  /** Short company name used in fee copy ("the $X CGC fee"). */
  shortName: string;
  scaleSummary: string;
  hasHalfGrades: boolean;
  /** True when 9.5 is a published step. */
  hasNineFive: boolean;
  /** True when a 10 splits into a verified Pristine vs Gem Mint / 10. */
  hasPristine10: boolean;
  subgradesOffered: boolean;
  perfect10Retired: boolean;
};

export const GRADER_META: Record<GraderId, GraderMeta> = {
  PSA: {
    id: "PSA",
    displayName: "PSA",
    shortName: "PSA",
    scaleSummary: "1–10 with half grades 1.5–8.5; no 9.5; single Gem Mint 10",
    hasHalfGrades: true,
    hasNineFive: false,
    hasPristine10: false,
    subgradesOffered: false,
    perfect10Retired: false,
  },
  CGC: {
    id: "CGC",
    displayName: "CGC",
    shortName: "CGC",
    scaleSummary: "1–10 with half grades including 9.5; Pristine 10 vs Gem Mint 10; no subgrades; Perfect 10 retired",
    hasHalfGrades: true,
    hasNineFive: true,
    hasPristine10: true,
    subgradesOffered: false,
    perfect10Retired: true,
  },
  SGC: {
    id: "SGC",
    displayName: "SGC",
    shortName: "SGC",
    scaleSummary: "1–10 with half grades including 9.5; 10 Pristine vs 10 Gem; no subgrades",
    hasHalfGrades: true,
    hasNineFive: true,
    hasPristine10: true,
    subgradesOffered: false,
    perfect10Retired: false,
  },
};

export function isGraderId(value: unknown): value is GraderId {
  return typeof value === "string" && (GRADER_IDS as readonly string[]).includes(value);
}

function coerceGrader(value: unknown): GraderId | null {
  if (typeof value !== "string") return null;
  const upper = value.trim().toUpperCase();
  return isGraderId(upper) ? upper : null;
}

function hasGraderValue(value: unknown): boolean {
  return value !== undefined && value !== null && value !== "";
}

export class UnknownGraderError extends Error {
  readonly code = "invalid_grader" as const;
  constructor(value?: unknown) {
    super(INVALID_GRADER_MESSAGE);
    this.name = "UnknownGraderError";
    void value;
  }
}

/** Parse a grader or return null. Never coerces unknown values to PSA. */
export function tryParseGraderId(value: unknown): GraderId | null {
  return coerceGrader(value);
}

/**
 * Parse a known grader. Throws {@link UnknownGraderError} on missing or unknown
 * values instead of silently falling back to PSA.
 */
export function parseGraderId(value: unknown): GraderId {
  const parsed = coerceGrader(value);
  if (!parsed) throw new UnknownGraderError(value);
  return parsed;
}

/**
 * Request override, then the user's saved default, then PSA.
 * A present-but-invalid value throws. Missing values use the next fallback.
 */
export function resolveGrader(requested?: unknown, userDefault?: unknown): GraderId {
  if (hasGraderValue(requested)) {
    const parsed = coerceGrader(requested);
    if (!parsed) throw new UnknownGraderError(requested);
    return parsed;
  }
  if (hasGraderValue(userDefault)) {
    const parsed = coerceGrader(userDefault);
    if (!parsed) throw new UnknownGraderError(userDefault);
    return parsed;
  }
  return DEFAULT_GRADER;
}

/** Why this scan is on this company. `request` means the client sent a valid grader. */
export type GraderSource = "request" | "user_default" | "legacy_default_psa";

export type ScanRequestGrader =
  | { ok: true; status: "present"; grader: GraderId }
  | { ok: true; status: "missing" }
  | { ok: false; error: "invalid_grader" };

/**
 * Numeric-only `x-app-version` ≤ 12 is a TestFlight build that may omit
 * `grader` or send it empty. Semver (e.g. `0.1.0`) is a new client.
 */
export const LEGACY_SCAN_APP_VERSION_MAX = 12;

export function isLegacyScanClient(appVersion: string | null | undefined): boolean {
  if (appVersion == null) return false;
  const trimmed = appVersion.trim();
  if (!/^\d+$/.test(trimmed)) return false;
  return Number(trimmed) <= LEGACY_SCAN_APP_VERSION_MAX;
}

/**
 * Scan POST `grader` field, validated with {@link graderIdSchema}.
 *
 * Missing key (or null) → `missing` so the server can apply the user's saved
 * default, then PSA. Empty string is `missing` only for TestFlight builds 9–12
 * (`x-app-version` a numeric build ≤ 12). New clients that send `""` get 400.
 */
export function parseScanRequestGrader(
  value: unknown,
  opts?: { appVersion?: string | null; keyPresent?: boolean },
): ScanRequestGrader {
  const keyPresent = opts?.keyPresent ?? value !== undefined;
  if (!keyPresent || value === undefined || value === null) {
    return { ok: true, status: "missing" };
  }
  if (typeof value !== "string") {
    return { ok: false, error: "invalid_grader" };
  }
  const trimmed = value.trim();
  if (trimmed === "") {
    if (isLegacyScanClient(opts?.appVersion)) {
      return { ok: true, status: "missing" };
    }
    return { ok: false, error: "invalid_grader" };
  }
  const parsed = graderIdSchema.safeParse(trimmed.toUpperCase());
  if (parsed.success) {
    return { ok: true, status: "present", grader: parsed.data };
  }
  return { ok: false, error: "invalid_grader" };
}

export function applyMissingScanGrader(
  userDefault: unknown,
  defaultSet: boolean,
): { grader: GraderId; source: Exclude<GraderSource, "request">; defaulted: true } {
  const saved = defaultSet ? coerceGrader(userDefault) : null;
  if (saved) {
    return { grader: saved, source: "user_default", defaulted: true };
  }
  return { grader: DEFAULT_GRADER, source: "legacy_default_psa", defaulted: true };
}

export function requireGrader(grader: GraderId | null | undefined, context: string): GraderId {
  if (grader === "PSA" || grader === "CGC" || grader === "SGC") return grader;
  throw new Error(`${context}: grader is required (PSA, CGC, or SGC)`);
}

export function graderRulesLabel(grader: GraderId, defaulted: boolean): string {
  return defaulted ? `${grader} rules (default)` : `${grader} rules`;
}

export function predictedGradeHeading(grader: GraderId, defaulted: boolean): string {
  return defaulted ? `Predicted ${grader} rules (default)` : `Predicted ${grader} grade`;
}

export const INVALID_GRADER_MESSAGE = "grader must be PSA, CGC, or SGC";

export function graderMeta(id: GraderId): GraderMeta {
  return GRADER_META[id];
}

/** Product copy is company-agnostic; the JSON disclaimer is the single source. */
export function disclaimerFor(_grader: GraderId = DEFAULT_GRADER): string {
  return DISCLAIMER;
}
