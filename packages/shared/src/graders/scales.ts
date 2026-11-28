import { LEGAL_GRADE_STEPS } from "../constants";
import { DEFAULT_GRADER, GRADER_META, type GraderId } from "./ids";

/**
 * Conservative Pristine threshold.
 *
 * An internal 10 maps to CGC Pristine 10 / SGC Pristine 10 (Gold Label) only
 * when confidence is at least this value. Below the threshold, a 10 maps to
 * CGC Gem Mint 10 / SGC 10. PSA has no pristine variant.
 *
 * We never round *up* to a 10: only an internal grade >= 10 can land on 10.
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
  /** Numeric step on the company scale. Both Gem Mint 10 and Pristine 10 are 10. */
  step: number;
  tier: CompanyGradeTier;
  /** Full hobby label, e.g. "PSA 10 Gem Mint", "CGC 10 Pristine". */
  label: string;
  /** Short label used in verdict range copy, e.g. "PSA 9", "SGC 10 Pristine". */
  shortLabel: string;
};

const PSA_NAMES: Record<string, string> = {
  "10": "Gem Mint",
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
  "9.5": "Gem Mint+",
  "9": "Mint",
  "8.5": "NM/Mint+",
  "8": "NM/Mint",
  "7.5": "Near Mint+",
  "7": "Near Mint",
  "6.5": "Excellent/Mint+",
  "6": "Excellent/Mint",
  "5.5": "Excellent+",
  "5": "Excellent",
  "4.5": "VG/EX+",
  "4": "VG/EX",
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
  "8.5": "NM-MT+",
  "8": "NM-MT",
  "7.5": "NM+",
  "7": "NM",
  "6.5": "EX-NM+",
  "6": "EX-NM",
  "5.5": "EX+",
  "5": "EX",
  "4.5": "VG-EX+",
  "4": "VG-EX",
  "3.5": "VG+",
  "3": "VG",
  "2.5": "GOOD+",
  "2": "GOOD",
  "1.5": "FAIR",
  "1": "POOR",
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
    return tier === "pristine" ? "Pristine (Gold Label)" : "Gem";
  }
  const key = String(step);
  if (grader === "CGC") return CGC_NAMES[key] ?? String(step);
  if (grader === "SGC") return SGC_NAMES[key] ?? String(step);
  return PSA_NAMES[key] ?? String(step);
}

export function companyGrade(grader: GraderId, step: number, tier: CompanyGradeTier = "standard"): CompanyGrade {
  const name = nameFor(grader, step, tier);
  const short =
    step >= 10 && tier === "pristine"
      ? grader === "SGC"
        ? "SGC 10 Pristine"
        : `${grader} 10 Pristine`
      : `${grader} ${step}`;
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

/**
 * Map an internal predicted grade (PSA-style 1–10, halves except 9.5) onto a
 * company scale.
 *
 * Rounding: nearest valid step at or below 10; ties round down.
 *
 * Top-tier handling (conservative):
 * - A 10 is assigned only when `internal >= 10`. Values in [9, 10) never round
 *   up to 10, even if 10 is the nearest PSA step.
 * - CGC Pristine 10 / SGC Pristine 10 (Gold Label) require `internal >= 10`
 *   and `confidence >= PRISTINE_CONFIDENCE_THRESHOLD`. Otherwise a 10 is
 *   CGC Gem Mint 10 / SGC 10.
 * - PSA has no 9.5; internal 9.5 (if ever produced) and (9, 10) snap to 9.
 * - CGC/SGC 9.5 is a valid step, so values in (9, 10) snap to 9.5 when that is
 *   the nearest step below 10. An internal 9 stays 9 (no upgrade to 9.5).
 */
export function mapInternalGrade(
  internal: number,
  grader: GraderId = DEFAULT_GRADER,
  confidence = 0,
): CompanyGrade {
  if (internal >= 10) {
    const pristine = GRADER_META[grader].hasPristine10 && confidence >= PRISTINE_CONFIDENCE_THRESHOLD;
    return companyGrade(grader, 10, pristine ? "pristine" : "standard");
  }
  const belowTen = stepsFor(grader).filter((step) => step < 10);
  return companyGrade(grader, snapToSteps(internal, belowTen), "standard");
}

export function mapPredictedRange(
  range: { low: number; high: number },
  grader: GraderId = DEFAULT_GRADER,
  confidence = 0,
): { low: CompanyGrade; high: CompanyGrade } {
  return {
    low: mapInternalGrade(range.low, grader, confidence),
    high: mapInternalGrade(range.high, grader, confidence),
  };
}

export function labelForGrade(
  internal: number,
  grader: GraderId = DEFAULT_GRADER,
  confidence = 0,
): string {
  return mapInternalGrade(internal, grader, confidence).label;
}
