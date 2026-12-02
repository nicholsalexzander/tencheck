/**
 * CV identity pre-checks (printed-card-like, phone screen, slab/toploader).
 *
 * Thresholds, reason ids, user messages and measurement definitions live on
 * `grade-rules.json` → `cv_prechecks`. Until the Grading Lead's JSON lands,
 * {@link PLACEHOLDER_CV_PRECHECKS} is used: maximally permissive so a real
 * card cannot trip these gates. Those numbers are NOT final and must not be
 * treated as published thresholds.
 *
 * Measurement formulas (so web and a later mobile port compute the same
 * numbers) are documented on each check. The web CV stage implements them
 * in `apps/web/src/server/grading/cv/prechecks.ts`.
 */

export const CV_PRECHECK_REASON_IDS = ["not_card_like", "screen_detected", "holder_detected"] as const;
export type CvPrecheckReasonId = (typeof CV_PRECHECK_REASON_IDS)[number];

/** Fixtures that must never fail a pre-check once official thresholds land. */
export const CV_PRECHECK_MUST_NOT_REJECT = [
  "holo_foil",
  "borderless_full_art",
  "dark_border",
  "glare",
  "tilt",
  "cream_vintage",
  "etched_foil",
] as const;
export type CvPrecheckMustNotReject = (typeof CV_PRECHECK_MUST_NOT_REJECT)[number];

export type CvPrecheckCompareOp = "lt" | "gte";

export type CvPrecheckCheck = {
  id: CvPrecheckReasonId;
  reason_id: string;
  user_message: string;
  enabled: boolean;
  /** Measurement field compared against `threshold`. */
  metric: keyof CvPrecheckMeasurements;
  op: CvPrecheckCompareOp;
  /**
   * Comparison bound from JSON. Placeholder values are extreme on purpose
   * (never fire). Do not copy these into a "final" rules file.
   */
  threshold: number;
  measurement_definitions: Record<string, string>;
};

export type CvPrechecks = {
  /** True only for the in-code fallback. JSON from the Grading Lead sets this false/omitted. */
  placeholder: boolean;
  must_not_reject: string[];
  checks: Record<CvPrecheckReasonId, CvPrecheckCheck>;
};

export type CvPrecheckMeasurements = {
  chroma_std: number;
  luma_std: number;
  print_energy: number;
  card_like_score: number;
  fft_peak_ratio: number;
  subpixel_stripe_score: number;
  screen_score: number;
  nested_outline_score: number;
  specular_ring_score: number;
  holder_score: number;
};

const FALLBACK_MESSAGES: Record<CvPrecheckReasonId, string> = {
  not_card_like: "This doesn't look like a printed trading card. Please photograph one real card.",
  screen_detected: "This looks like a photo of a screen. Please photograph the physical card.",
  holder_detected: "Please take the card out of any sleeve, toploader or slab.",
};

/**
 * PLACEHOLDER ONLY — maximally permissive so existing real-card paths keep
 * grading until the Grading Lead's `cv_prechecks` JSON is swapped in.
 * `not_card_like` rejects when score < 0 (never). Screen/holder reject when
 * score >= 1e9 (never, scores are in 0..1).
 */
