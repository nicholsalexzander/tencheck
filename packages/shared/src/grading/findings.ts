import { z } from "zod";
import { GRADE_RULES, type GradeRulesFile } from "./grade-rules";
import { PASSING_PRECHECK, findingsPrecheckSchema, quadSourceSchema } from "./cv-prechecks";

const axisSchema = z.object({
  value: z.number().min(50).max(100).nullable(),
  confidence: z.number().min(0).max(1),
  uncertainty_points: z.number().min(0),
});
export type AxisFinding = z.infer<typeof axisSchema>;

export const outlineFitResidualSidesSchema = z.object({
  top: z.number(),
  right: z.number(),
  bottom: z.number(),
  left: z.number(),
});
export type OutlineFitResidualSides = z.infer<typeof outlineFitResidualSidesSchema>;

export const photoQualityImageSchema = z.object({
  face: z.enum(["front", "back"]),
  card_long_side_px: z.number(),
  native_px_per_mm: z.number(),
  blur_laplacian_var: z.number(),
  corner_blur_laplacian_var_min: z.number(),
  glare_fraction: z.number(),
  glare_in_corner_or_border: z.boolean(),
  quad_detected: z.boolean(),
  quad_fit_residual_px: z.number(),
  max_corner_angle_dev_deg: z.number(),
  rectified_aspect_error_pct: z.number(),
  frame_margin_pct: z.number(),
  occlusion: z.boolean(),
  /** Diagnostic: image rectangle vs flood-fill outline. Residual 0 is ambiguous without this. */
  quad_source: quadSourceSchema.optional(),
  /** Per-side outline-fit residual of the located quad (not the inherited blob residual). */
  outline_fit_residual_px: outlineFitResidualSidesSchema.optional(),
});
export type PhotoQualityImage = z.infer<typeof photoQualityImageSchema>;

/** @deprecated Engine 1.0.0 uses PhotoQualityImage. Kept for CV adapters still in transition. */
export type PhotoMetrics = Partial<PhotoQualityImage> & {
  card_detected?: boolean;
  blur_laplacian?: number;
  glare_corner_or_edge_ratio?: number;
  skew_degrees?: number;
  coverage?: number;
  glare_regions?: string[];
};

export const cornerFindingSchema = z.object({
  position: z.enum(["top_left", "top_right", "bottom_left", "bottom_right"]),
  severity: z.string(),
  type: z.string(),
  confidence: z.number().min(0).max(1),
  evidence_crop: z.string().optional(),
  face_worst: z.enum(["front", "back"]).optional(),
});
export type CornerFinding = z.infer<typeof cornerFindingSchema>;

export const edgeFindingSchema = z.object({
  position: z.enum(["top", "bottom", "left", "right"]),
  severity: z.string(),
  type: z.string(),
  confidence: z.number().min(0).max(1),
  evidence_crop: z.string().optional(),
  face_worst: z.enum(["front", "back"]).optional(),
});
export type EdgeFinding = z.infer<typeof edgeFindingSchema>;

export const surfaceItemSchema = z.object({
  type: z.string(),
  face: z.enum(["front", "back"]),
  severity: z.string(),
  count: z.number().int().min(1).default(1),
  confidence: z.number().min(0).max(1),
  evidence_crop: z.string().optional(),
});
export type SurfaceItem = z.infer<typeof surfaceItemSchema>;

export const gradeFindingsSchema = z.object({
  centering: z.object({
    front_lr: axisSchema,
    front_tb: axisSchema,
    back_lr: axisSchema,
    back_tb: axisSchema,
    design_borderless: z
      .object({
        value: z.boolean(),
        confidence: z.number().min(0).max(1),
      })
      .optional(),
  }),
  corners: z.array(cornerFindingSchema),
  edges: z.array(edgeFindingSchema),
  surface: z.array(surfaceItemSchema),
  surface_scan_confidence: z.object({
    front: z.number().min(0).max(1),
    back: z.number().min(0).max(1),
  }),
  cut: z
    .object({
      diamond_cut: z.string(),
      confidence: z.number().min(0).max(1),
    })
    .optional(),
  flags: z.object({
    holder_present: z.boolean(),
    multiple_cards_or_slab: z.boolean(),
    card_category: z.enum(["sports", "non_sports", "tcg"]),
    alteration_suspected: z
      .object({
        value: z.boolean(),
        confidence: z.number().min(0).max(1),
      })
      .optional(),
  }),
  /** Required to grade. Missing, false, or below the not_a_card threshold is a retake. */
  is_trading_card: z
    .object({
      value: z.boolean(),
      confidence: z.number().min(0).max(1),
    })
    .optional(),
  /**
   * CV-only. Never default this to a passing block: missing means precheck_missing.
   * Fixtures and goldens use PASSING_PRECHECK so existing grades stay identical.
   */
  precheck: findingsPrecheckSchema.optional(),
  photo_quality: z.array(photoQualityImageSchema),
});
export type GradeFindings = z.infer<typeof gradeFindingsSchema>;

