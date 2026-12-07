import { z } from "zod";
import rawRules from "./grade-rules.json";
import {
  cvPrecheckUserMessage,
  parseCvPrechecks,
  type CvPrechecks,
} from "./cv-prechecks";

export const gradeRulesStatusSchema = z.enum(["published", "assumption"]);
export type GradeRulesStatus = z.infer<typeof gradeRulesStatusSchema>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const provenanceSchema = z
  .object({
    status: gradeRulesStatusSchema,
    interpretation: z.boolean(),
    source_url: z.string().min(1),
    checked_date: z.string().regex(DATE, "checked_date must be YYYY-MM-DD"),
    notes: z.string().optional(),
    basis_quote: z.string().optional(),
  })
  .passthrough()
  .superRefine((value, ctx) => {
    if (value.interpretation !== (value.status === "assumption")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "interpretation must be true iff status is assumption",
        path: ["interpretation"],
      });
    }
  });

const limitSchema = z
  .object({
    max_severity: z.string(),
    max_counts: z.record(z.string(), z.number()),
  })
  .passthrough();

export const statedRatioSchema = z
  .object({
    value: z.number(),
    status: gradeRulesStatusSchema,
    quote: z.string().optional(),
    source_url: z.string().optional(),
    checked_date: z.string().optional(),
  })
  .passthrough();

export const centeringBlockSchema = z
  .object({
    front_max: z.number().nullable(),
    back_max: z.number().nullable(),
    approximately: z.boolean().optional(),
    stated_ratio: statedRatioSchema.optional(),
    display_label: z.string().optional(),
    tcg: z
      .object({
        front_max: z.number().nullable(),
        back_max: z.number().nullable(),
      })
      .and(provenanceSchema)
      .optional(),
  })
  .passthrough()
  .and(provenanceSchema);

export const cornersEdgesBlockSchema = limitSchema.and(provenanceSchema);

export const surfaceBlockSchema = z
  .object({
    default: limitSchema,
    rules: z.record(z.string(), limitSchema),
    groups: z.array(
      z
        .object({
          types: z.array(z.string()),
          min_severity: z.string(),
          max_items: z.number().optional(),
          max_types: z.number().optional(),
        })
        .passthrough(),
    ),
  })
  .and(provenanceSchema);

export const gradeStepSchema = z
  .object({
    grade: z.number(),
    label: z.string(),
    centering: centeringBlockSchema,
    corners: cornersEdgesBlockSchema,
    edges: cornersEdgesBlockSchema,
    surface: surfaceBlockSchema,
    cut: z
      .object({ max: z.string() })
      .and(provenanceSchema)
      .optional(),
    forbidden_corner_types: z.array(z.string()).optional(),
    forbidden_edge_types: z.array(z.string()).optional(),
    definition_quote: z.string().optional(),
    definition_source_url: z.string().optional(),
    definition_checked_date: z.string().optional(),
    definition_capture_path: z.string().optional(),
    definition_capture_copy: z.string().optional(),
  })
  .passthrough();

export type GradeStep = z.infer<typeof gradeStepSchema>;
/** @deprecated Use GradeStep. Kept so older imports keep typechecking during the port. */
export type ScaleRow = GradeStep;

export const retakeRuleSchema = z
  .object({
    id: z.string(),
    condition: z.string(),
    threshold: z.union([z.number(), z.boolean(), z.null()]),
    reason: z.string(),
    user_message: z.string().optional(),
  })
  .passthrough()
  .and(provenanceSchema);

export type RetakeRule = z.infer<typeof retakeRuleSchema>;

export const sgcBackCenteringSchema = z
  .object({
    display_label: z.string(),
    back_limits: z.object({
      "10 PRI": z.number().nullable(),
      "10 GM": z.number().nullable(),
      "9.5": z.number().nullable(),
      "9_through_1.5": z.number().nullable(),
      "1": z.number().nullable(),
    }),
  })
  .and(provenanceSchema);

export type SgcBackCentering = z.infer<typeof sgcBackCenteringSchema>;

