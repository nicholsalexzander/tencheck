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

/** Invalid or missing input becomes PSA so existing callers stay on the default company. */
export function parseGraderId(value: unknown): GraderId {
  return coerceGrader(value) ?? DEFAULT_GRADER;
}

/**
 * Request override, then the user's saved default, then PSA.
 * Used for stored prefs and old payloads, not for scan POST validation.
 */
export function resolveGrader(requested?: unknown, userDefault?: unknown): GraderId {
  return coerceGrader(requested) ?? coerceGrader(userDefault) ?? DEFAULT_GRADER;
}

export type ScanRequestGrader =
  | { ok: true; grader: GraderId; source: "request" | "legacy_default_psa" }
  | { ok: false; error: "invalid_grader" };

/**
 * Scan POST `grader` field, validated with {@link graderIdSchema}.
 *
 * TestFlight builds 9–12 never sent this field. Those requests are scored
 * with PSA so the engine applies one rubric. An unrecognized value is
 * rejected (API 400) and must not consume a free scan.
 */
export function parseScanRequestGrader(value: unknown): ScanRequestGrader {
  if (value === undefined || value === null) {
    return { ok: true, grader: DEFAULT_GRADER, source: "legacy_default_psa" };
  }
  if (typeof value !== "string") {
    return { ok: false, error: "invalid_grader" };
  }
  const trimmed = value.trim();
  if (trimmed === "") {
    return { ok: true, grader: DEFAULT_GRADER, source: "legacy_default_psa" };
  }
  const parsed = graderIdSchema.safeParse(trimmed.toUpperCase());
  if (parsed.success) {
    return { ok: true, grader: parsed.data, source: "request" };
  }
  return { ok: false, error: "invalid_grader" };
}

export const INVALID_GRADER_MESSAGE = "grader must be PSA, CGC, or SGC";

export function graderMeta(id: GraderId): GraderMeta {
  return GRADER_META[id];
}

/** Product copy is company-agnostic; the JSON disclaimer is the single source. */
export function disclaimerFor(_grader: GraderId = DEFAULT_GRADER): string {
  return DISCLAIMER;
}