export function parseGradeFindings(input: unknown): GradeFindings {
  return gradeFindingsSchema.parse(input);
}

function formatPercent(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function ratioFromLargerPercent(percent: number): string {
  const larger = Math.round(percent * 10) / 10;
  const smaller = Math.round((100 - larger) * 10) / 10;
  return `${formatPercent(larger)}/${formatPercent(smaller)}`;
}

/** Larger-side share, kept to one decimal so 55.4 does not pass a 55 limit. */
export function largerPercent(a: number, b: number): number {
  const total = a + b;
  if (!(total > 0)) return 50;
  const rounded = Math.round((Math.max(a, b) / total) * 1000) / 10;
  return Math.min(100, Math.max(50, rounded));
}

export type AxisMeasurement = {
  larger_percent: number | null;
  ratio: string | null;
  left_or_top?: number;
  right_or_bottom?: number;
  confidence: number;
};

export function axisFromBorders(a: number, b: number, confidence: number): AxisMeasurement {
  const percent = largerPercent(a, b);
  return {
    larger_percent: percent,
    ratio: ratioFromLargerPercent(percent),
    left_or_top: a,
    right_or_bottom: b,
    confidence,
  };
}

export function axisFindingFromBorders(
  a: number,
  b: number,
  confidence: number,
  uncertainty_points: number,
): AxisFinding {
  return {
    value: largerPercent(a, b),
    confidence,
    uncertainty_points,
  };
}

const GRADE_LIKE_KEY =
  /^(grade|grades|psa|sgc|cgc|predicted_grade|overall_grade|numeric_grade|grade_range|most_likely|subgrade|subgrades)$/i;
const GRADE_LIKE_VALUE = /\b(?:PSA|SGC|CGC|BGS)\s*-?\s*(?:10|9\.5|9|8\.5|8)\b/i;

export function collectGradeLikePaths(value: unknown, path = "$"): string[] {
  const hits: string[] = [];
  if (value == null) return hits;
  if (typeof value === "string" && GRADE_LIKE_VALUE.test(value)) {
    hits.push(path);
  }
  if (Array.isArray(value)) {
    value.forEach((item, i) => hits.push(...collectGradeLikePaths(item, `${path}[${i}]`)));
    return hits;
  }
  if (typeof value === "object") {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (GRADE_LIKE_KEY.test(key)) hits.push(`${path}.${key}`);
      hits.push(...collectGradeLikePaths(child, `${path}.${key}`));
    }
  }
  return hits;
}

export function hasGradeLikeOutput(value: unknown): boolean {
  return collectGradeLikePaths(value).length > 0;
}

export function enumOrdinal(list: readonly string[], value: string): number {
  const idx = list.indexOf(value);
  return idx < 0 ? list.length + 1 : idx;
}

export function findingsEnums(rules: GradeRulesFile = GRADE_RULES) {
  return {
    severity: rules.severity_order,
    corners: rules.findings_schema.corners.types,
    edges: rules.findings_schema.edges.types,
    surface: rules.findings_schema.surface.types,
  };
}

export function passingPhoto(face: "front" | "back"): PhotoQualityImage {
  return {
    face,
    card_long_side_px: 2400,
    native_px_per_mm: 27,
    blur_laplacian_var: 220,
    corner_blur_laplacian_var_min: 150,
    glare_fraction: 0.002,
    glare_in_corner_or_border: false,
    quad_detected: true,
    quad_fit_residual_px: 0.8,
    max_corner_angle_dev_deg: 2.0,
    rectified_aspect_error_pct: 0.4,
    frame_margin_pct: 5.0,
    occlusion: false,
  };
}

export function defaultFindings(
  overrides: Partial<GradeFindings> = {},
  confidence = 0.95,
): GradeFindings {
  const ax = (value: number): AxisFinding => ({
    value,
    confidence,
    uncertainty_points: 0.3,
  });
  return {
    centering: {
      front_lr: ax(50.3),
      front_tb: ax(50.1),
      back_lr: ax(50.4),
      back_tb: ax(50.2),
    },
    corners: (["top_left", "top_right", "bottom_left", "bottom_right"] as const).map((position) => ({
      position,
      severity: "none",
      type: "none",
      confidence,
    })),
    edges: (["top", "bottom", "left", "right"] as const).map((position) => ({
      position,
      severity: "none",
      type: "none",
      confidence,
    })),
    surface: [],
    surface_scan_confidence: { front: confidence, back: confidence },
    cut: { diamond_cut: "none", confidence },
    flags: {
      holder_present: false,
      multiple_cards_or_slab: false,
      card_category: "sports",
      alteration_suspected: { value: false, confidence },
    },
    is_trading_card: { value: true, confidence: 0.95 },
    precheck: structuredClone(PASSING_PRECHECK),
    photo_quality: [passingPhoto("front"), passingPhoto("back")],
    ...overrides,
  };
}

/** Real-card default used by fixtures and goldens. */
export const CONFIRMED_TRADING_CARD = { value: true as const, confidence: 0.95 };
