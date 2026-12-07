/**
 * CV pre-checks from grade-rules.json `cv_prechecks`.
 *
 * Numpy-free pass/fail, matching grading-eval/rules/rules_precheck.py.
 * Measurement formulas live in apps/web/.../cv/precheck-reference.ts
 * (a port of precheck_reference.py).
 */
import { z } from "zod";

export const CV_PRECHECK_REASON_IDS = [
  "precheck_not_card_like",
  "precheck_card_not_found",
  "precheck_sleeve_band",
  "precheck_screen",
  "precheck_holder",
  "precheck_missing",
] as const;
export type CvPrecheckReasonId = (typeof CV_PRECHECK_REASON_IDS)[number];

/** JSON `must_not_reject[].case` names. */
export const CV_PRECHECK_MUST_NOT_REJECT = [
  "holo_foil",
  "borderless_or_full_art",
  "dark_or_black_borders",
  "glare_or_hotspots",
  "slight_perspective_tilt",
  "off_white_or_cream_vintage_stock",
  "textured_or_etched_foil",
] as const;
export type CvPrecheckMustNotReject = (typeof CV_PRECHECK_MUST_NOT_REJECT)[number];

/** Which outline produced card_like / photo quad metrics. Residual 0 is ambiguous without this. */
export const quadSourceSchema = z.enum(["frame", "fitted", "located"]);
export type QuadSource = z.infer<typeof quadSourceSchema>;

export const precheckCardLikeSchema = z
  .object({
    quad_detected: z.boolean(),
    aspect_error_pct: z.number(),
    print_energy: z.number(),
    colorfulness: z.number(),
    /** Diagnostic: image rectangle vs flood-fill outline. Not a grade-rules input field. */
    quad_source: quadSourceSchema.optional(),
    /**
     * False when card-vision could not confirm the outline against image edges on
     * all four sides. Missing counts as true (stored findings / goldens).
     */
    outline_confident: z.boolean().optional(),
    /**
     * True when the sleeve-band rule (grade-rules.json `sleeve_band`, on by default) is why the
     * outline is not confident. Missing counts as false.
     */
    sleeve_band: z.boolean().optional(),
    /**
     * Unused border around the detected quad, as a percent of the short image side.
     * Same formula as photo_quality.frame_margin_pct. Missing does not count as touching the frame.
     */
    frame_margin_pct: z.number().optional(),
  })
  .passthrough();
export type PrecheckCardLike = z.infer<typeof precheckCardLikeSchema>;

export const precheckScreenMoireSchema = z
  .object({
    grid_score: z.number(),
  })
  .passthrough();
export type PrecheckScreenMoire = z.infer<typeof precheckScreenMoireSchema>;

export const precheckHolderPlasticSchema = z
  .object({
    rigid_outer_edge: z.boolean(),
    double_outline: z.boolean(),
    edge_specular_bands: z.boolean(),
    slab_label: z.boolean(),
    signal_count: z.number().int(),
  })
  .passthrough();
export type PrecheckHolderPlastic = z.infer<typeof precheckHolderPlasticSchema>;

export const findingsPrecheckSchema = z
  .object({
    card_like: precheckCardLikeSchema,
    screen_moire: precheckScreenMoireSchema,
    holder_plastic: precheckHolderPlasticSchema,
  })
  .passthrough();
export type FindingsPrecheck = z.infer<typeof findingsPrecheckSchema>;

export const cvPrecheckThresholdSchema = z.union([z.number(), z.record(z.string(), z.number())]);

export const cvPrecheckCheckSchema = z
  .object({
    id: z.string(),
    measurement: z.string(),
    threshold: cvPrecheckThresholdSchema,
    direction: z.string(),
    reason_id: z.string(),
    user_message: z.string(),
  })
  .passthrough();
export type CvPrecheckCheck = z.infer<typeof cvPrecheckCheckSchema>;

export const cvPrecheckMissingBlockSchema = z
  .object({
    reason_id: z.string(),
    user_message: z.string(),
    behavior: z.string().optional(),
    fail_closed: z.boolean().optional(),
  })
  .passthrough();

