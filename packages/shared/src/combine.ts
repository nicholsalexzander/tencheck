import { LEGAL_GRADE_STEPS } from "./constants";
import {
  floorToWhole,
  snapToLegalStep,
  type GradeEstimate,
  type LimitingAttribute,
  type Subgrade,
} from "./grading-schema";

const ATTRS = ["centering", "corners", "edges", "surface"] as const;
type Attr = (typeof ATTRS)[number];

function stepIndex(n: number): number {
  return LEGAL_GRADE_STEPS.indexOf(n as (typeof LEGAL_GRADE_STEPS)[number]);
}

function minStep(a: number, b: number): number {
  return stepIndex(a) <= stepIndex(b) ? a : b;
}

function maxStep(a: number, b: number): number {
  return stepIndex(a) >= stepIndex(b) ? a : b;
}

/**
 * Weakest-attribute combination (rubric §4) plus missing-back cap (rubric §6):
 * a 10 is never predicted without a back photo.
 */
export function combineOverall(input: {
  subgrades: GradeEstimate["subgrades"];
  missingBack: boolean;
  reshootRequired: boolean;
  photoDegraded: boolean;
}): {
  grade_range: { low: number; high: number };
  confidence: number;
  limiting_attribute: LimitingAttribute;
  most_likely: number;
} {
  const entries = ATTRS.map((name) => [name, input.subgrades[name]] as const);
  let weakest: Attr = "centering";
  let weakestScore = input.subgrades.centering.score;
  let weakestLow = input.subgrades.centering.low;
  let weakestHigh = input.subgrades.centering.high;
  let minConf = 1;
  let tie = false;

  for (const [name, sub] of entries) {
    minConf = Math.min(minConf, sub.confidence);
    if (stepIndex(sub.score) < stepIndex(weakestScore)) {
      weakest = name;
      weakestScore = sub.score;
      weakestLow = sub.low;
      weakestHigh = sub.high;
      tie = false;
    } else if (name !== weakest && sub.score === weakestScore) {
      tie = true;
    }
  }

  const wholeFloor = floorToWhole(weakestScore);
  let low = snapToLegalStep(Math.min(weakestLow, wholeFloor));
  let high = snapToLegalStep(Math.max(weakestHigh, wholeFloor));

  const othersStrong = entries
    .filter(([name]) => name !== weakest)
    .every(([, sub]) => sub.score >= wholeFloor + 1);
  const halfOk = wholeFloor >= 2 && wholeFloor <= 8;
  if (halfOk && othersStrong) {
    high = maxStep(high, snapToLegalStep(wholeFloor + 0.5));
  }

  if (input.missingBack) {
    // Rubric §6: do not allow a predicted range whose floor is 10.
    // Cap high at 8 unless the user is informed the back is ungraded; we cap at 8.
    // A 10 must not be the sole or floor prediction without a back.
    if (high >= 9) {
      high = 8;
    }
    if (low >= 9) {
      low = 8;
    }
    high = minStep(high, 8);
    low = minStep(low, high);
  }

  if (low > high) low = high;

  let confidence = Math.min(0.99, Math.max(0.2, (minConf + 0.85) / 2));
  if (input.photoDegraded) confidence = Math.min(confidence, 0.68);
  if (input.reshootRequired) confidence = Math.min(confidence, 0.45);
  if (input.missingBack) confidence = Math.min(confidence, 0.62);
  if (high - low >= 2) confidence = Math.min(confidence, 0.7);
  confidence = Math.round(Math.min(0.99, confidence) * 100) / 100;

  const limiting_attribute: LimitingAttribute = input.reshootRequired
    ? "photo_quality"
    : tie
      ? "multiple"
      : weakest;

  const most_likely = snapToLegalStep((low + high) / 2);
  const most = most_likely < low ? low : most_likely > high ? high : most_likely;

  return {
    grade_range: { low, high },
    confidence,
    limiting_attribute,
    most_likely: most,
  };
}

export function makeSubgrade(
  score: number,
  evidence: string,
  spread = 0.5,
  confidence = 0.75,
): Subgrade {
  const snapped = snapToLegalStep(score);
  const low = snapToLegalStep(snapped - spread);
  const high = snapToLegalStep(Math.min(10, snapped + spread));
  return {
    score: snapped,
    low: Math.min(low, snapped),
    high: Math.max(high, snapped),
    confidence: Math.min(0.99, confidence),
    evidence,
  };
}
