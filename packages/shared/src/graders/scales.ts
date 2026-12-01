import { LEGAL_GRADE_STEPS } from "../constants";
import { DEFAULT_GRADER, GRADER_META, type GraderId } from "./ids";

/**
 * Conservative Pristine threshold.
 *
 * An internal 10 maps to CGC Pristine 10 / SGC 10 Pristine only when confidence
 * is at least this value AND predicted centering is not worse than 50/50.
 * Below the threshold, or with centering worse than 50/50, a 10 maps to
 * CGC Gem Mint 10 (~55/45) / SGC 10 Gem (~55/45 or better).
 *
 * We never round *up* to a 10: only an internal grade >= 10 can land on 10.
 * CGC Perfect 10 is retired and is never assigned.
 * "Gold Label" is not an official SGC grade name.
 */
export const PRISTINE_CONFIDENCE_THRESHOLD = 0.9;

export const PSA_GRADE_STEPS = LEGAL_GRADE_STEPS;

export const CGC_GRADE_STEPS = [
  1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10,
] as const;

export const SGC_GRADE_STEPS = CGC_GRADE_STEPS;

export type CompanyGradeTier = "standard" | "pristine";

export type CompanyGrade = {
  grader: GraderId;
  /** Numeric step on the company scale. Both Gem/Gem Mint 10 and Pristine 10 are 10. */
  step: number;
  tier: CompanyGradeTier;
  /** Full hobby label, e.g. "PSA 10 GEM-MT", "CGC 10 Pristine", "SGC 10 Gem". */
  label: string;
  /** Short label used in verdict range copy, e.g. "PSA 9", "SGC 10 Pristine". */
  shortLabel: string;
};

/** Left/right split: 50 = 50/50, 55 = 55/45. */
export type CenteringEvidence = {
  worseSidePercent?: number | null;
  worseThan5050?: boolean;
};

export const CGC_PRISTINE_CENTERING = "50/50";
export const CGC_GEM_MINT_CENTERING = "55/45";
export const CGC_SUBGRADES_OFFERED = false;
export const CGC_PERFECT_10_RETIRED = true;

export const SGC_PRISTINE_CENTERING = "50/50";
export const SGC_GEM_CENTERING = "55/45";
export const SGC_SUBGRADES_OFFERED = false;

export type OfficialTopGrade = {
  grader: GraderId;
  label: string;
  verified: boolean;
};

/** Official SGC 10 labels. "Gold Label" is not a grade name. */
export const SGC_TOP_GRADES: OfficialTopGrade[] = [
  { grader: "SGC", label: "10 Pristine", verified: true },
  { grader: "SGC", label: "10 Gem", verified: true },
];

const PSA_NAMES: Record<string, string> = {
  "10": "GEM-MT",
  "9": "Mint",
  "8.5": "NM-MT+",
  "8": "Near Mint–Mint",
  "7.5": "NM+",
  "7": "Near Mint",
  "6.5": "EX-MT+",
  "6": "Excellent–Mint",
  "5.5": "EX+",
  "5": "Excellent",
  "4.5": "VG-EX+",
  "4": "Very Good–Excellent",
  "3.5": "VG+",
  "3": "Very Good",
  "2.5": "GOOD+",
  "2": "Good",
  "1.5": "Fair",
  "1": "Poor",
};

const CGC_NAMES: Record<string, string> = {
  "10": "Gem Mint",
  "9.5": "Mint+",
  "9": "Mint",
  "8.5": "Near Mint/Mint+",
  "8": "Near Mint/Mint",
  "7.5": "Near Mint+",
  "7": "Near Mint",
  "6.5": "Excellent/Near Mint+",
  "6": "Excellent/Near Mint",
  "5.5": "Excellent+",
  "5": "Excellent",
  "4.5": "Very Good/Excellent+",
  "4": "Very Good/Excellent",
  "3.5": "Very Good+",
  "3": "Very Good",
  "2.5": "Good+",
  "2": "Good",
  "1.5": "Fair",
  "1": "Poor",
};

const SGC_NAMES: Record<string, string> = {
  "10": "Gem",
  "9.5": "Mint+",
  "9": "Mint",
  "8.5": "NM/MT+",
  "8": "NM/MT",
  "7.5": "NM+",
  "7": "NRMT",
  "6.5": "EX/NM+",
  "6": "EX/NM",
  "5.5": "EX+",
  "5": "EX",
  "4.5": "VG/EX+",
  "4": "VG/EX",
  "3.5": "VG+",
  "3": "VG",
  "2.5": "Good+",
  "2": "Good",
  "1.5": "Fair",
  "1": "Poor",
};

export const CGC_SCALE_RULES = {
  subgradesOffered: CGC_SUBGRADES_OFFERED,
  perfect10Retired: CGC_PERFECT_10_RETIRED,
  pristineCentering: CGC_PRISTINE_CENTERING,
  gemMintCentering: CGC_GEM_MINT_CENTERING,
};