export const cvPrechecksSchema = z
  .object({
    skip_vision_call_on_fail: z.boolean(),
    order: z.array(z.string()).min(1),
    normalization: z
      .object({
        long_edge_px: z.number(),
        luma_weights: z.array(z.number()),
        luma: z.string(),
        resize: z.string(),
        card_mm: z
          .object({
            width: z.number(),
            height: z.number(),
          })
          .passthrough(),
        target_aspect: z.number(),
        interior_inset_frac: z.number(),
      })
      .passthrough(),
    policy: z.string(),
    input: z
      .object({
        path: z.string(),
        producer: z.string().optional(),
        required_for_grade: z.boolean().optional(),
        fields: z.record(z.string(), z.array(z.string())).optional(),
      })
      .passthrough(),
    missing_block: cvPrecheckMissingBlockSchema,
    checks: z.array(cvPrecheckCheckSchema).min(1),
    must_not_reject: z.array(
      z
        .object({
          case: z.string(),
          how: z.string().optional(),
        })
        .passthrough(),
    ),
  })
  .passthrough();
export type CvPrechecks = z.infer<typeof cvPrechecksSchema>;

/** Mirrors rules_precheck.PASSING_PRECHECK — goldens include this so grades stay identical. */
export const PASSING_PRECHECK: FindingsPrecheck = {
  card_like: {
    quad_detected: true,
    aspect_error_pct: 0.4,
    print_energy: 15.0,
    colorfulness: 25.0,
  },
  screen_moire: { grid_score: 0.002 },
  holder_plastic: {
    rigid_outer_edge: false,
    double_outline: false,
    edge_specular_bands: false,
    slab_label: false,
    signal_count: 0,
  },
};

export const FAIL_CLOSED_CARD_LIKE: PrecheckCardLike = {
  quad_detected: false,
  aspect_error_pct: 999.0,
  print_energy: 0.0,
  colorfulness: 0.0,
};

export const FAIL_CLOSED_SCREEN: PrecheckScreenMoire = { grid_score: 1.0 };

export const FAIL_CLOSED_HOLDER: PrecheckHolderPlastic = {
  rigid_outer_edge: false,
  double_outline: false,
  edge_specular_bands: false,
  slab_label: false,
  signal_count: 0,
};

export const FAIL_CLOSED_PRECHECK: FindingsPrecheck = {
  card_like: { ...FAIL_CLOSED_CARD_LIKE },
  screen_moire: { ...FAIL_CLOSED_SCREEN },
  holder_plastic: { ...FAIL_CLOSED_HOLDER },
};