const graderBlockSchema = z
  .object({
    display_name: z.enum(["PSA", "CGC", "SGC"]),
    steps: z.array(gradeStepSchema).min(1),
    numeric_steps: z.array(z.number()).min(1),
    half_grades: z
      .object({
        mode: z.string(),
        eligible_base_grades: z.array(z.number()).optional(),
        no_9_5: z.boolean().optional(),
        rule: z
          .object({
            centering_margin_points: z.number(),
          })
          .passthrough()
          .optional(),
      })
      .and(provenanceSchema),
    special_grades: z.array(z.unknown()).default([]),
    qualifiers: z
      .array(
        z
          .object({
            code: z.string(),
            trigger: z.record(z.string(), z.unknown()),
          })
          .passthrough(),
      )
      .default([]),
    ignore_surface_types: z.array(z.string()).default([]),
    unmodeled_grades: z
      .array(
        z
          .object({
            grade: z.number(),
            label: z.string().optional(),
            definition_quote: z.string().optional(),
            awardable: z.boolean().optional(),
          })
          .passthrough(),
      )
      .optional(),
    gold_label: z.string().optional(),
    back_centering: sgcBackCenteringSchema.optional(),
    source_capture: z
      .object({
        source_url: z.string().optional(),
        checked_date: z.string().optional(),
        page_last_updated: z.unknown().optional(),
        alex_quote: z.string().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export type RulesGraderId = "psa" | "cgc" | "sgc";

export const gradeRulesFileSchema = z
  .object({
    schema_version: z.literal("grade-rules/1.0.0"),
    generated_date: z.string(),
    binding_rule: z.string(),
    status_semantics: z.object({
      published: z.string(),
      assumption: z.string(),
    }),
    severity_order: z.array(z.string()).min(1),
    diamond_cut_order: z.array(z.string()).min(1),
    findings_schema: z
      .object({
        is_trading_card: z
          .object({
            type: z.string(),
            required: z.boolean(),
            definition: z.string(),
          })
          .passthrough(),
        severity_scale: provenanceSchema,
        centering: z.unknown(),
        corners: z
          .object({
            count: z.number(),
            positions: z.array(z.string()),
            types: z.array(z.string()),
          })
          .passthrough(),
        edges: z
          .object({
            count: z.number(),
            positions: z.array(z.string()),
            types: z.array(z.string()),
          })
          .passthrough(),
        surface: z
          .object({
            types: z.array(z.string()),
          })
          .passthrough(),
        cut: z.unknown().optional(),
        flags: z.unknown().optional(),
        photo_quality: z.unknown().optional(),
        precheck: z.unknown().optional(),
      })
      .passthrough(),
    retake_rules: z.array(retakeRuleSchema).min(1),
    graders: z.object({
      psa: graderBlockSchema,
      cgc: graderBlockSchema,
      sgc: graderBlockSchema,
    }),
    algorithm: z
      .object({
        range: z
          .object({
            certain_confidence: z.number(),
            approx_tolerance_points: z.number(),
            measurement_tolerance_points: z.number(),
          })
          .and(provenanceSchema),
        confidence: provenanceSchema,
        output: z.unknown(),
      })
      .passthrough(),
    disclaimer: z.string(),
    cv_prechecks: z.unknown(),
    retake_copy: z
      .object({
        priority: z.array(z.string()),
        extra_user_messages: z.record(z.string()),
        fallback_user_message: z.string(),
      })
      .passthrough()
      .optional(),
    glare_opening: z
      .object({
        enabled: z.boolean(),
        radius_mm: z.number().positive(),
      })
      .passthrough()
      .optional(),
    sleeve_band: z
      .object({
        enabled: z.boolean(),
        threshold: z.object({
          scale_min: z.number().positive(),
          scale_max: z.number().positive(),
          uniform_fraction_min: z.number(),
          tone_tolerance: z.number(),
          side_spread_max: z.number(),
          luma_min: z.number(),
          band_trim: z.number(),
        }),
      })
      .passthrough()
      .optional(),
    enclosed_veto_floor: z
      .object({
        enabled: z.boolean(),
        full_support: z.number(),
        status: z.enum(["published", "assumption"]).optional(),
        notes: z.string().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export type GradeRulesFile = z.infer<typeof gradeRulesFileSchema>;

export function parseGradeRules(input: unknown): GradeRulesFile {
  const parsed = gradeRulesFileSchema.parse(input);
  for (const key of ["psa", "sgc", "cgc"] as const) {
    for (const step of parsed.graders[key].steps) {
      if (/gold label/i.test(step.label) || (/perfect 10/i.test(step.label) && key !== "cgc")) {
        throw new Error(`${key} scale must never use '${step.label}' as an assignable grade`);
      }
    }
    if (parsed.graders[key].steps.some((step) => /gold label/i.test(step.label))) {
      throw new Error(`${key} scale must never use 'Gold Label' as a grade`);
    }
  }
  if (
    parsed.graders.cgc.special_grades.some((sg) => {
      const rec = sg as { key?: string; assignable?: boolean };
      return rec.key === "perfect_10" && rec.assignable !== false;
    })
  ) {
    throw new Error("CGC Perfect 10 must not be assignable");
  }
  parseCvPrechecks(parsed.cv_prechecks);
  return parsed;
}

export const GRADE_RULES: GradeRulesFile = parseGradeRules(rawRules);

/** User-facing SGC back-centering note from grade-rules.json. Null for PSA/CGC. */
export function backCenteringDisplayLabel(grader: string): string | null {
  if (grader !== "SGC") return null;
  return GRADE_RULES.graders.sgc.back_centering?.display_label ?? null;
}

export function retakeRule(rules: GradeRulesFile, id: string): RetakeRule | undefined {
  return rules.retake_rules.find((rule) => rule.id === id);
}

export function retakeThreshold(rules: GradeRulesFile, id: string): number | boolean | null {
  return retakeRule(rules, id)?.threshold ?? null;
}

/** JSON `retake_rules[id=not_a_card].user_message`. Empty string if the rule is missing. */
export function notACardUserMessage(rules: GradeRulesFile = GRADE_RULES): string {
  return retakeRule(rules, "not_a_card")?.user_message ?? "";
}

/** Typed `grade-rules.json` `cv_prechecks`. Throws if the section is missing or malformed. */
export function cvPrechecks(rules: GradeRulesFile = GRADE_RULES): CvPrechecks {
  return parseCvPrechecks(rules.cv_prechecks);
}

/**
 * JSON `glare_opening`: radius in mm of the opening applied to the clipped-pixel glare mask, or null
 * when the section is missing or disabled (every clipped pixel counts, the pre-round-4 rule).
 */
export function glareOpeningRuleMm(rules: GradeRulesFile = GRADE_RULES): number | null {
  const g = rules.glare_opening;
  return g?.enabled ? g.radius_mm : null;
}

/** JSON `sleeve_band`: the band-rule numbers, or null when the section is missing or disabled (the default). */
export function sleeveBandRule(rules: GradeRulesFile = GRADE_RULES) {
  const g = rules.sleeve_band;
  return g?.enabled ? g.threshold : null;
}

/** The band-rule numbers whether or not the rule is enabled (for the env override and tests). */
export function sleeveBandThreshold(rules: GradeRulesFile = GRADE_RULES) {
  return rules.sleeve_band?.threshold ?? null;
}

/** JSON `enclosed_veto_floor.enabled`. False when the section is missing (the default). */
export function enclosedVetoFloorEnabled(rules: GradeRulesFile = GRADE_RULES): boolean {
  return rules.enclosed_veto_floor?.enabled === true;
}

/** JSON `retake_copy.fallback_user_message`: plain copy when no reason has its own message. */
export function retakeFallbackUserMessage(rules: GradeRulesFile = GRADE_RULES): string {
  return rules.retake_copy?.fallback_user_message ?? "";
}

export const HOLDER_SLEEVE_RETAKE_MESSAGE =
  "Remove the card from its holder or sleeve and retake.";

/** Optional CV numbers already measured. Used only to pick copy; never changes the decision. */
export type RetakeMessageHints = {
  holder_signal_count?: number;
  quad_fit_residual_px?: number;
  max_side_residual_px?: number;
};

const SIZE_RETAKE_IDS = ["resolution", "native_density"] as const;
const BITE_INHERIT_QUAD_RESIDUAL_PX = 3;
const BITE_INHERIT_SIDE_RESIDUAL_PX = 1;

export function holderSleeveRetakeMessage(rules: GradeRulesFile = GRADE_RULES): string {
  return rules.retake_copy?.extra_user_messages?.holder_sleeve ?? HOLDER_SLEEVE_RETAKE_MESSAGE;
}

export function retakeMessageHintsFromPhotoQuality(
  photoQuality: { holder_signal_count?: number; quad_fit_residual_px?: number; max_side_residual_px?: number } | null | undefined,
): RetakeMessageHints | undefined {
  if (!photoQuality) return undefined;
  const hints: RetakeMessageHints = {};
  if (typeof photoQuality.holder_signal_count === "number" && Number.isFinite(photoQuality.holder_signal_count)) {
    hints.holder_signal_count = photoQuality.holder_signal_count;
  }
  if (typeof photoQuality.quad_fit_residual_px === "number" && Number.isFinite(photoQuality.quad_fit_residual_px)) {
    hints.quad_fit_residual_px = photoQuality.quad_fit_residual_px;
  }
  if (typeof photoQuality.max_side_residual_px === "number" && Number.isFinite(photoQuality.max_side_residual_px)) {
    hints.max_side_residual_px = photoQuality.max_side_residual_px;
  }
  return hints.holder_signal_count != null || hints.quad_fit_residual_px != null || hints.max_side_residual_px != null
    ? hints
    : undefined;
}

/**
 * Holder-sleeve copy when CV already counted a holder signal, or when occlusion is the
 * bite-inheritance misfire (blob/quad residual > 3 and located per-side max residual <= 1).
 * Resolution / native_density still win.
 */
export function shouldShowHolderSleeveMessage(
  reasons: readonly string[] | undefined,
  hints?: RetakeMessageHints,
): boolean {
  if (SIZE_RETAKE_IDS.some((id) => reasons?.includes(id))) return false;
  if (reasons?.includes("precheck_holder")) return true;
  if ((hints?.holder_signal_count ?? 0) >= 1) return true;
  if (
    reasons?.includes("occlusion") &&
    (hints?.quad_fit_residual_px ?? 0) > BITE_INHERIT_QUAD_RESIDUAL_PX &&
    hints?.max_side_residual_px != null &&
    hints.max_side_residual_px <= BITE_INHERIT_SIDE_RESIDUAL_PX
  ) {
    return true;
  }
  return false;
}

/**
 * Copy for a retake: CV pre-check, not_a_card, then the reason that comes first in
 * `retake_copy.priority` (most actionable first) with a JSON user_message; else the fallback.
 * Never returns a raw rule id. `hints` only remap the message; they do not change reasons.
 */
export function retakeUserMessage(
  reasons: readonly string[] | undefined,
  rules: GradeRulesFile = GRADE_RULES,
  fallback = "",
  hints?: RetakeMessageHints,
): string {
  const sizeFirst = SIZE_RETAKE_IDS.some((id) => reasons?.includes(id));
  const holderCopy = shouldShowHolderSleeveMessage(reasons, hints) && !sizeFirst;
  const cvMsg = cvPrecheckUserMessage(reasons, cvPrechecks(rules));
  if (cvMsg) {
    if (holderCopy && reasons?.includes("precheck_holder")) return holderSleeveRetakeMessage(rules);
    return cvMsg;
  }
  if (reasons?.includes("not_a_card")) {
    const msg = notACardUserMessage(rules);
    if (msg) return msg;
  }
  if (holderCopy) return holderSleeveRetakeMessage(rules);
  const priority = rules.retake_copy?.priority ?? [];
  const rank = (id: string) => {
    const i = priority.indexOf(id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  const extra = rules.retake_copy?.extra_user_messages ?? {};
  const ordered = [...(reasons ?? [])].sort((a, b) => rank(a) - rank(b));
  for (const id of ordered) {
    const msg = (retakeRule(rules, id)?.user_message ?? extra[id] ?? "").trim();
    if (msg) return msg;
  }
  return fallback;
}

/**
 * True iff is_trading_card.value is true and confidence >= the not_a_card threshold
 * (inclusive 0.80). Missing fields fail closed.
 */
export function isConfirmedTradingCard(
  findings: { is_trading_card?: { value?: unknown; confidence?: unknown } | null },
  rules: GradeRulesFile = GRADE_RULES,
): boolean {
  const card = findings.is_trading_card;
  if (!card || card.value !== true || typeof card.confidence !== "number" || !Number.isFinite(card.confidence)) {
    return false;
  }
  const threshold = Number(retakeThreshold(rules, "not_a_card"));
  return card.confidence >= threshold;
}

type ProvenanceBlob = { status?: string; interpretation?: boolean; source_url?: string; checked_date?: string };

export function* provenanceObjects(
  rules: GradeRulesFile,
): Generator<[string, ProvenanceBlob]> {
  yield ["findings_schema.severity_scale", rules.findings_schema.severity_scale];
  const cv = rules.cv_prechecks as {
    missing_block?: ProvenanceBlob;
    checks?: Array<ProvenanceBlob & { id?: string }>;
  } & ProvenanceBlob;
  if (cv && typeof cv === "object") {
    yield ["cv_prechecks", cv];
    if (cv.missing_block) yield ["cv_prechecks.missing_block", cv.missing_block];
    for (const c of cv.checks ?? []) {
      yield [`cv_prechecks.checks.${c.id ?? "?"}`, c];
    }
  }
  for (const r of rules.retake_rules) yield [`retake_rules.${r.id}`, r];
  yield ["algorithm.range", rules.algorithm.range];
  yield ["algorithm.confidence", rules.algorithm.confidence as { status?: string; interpretation?: boolean; source_url?: string; checked_date?: string }];
  for (const gk of ["psa", "cgc", "sgc"] as const) {
    const g = rules.graders[gk];
    yield [`${gk}.half_grades`, g.half_grades];
    for (const q of g.qualifiers) yield [`${gk}.qualifier.${q.code}`, q as { status?: string }];
    for (const sg of g.special_grades) {
      const rec = sg as { key?: string };
      yield [`${gk}.special.${rec.key ?? "?"}`, sg as { status?: string }];
    }
    for (const s of g.steps) {
      for (const attr of ["centering", "corners", "edges", "surface", "cut"] as const) {
        if (attr in s && s[attr] != null) yield [`${gk}.${s.label}.${attr}`, s[attr] as { status?: string }];
      }
      if (s.centering.tcg) yield [`${gk}.${s.label}.centering.tcg`, s.centering.tcg];
    }
  }
}