export function stepsFor(grader: GraderId): readonly number[] {
  if (grader === "CGC") return CGC_GRADE_STEPS;
  if (grader === "SGC") return SGC_GRADE_STEPS;
  return PSA_GRADE_STEPS;
}

function nameFor(grader: GraderId, step: number, tier: CompanyGradeTier): string {
  if (grader === "CGC" && step >= 10) {
    return tier === "pristine" ? "Pristine" : "Gem Mint";
  }
  if (grader === "SGC" && step >= 10) {
    return tier === "pristine" ? "Pristine" : "Gem";
  }
  const key = String(step);
  if (grader === "CGC") return CGC_NAMES[key] ?? String(step);
  if (grader === "SGC") return SGC_NAMES[key] ?? String(step);
  return PSA_NAMES[key] ?? String(step);
}

export function companyGrade(grader: GraderId, step: number, tier: CompanyGradeTier = "standard"): CompanyGrade {
  const name = nameFor(grader, step, tier);
  const short =
    step >= 10 && tier === "pristine" ? `${grader} 10 Pristine` : `${grader} ${step}`;
  return {
    grader,
    step,
    tier,
    label: `${grader} ${step} ${name}`,
    shortLabel: short,
  };
}

/**
 * Nearest valid step; ties round down so we never invent a higher grade.
 */
export function snapToSteps(value: number, steps: readonly number[]): number {
  let best = steps[0]!;
  let bestDist = Math.abs(value - best);
  for (const step of steps) {
    const dist = Math.abs(value - step);
    if (dist < bestDist || (dist === bestDist && step < best)) {
      best = step;
      bestDist = dist;
    }
  }
  return best;
}

export function centeringWorseThan5050(centering?: CenteringEvidence | null): boolean {
  if (!centering) return false;
  if (centering.worseThan5050 === true) return true;
  if (centering.worseSidePercent != null && centering.worseSidePercent > 50) return true;
  return false;
}

function proven5050(centering?: CenteringEvidence | null): boolean {
  if (!centering) return false;
  if (centering.worseThan5050 === true) return false;
  return centering.worseSidePercent != null && centering.worseSidePercent <= 50;
}

/**
 * CGC Pristine 10 / SGC 10 Pristine require verified 50/50 centering and high
 * confidence. Centering worse than 50/50 never maps to Pristine, whatever the
 * confidence. Unknown centering is not proven 50/50, so it stays Gem Mint / Gem.
 */
export function canPredictPristine(
  grader: GraderId,
  confidence: number,
  centering?: CenteringEvidence | null,
): boolean {
  if (!GRADER_META[grader].hasPristine10) return false;
  if (centeringWorseThan5050(centering)) return false;
  if (confidence < PRISTINE_CONFIDENCE_THRESHOLD) return false;
  return proven5050(centering);
}

/**
 * Map an internal predicted grade (PSA-style 1–10, halves except 9.5) onto a
 * company scale.
 *
 * Rounding: nearest valid step at or below 10; ties round down.
 *
 * Top-tier handling (conservative):
 * - A 10 is assigned only when `internal >= 10`. Values in [9, 10) never round
 *   up to 10, even if 10 is the nearest PSA step.
 * - CGC Pristine 10 / SGC 10 Pristine require `internal >= 10`, confidence at
 *   the threshold, and centering that is not worse than 50/50 (proven 50/50).
 *   Otherwise a 10 is CGC Gem Mint 10 / SGC 10 Gem (~55/45).
 * - PSA has no 9.5; internal 9.5 (if ever produced) and (9, 10) snap to 9.
 * - CGC/SGC 9.5 is a valid step, so values in (9, 10) snap to 9.5 when that is
 *   the nearest step below 10. An internal 9 stays 9 (no upgrade to 9.5).
 * - CGC Perfect 10 is retired and is never assigned.
 * - SGC has no "Gold Label" grade name.
 */
export function mapInternalGrade(
  internal: number,
  grader: GraderId = DEFAULT_GRADER,
  confidence = 0,
  centering?: CenteringEvidence | null,
): CompanyGrade {
  if (internal >= 10) {
    const pristine = canPredictPristine(grader, confidence, centering);
    return companyGrade(grader, 10, pristine ? "pristine" : "standard");
  }
  const belowTen = stepsFor(grader).filter((step) => step < 10);
  return companyGrade(grader, snapToSteps(internal, belowTen), "standard");
}

export function mapPredictedRange(
  range: { low: number; high: number },
  grader: GraderId = DEFAULT_GRADER,
  confidence = 0,
  centering?: CenteringEvidence | null,
): { low: CompanyGrade; high: CompanyGrade } {
  return {
    low: mapInternalGrade(range.low, grader, confidence, centering),
    high: mapInternalGrade(range.high, grader, confidence, centering),
  };
}

export function labelForGrade(
  internal: number,
  grader: GraderId = DEFAULT_GRADER,
  confidence = 0,
  centering?: CenteringEvidence | null,
): string {
  return mapInternalGrade(internal, grader, confidence, centering).label;
}

export function isPerfect10Label(label: string): boolean {
  return /perfect\s*10/i.test(label);
}