export const PLACEHOLDER_CV_PRECHECKS: CvPrechecks = {
  placeholder: true,
  must_not_reject: [...CV_PRECHECK_MUST_NOT_REJECT],
  checks: {
    not_card_like: {
      id: "not_card_like",
      reason_id: "not_card_like",
      user_message: FALLBACK_MESSAGES.not_card_like,
      enabled: true,
      metric: "card_like_score",
      op: "lt",
      threshold: 0,
      measurement_definitions: {
        chroma_std: "Population std of chroma = hypot(R-G, G-B) over the warped interior (inset 10%).",
        luma_std: "Population std of Rec.601 luma over the same interior.",
        print_energy:
          "Fraction of interior pixels whose |luma - 3x3 neighbourhood mean| > 8 (print/ink texture, not a required border).",
        card_like_score:
          "clamp01((chroma_std/40 + luma_std/40 + print_energy) / 3). Does not require a printed border.",
      },
    },
    screen_detected: {
      id: "screen_detected",
      reason_id: "screen_detected",
      user_message: FALLBACK_MESSAGES.screen_detected,
      enabled: true,
      metric: "screen_score",
      op: "gte",
      threshold: 1e9,
      measurement_definitions: {
        subpixel_stripe_score:
          "Fraction of interior samples that match an R-then-G-then-B (or B-G-R) column triad at period 3 or 4.",
        fft_peak_ratio:
          "max(|FFT|) / median(|FFT|) of a 64×64 2D FFT of interior luma, excluding a 3×3 DC neighbourhood.",
        screen_score:
          "subpixel_stripe_score only. fft_peak_ratio is recorded so the Grading Lead's formula can use it; luma hatch / foil moire is not treated as a screen by itself.",
      },
    },
    holder_detected: {
      id: "holder_detected",
      reason_id: "holder_detected",
      user_message: FALLBACK_MESSAGES.holder_detected,
      enabled: true,
      metric: "holder_score",
      op: "gte",
      threshold: 1e9,
      measurement_definitions: {
        nested_outline_score:
          "Max coherent luma jump on a rectangle expanded 6–40px outside the detected card bbox in the source photo (second outline / plastic rim). Not the printed in-card border.",
        specular_ring_score:
          "Fraction of very bright, low-chroma pixels on that outer band that appear on at least 3 sides (rim, not an interior glare blob).",
        holder_score: "max(nested_outline_score, specular_ring_score) if both > 0, else the max. Conservative: interior glare is excluded.",
      },
    },
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function asBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function checkBlob(raw: unknown, id: CvPrecheckReasonId): Record<string, unknown> | undefined {
  if (!isRecord(raw)) return undefined;
  if (isRecord(raw.checks)) {
    const fromMap = raw.checks[id];
    if (isRecord(fromMap)) return fromMap;
  }
  if (Array.isArray(raw.checks)) {
    const hit = raw.checks.find((c) => isRecord(c) && (c.id === id || c.reason_id === id));
    if (isRecord(hit)) return hit;
  }
  if (isRecord(raw[id])) return raw[id] as Record<string, unknown>;
  return undefined;
}

function thresholdFor(id: CvPrecheckReasonId, blob: Record<string, unknown> | undefined, fallback: number): number {
  if (!blob) return fallback;
  const named =
    id === "not_card_like"
      ? asNumber(blob.min_card_like_score)
      : id === "screen_detected"
        ? asNumber(blob.screen_score_threshold)
        : asNumber(blob.holder_score_threshold);
  return named ?? asNumber(blob.threshold) ?? fallback;
}

function opFor(id: CvPrecheckReasonId, blob: Record<string, unknown> | undefined, fallback: CvPrecheckCompareOp): CvPrecheckCompareOp {
  const when = asString(blob?.reject_when) ?? asString(blob?.reject_if) ?? "";
  if (when.includes(">=") || when.includes(">") || when.includes("gte")) return "gte";
  if (when.includes("<") || when.includes("lt")) return "lt";
  return fallback;
}

/**
 * Parse `grade-rules.json` `cv_prechecks` when present. Unknown keys are
 * ignored; missing fields fall back to the placeholder check (still
 * permissive) rather than inventing a new threshold.
 */
export function parseCvPrechecks(raw: unknown): CvPrechecks {
  if (raw == null) return PLACEHOLDER_CV_PRECHECKS;
  if (!isRecord(raw)) return PLACEHOLDER_CV_PRECHECKS;

  const must = Array.isArray(raw.must_not_reject)
    ? raw.must_not_reject.filter((x): x is string => typeof x === "string")
    : PLACEHOLDER_CV_PRECHECKS.must_not_reject;

  const checks = {} as Record<CvPrecheckReasonId, CvPrecheckCheck>;
  for (const id of CV_PRECHECK_REASON_IDS) {
    const base = PLACEHOLDER_CV_PRECHECKS.checks[id];
    const blob = checkBlob(raw, id);
    checks[id] = {
      ...base,
      reason_id: asString(blob?.reason_id) ?? asString(blob?.id) ?? base.reason_id,
      user_message: asString(blob?.user_message) ?? base.user_message,
      enabled: asBoolean(blob?.enabled) ?? base.enabled,
      op: opFor(id, blob, base.op),
      threshold: thresholdFor(id, blob, base.threshold),
    };
  }

  return {
    placeholder: raw.placeholder === true,
    must_not_reject: must.length ? must : PLACEHOLDER_CV_PRECHECKS.must_not_reject,
    checks,
  };
}

export function compareCvPrecheck(value: number, op: CvPrecheckCompareOp, threshold: number): boolean {
  if (!Number.isFinite(value) || !Number.isFinite(threshold)) return false;
  return op === "lt" ? value < threshold : value >= threshold;
}

export function cvPrecheckReasons(
  metrics: CvPrecheckMeasurements | null | undefined,
  config: CvPrechecks = PLACEHOLDER_CV_PRECHECKS,
): string[] {
  if (!metrics) return [];
  const out: string[] = [];
  for (const id of CV_PRECHECK_REASON_IDS) {
    const check = config.checks[id];
    if (!check.enabled) continue;
    const value = metrics[check.metric];
    if (compareCvPrecheck(value, check.op, check.threshold)) out.push(check.reason_id);
  }
  return out;
}

export function cvPrecheckReasonsForFaces(
  faces: Array<CvPrecheckMeasurements | null | undefined>,
  config: CvPrechecks = PLACEHOLDER_CV_PRECHECKS,
): string[] {
  return [...new Set(faces.flatMap((m) => cvPrecheckReasons(m, config)))];
}

export function cvPrecheckUserMessage(
  reasons: readonly string[] | undefined,
  config: CvPrechecks = PLACEHOLDER_CV_PRECHECKS,
): string {
  if (!reasons?.length) return "";
  for (const id of CV_PRECHECK_REASON_IDS) {
    if (!reasons.includes(id) && !reasons.includes(config.checks[id].reason_id)) continue;
    const msg = config.checks[id].user_message.trim();
    if (msg) return msg;
  }
  return "";
}

export function emptyCvPrecheckMeasurements(): CvPrecheckMeasurements {
  return {
    chroma_std: 0,
    luma_std: 0,
    print_energy: 0,
    card_like_score: 0,
    fft_peak_ratio: 0,
    subpixel_stripe_score: 0,
    screen_score: 0,
    nested_outline_score: 0,
    specular_ring_score: 0,
    holder_score: 0,
  };
}