export function parseCvPrechecks(raw: unknown): CvPrechecks {
  return cvPrechecksSchema.parse(raw);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asCheckMap(section: CvPrechecks): Record<string, CvPrecheckCheck> {
  const out: Record<string, CvPrecheckCheck> = {};
  for (const c of section.checks) out[c.id] = c;
  return out;
}

function numField(m: Record<string, unknown>, key: string, fallback: number): number {
  const v = m[key];
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

/**
 * Outline "touches the frame" when unused border is under 1% of the short image side.
 * Same cutoff as card-vision `FRAME_TOUCH_MARGIN_PCT`. Not a grade-rules threshold.
 */
export const CARD_LIKE_FRAME_TOUCH_PCT = 1;

/** Min unused border around a quad, as a percent of min(imageW, imageH). */
export function frameMarginPctFromQuad(
  quad: ReadonlyArray<{ x: number; y: number }>,
  imageW: number,
  imageH: number,
): number {
  if (!quad.length || !(imageW > 0) || !(imageH > 0)) return 0;
  const xs = quad.map((p) => p.x);
  const ys = quad.map((p) => p.y);
  const marginPx = Math.min(
    Math.min(...xs),
    Math.min(...ys),
    imageW - 1 - Math.max(...xs),
    imageH - 1 - Math.max(...ys),
  );
  return (Math.max(0, marginPx) / Math.min(imageW, imageH)) * 100;
}

/** Only an explicit `outline_confident: false` is a shape failure. Port of card_like_shape_failed. */
export function cardLikeShapeFailed(m: Record<string, unknown>): boolean {
  return m.outline_confident === false;
}

/** True when the measured outline runs to the photo edge (margin < 1%). Missing field is false. */
export function cardLikeTouchesFrame(m: Record<string, unknown>): boolean {
  return numField(m, "frame_margin_pct", 999) < CARD_LIKE_FRAME_TOUCH_PCT;
}

/** An unconfirmed outline that the sleeve-band rule rejected. Port of card_like_sleeve_band. */
export function cardLikeSleeveBand(m: Record<string, unknown>): boolean {
  return m.sleeve_band === true;
}

export function cardLikeFails(m: Record<string, unknown>, check: CvPrecheckCheck): boolean {
  return cardLikeShapeFailed(m) || cardLikeMeasureFails(m, check);
}

/** card_like on the measurements alone (quad, aspect, print), ignoring outline_confident. */
export function cardLikeMeasureFails(m: Record<string, unknown>, check: CvPrecheckCheck): boolean {
  const t = isRecord(check.threshold) ? check.threshold : {};
  if (!m.quad_detected) return true;
  if (numField(m, "aspect_error_pct", 999) > Number(t.aspect_error_pct_max ?? 20)) return true;
  if (numField(m, "print_energy", 0) < Number(t.print_energy_min ?? 1.5) && numField(m, "colorfulness", 0) < Number(t.colorfulness_min ?? 3.0)) {
    return true;
  }
  return false;
}

export function screenMoireFails(m: Record<string, unknown>, check: CvPrecheckCheck): boolean {
  const threshold = typeof check.threshold === "number" ? check.threshold : 0.06;
  return numField(m, "grid_score", 1.0) > threshold;
}

export function holderPlasticFails(m: Record<string, unknown>, check: CvPrecheckCheck): boolean {
  const t = isRecord(check.threshold) ? check.threshold : {};
  const minSignals = Math.trunc(Number(t.min_signals ?? 2));
  const requireOuterOrLabel = Number(t.require_outer_or_label ?? 1) !== 0;
  const count = m.signal_count;
  const n = typeof count === "number" && Number.isFinite(count) ? Math.trunc(count) : 0;
  if (n < minSignals) return false;
  if (requireOuterOrLabel && !(m.rigid_outer_edge || m.slab_label)) return false;
  return true;
}

const TESTERS: Record<string, (m: Record<string, unknown>, check: CvPrecheckCheck) => boolean> = {
  card_like: cardLikeFails,
  screen_moire: screenMoireFails,
  holder_plastic: holderPlasticFails,
};

/**
 * First failing pre-check reason_id, `precheck_missing`, or null if all pass.
 * Port of rules_precheck.first_failing_reason.
 */
export function firstFailingReason(precheck: unknown, rules: { cv_prechecks: CvPrechecks }): string | null {
  const section = rules.cv_prechecks;
  if (!isRecord(precheck)) return section.missing_block.reason_id;
  const cmap = asCheckMap(section);
  const order = section.order?.length ? section.order : section.checks.map((c) => c.id);
  // An unconfirmed outline that runs to the frame edge (frame_margin_pct < 1) is
  // "couldn't find the card edges" (shape_reason_id), even when aspect/print would
  // also fail. A non-card or monitor with space around the outline keeps not_card_like
  // (measure fails first). A screen or a card in a holder still keeps its own reason
  // after card_like. Missing outline_confident or frame_margin_pct keeps stored goldens.
  let deferred: string | null = null;
  for (const cid of order) {
    const check = cmap[cid];
    if (!check) continue;
    const block = precheck[cid];
    if (!isRecord(block)) return check.reason_id;
    if (cid === "card_like") {
      const shapeId = typeof check.shape_reason_id === "string" ? check.shape_reason_id : null;
      const sleeveId = typeof check.sleeve_reason_id === "string" ? check.sleeve_reason_id : null;
      const shapeFailed = cardLikeShapeFailed(block);
      const deferShape = () => {
        if (!shapeId) return check.reason_id;
        deferred = shapeId;
        if (sleeveId && cardLikeSleeveBand(block)) deferred = sleeveId;
        return null;
      };
      // Frame-touching unconfirmed outline: edges wording wins over not_card_like.
      if (shapeFailed && cardLikeTouchesFrame(block)) {
        const early = deferShape();
        if (early) return early;
        continue;
      }
      if (cardLikeMeasureFails(block, check)) return check.reason_id;
      if (shapeFailed) {
        const early = deferShape();
        if (early) return early;
      }
      continue;
    }
    const tester = TESTERS[cid];
    if (tester?.(block, check)) return check.reason_id;
  }
  return deferred;
}

export function cvPrecheckUserMessage(
  reasons: readonly string[] | undefined,
  config: CvPrechecks,
): string {
  if (!reasons?.length) return "";
  for (const id of reasons) {
    if (id === config.missing_block.reason_id) {
      const msg = config.missing_block.user_message?.trim();
      if (msg) return msg;
    }
    const shape = config.checks.find((c) => c.shape_reason_id === id);
    const shapeMsg = typeof shape?.shape_user_message === "string" ? shape.shape_user_message.trim() : "";
    if (shapeMsg) return shapeMsg;
    const sleeve = config.checks.find((c) => c.sleeve_reason_id === id);
    const sleeveMsg = typeof sleeve?.sleeve_user_message === "string" ? sleeve.sleeve_user_message.trim() : "";
    if (sleeveMsg) return sleeveMsg;
    const check = config.checks.find((c) => c.reason_id === id || c.id === id);
    const msg = check?.user_message?.trim();
    if (msg) return msg;
  }
  return "";
}

export function isCvPrecheckReason(id: string): boolean {
  return (CV_PRECHECK_REASON_IDS as readonly string[]).includes(id);
}

/** Conservative merge of per-face CV precheck blocks. Empty → fail-closed. */
export function combinePrechecks(blocks: FindingsPrecheck[]): FindingsPrecheck {
  if (!blocks.length) return structuredClone(FAIL_CLOSED_PRECHECK);
  if (blocks.length === 1) return structuredClone(blocks[0]!);
  const cards = blocks.map((b) => b.card_like);
  const screens = blocks.map((b) => b.screen_moire);
  const holders = blocks.map((b) => b.holder_plastic);
  const worstHolder = holders.reduce((a, b) => (b.signal_count > a.signal_count ? b : a));
  const sources = cards.map((c) => c.quad_source).filter((s): s is QuadSource => quadSourceSchema.safeParse(s).success);
  const card_like: PrecheckCardLike = {
    quad_detected: cards.every((c) => c.quad_detected),
    aspect_error_pct: Math.max(...cards.map((c) => c.aspect_error_pct)),
    print_energy: Math.min(...cards.map((c) => c.print_energy)),
    colorfulness: Math.min(...cards.map((c) => c.colorfulness)),
  };
  if (sources.length) {
    // Conservative: only "frame" when every face used the image rectangle.
    card_like.quad_source = sources.every((s) => s === "frame")
      ? "frame"
      : sources.some((s) => s === "located")
        ? "located"
        : "fitted";
  }
  const confidences = cards.map((c) => c.outline_confident).filter((v): v is boolean => typeof v === "boolean");
  if (confidences.length) card_like.outline_confident = confidences.every(Boolean);
  if (cards.some((c) => c.sleeve_band === true)) card_like.sleeve_band = true;
  const margins = cards.map((c) => c.frame_margin_pct).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (margins.length) card_like.frame_margin_pct = Math.min(...margins);
  return {
    card_like,
    screen_moire: { grid_score: Math.max(...screens.map((s) => s.grid_score)) },
    holder_plastic: { ...worstHolder },
  };
}
