/**
 * Port of grading-eval/rules/rules_engine.py. Behaviour is pinned by
 * test_grade_rules.py (Python) and engine.test.ts (this file).
 * The language model never chooses a grade; this function does, deterministically.
 */
import { CANNOT_GRADE_USER_MESSAGE, GRADE_SCHEMA_VERSION, RUBRIC_DISCLAIMER } from "../constants";
import type { GraderId } from "../graders/ids";
import { companyGrade, type CompanyGradeTier } from "../graders/scales";
import {
  parseGradeEstimate,
  type GradeEstimate,
  type LimitingAttribute,
} from "../grading-schema";
import {
  GRADE_RULES,
  cvPrechecks,
  isConfirmedTradingCard,
  retakeRule,
  retakeFallbackUserMessage,
  retakeUserMessage,
  type GradeRulesFile,
  type GradeStep,
  type RetakeMessageHints,
  type RulesGraderId,
} from "./grade-rules";
import { firstFailingReason, isCvPrecheckReason } from "./cv-prechecks";
import type { GradeFindings } from "./findings";

export type AttributeName = "centering" | "corners" | "edges" | "surface" | "cut";
const ATTRS: AttributeName[] = ["centering", "corners", "edges", "surface", "cut"];

export type EngineStatus = "graded" | "retake" | "cannot_grade";
/** Stub/preview scores are never `graded` — that status is reserved for the rules engine. */
export type PredictionEngineStatus = EngineStatus | "stub";

export type CompanyPrediction = {
  grader: GraderId;
  engine_status: PredictionEngineStatus;
  low?: number;
  high?: number;
  confidence?: number;
  confidence_label?: "high" | "medium" | "low";
  label?: string;
  label_low?: string;
  label_high?: string;
  point_grade?: number;
  tier_low?: CompanyGradeTier;
  tier_high?: CompanyGradeTier;
  limiting_attribute: LimitingAttribute;
  limiting_factors: string[];
  status: "published" | "assumption" | "mixed";
  reasons?: string[];
  qualifiers?: string[];
  caps?: Record<string, number>;
  binding?: string[];
  validated?: boolean;
};

export type EngineRetake = {
  required: boolean;
  reasons: string[];
};

export type EngineGradeResult = {
  grader: RulesGraderId;
  disclaimer: string;
  validated: boolean;
  status: EngineStatus;
  reasons?: string[];
  grade?: number;
  label?: string;
  qualifiers?: string[];
  range?: { low: number; high: number; confidence?: number; confidence_label?: string };
  caps?: Record<string, number>;
  cap_indexes?: Partial<Record<AttributeName, number>>;
  binding?: string[];
  binding_status?: string[];
  notes?: string[];
};

export type AttributeCaps = Record<"centering" | "corners" | "edges" | "surface", number | undefined>;

export type EngineResult = {
  selected_grader: GraderId;
  retake: EngineRetake;
  cannot_grade: boolean;
  /** Only the chosen company. Old stored estimates may still have three keys. */
  predictions: Partial<Record<GraderId, CompanyPrediction>>;
  raw: Partial<Record<RulesGraderId, EngineGradeResult>>;
  centering: {
    front_lr: string | null;
    front_tb: string | null;
    front_worse: string | null;
    back_lr: string | null;
    back_tb: string | null;
    back_worse: string | null;
    measurable: boolean;
    notes: string;
  };
  attributeCaps: Partial<Record<GraderId, AttributeCaps>>;
};

type Limit = { max_severity: string; max_counts: Record<string, number> };
type Normalized = {
  centering: { front: number | null; back: number | null };
  centering_uncertainty: number;
  design_borderless: boolean;
  card_category: string;
  cut: string | null;
  corners: GradeFindings["corners"];
  edges: GradeFindings["edges"];
  surface: GradeFindings["surface"];
};

function borderlessFlag(findings: GradeFindings): { value: boolean; confidence: number } {
  const d = findings.centering?.design_borderless;
  return { value: Boolean(d?.value), confidence: Number(d?.confidence || 0) };
}

type GraderBlock = GradeRulesFile["graders"]["psa"];

function dumps(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(dumps).join(", ")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}: ${dumps(obj[k])}`).join(", ")}}`;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

/** Photo-quality retakes that are fully determined by CV (no Gemini). Hybrid skips the vision call. */
export const CHEAP_CV_RETAKE_IDS = ["resolution", "native_density", "occlusion"] as const;
export type CheapCvRetakeId = (typeof CHEAP_CV_RETAKE_IDS)[number];

/**
 * Same formulas as {@link RulesEngine.retakeReasons} for resolution / native_density / occlusion.
 * Hybrid runs these in the precheck stage so a doomed scan never calls Gemini.
 */
export function cheapCvRetakeReasons(
  photos: GradeFindings["photo_quality"] | undefined,
  rules: GradeRulesFile = GRADE_RULES,
): string[] {
  const R: Record<string, number | boolean | null> = {};
  for (const x of rules.retake_rules) R[x.id] = x.threshold;
  const out: string[] = [];
  for (const p of photos ?? []) {
    // Round to whole pixels first: a true 1200 px card measures 1199.6-1199.99 after warping.
    if (Math.round(p.card_long_side_px) < Number(R.resolution)) out.push("resolution");
    if (p.native_px_per_mm < Number(R.native_density)) out.push("native_density");
    if (p.occlusion) out.push("occlusion");
  }
  return [...new Set(out)].sort();
}

export class RulesEngine {
  readonly r: GradeRulesFile;
  readonly sev: string[];
  readonly cutOrder: string[];
  readonly certain: number;
  readonly approxTol: number;
  readonly measTol: number;
  readonly floor: number;

  constructor(rules: GradeRulesFile = GRADE_RULES) {
    this.r = rules;
    this.sev = rules.severity_order;
    this.cutOrder = rules.diamond_cut_order;
    const a = rules.algorithm.range;
    this.certain = a.certain_confidence;
    this.approxTol = a.approx_tolerance_points;
    this.measTol = a.measurement_tolerance_points;
    const floor = rules.retake_rules.find((x) => x.id === "finding_confidence")?.threshold;
    if (typeof floor !== "number") throw new Error("finding_confidence threshold missing");
    this.floor = floor;
  }

  si(s: string): number {
    const idx = this.sev.indexOf(s);
    return idx < 0 ? this.sev.length + 1 : idx;
  }

  private limitOk(limit: Limit, items: Array<[string, number]>): boolean {
    const mx = this.si(limit.max_severity);
    if (items.some(([s]) => this.si(s) > mx)) return false;
    for (const [k, n] of Object.entries(limit.max_counts)) {
      const sum = items.filter(([s]) => this.si(s) >= this.si(k)).reduce((acc, [, w]) => acc + w, 0);
      if (sum > n) return false;
    }
    return true;
  }

  centeringOk(
    block: GradeStep["centering"],
    f: Normalized["centering"],
    cardCategory: string,
    optimistic = false,
  ): boolean {
    const b =
      cardCategory === "tcg" && block.tcg
        ? block.tcg
        : { front_max: block.front_max, back_max: block.back_max };
    for (const [face, key] of [
      ["front", "front_max"],
      ["back", "back_max"],
    ] as const) {
      let lim = b[key];
      if (lim == null) continue;
      if (lim === 50) lim += this.measTol;
      if (optimistic && block.approximately) lim += this.approxTol;
      const value = f[face];
      if (value == null) throw new Error("unmeasured centering axis");
      if (value > lim) return false;
    }
    return true;
  }

  ceOk(
    block: Limit,
    items: Array<{ type: string; severity: string }>,
    forbidden: string[] | undefined,
  ): boolean {
    if (items.some((i) => (forbidden ?? []).includes(i.type))) return false;
    return this.limitOk(
      block,
      items.map((i) => [i.severity, 1]),
    );
  }

  surfaceOk(
    block: GradeStep["surface"],
    items: GradeFindings["surface"],
    ignore: string[],
  ): boolean {
    const groups = new Map<string, { lim: Limit; its: Array<[string, number]> }>();
    const keyed: Array<[GradeFindings["surface"][number], string]> = [];
    for (const i of items) {
      if (ignore.includes(i.type)) continue;
      const k = `${i.type}@${i.face}`;
      const rk = k in block.rules ? k : i.type in block.rules ? i.type : null;
      const lim = (rk ? block.rules[rk] : block.default) as Limit;
      const key = dumps([rk, lim]);
      const entry = groups.get(key) ?? { lim, its: [] };
      entry.its.push([i.severity, i.count ?? 1]);
      groups.set(key, entry);
      keyed.push([i, k]);
    }
    if (![...groups.values()].every((g) => this.limitOk(g.lim, g.its))) return false;
    for (const g of block.groups) {
      const sel = keyed.filter(
        ([i, k]) =>
          (g.types.includes(k) || g.types.includes(i.type)) &&
          this.si(i.severity) >= this.si(g.min_severity),
      );
      if ("max_items" in g && g.max_items != null) {
        const sum = sel.reduce((acc, [i]) => acc + (i.count ?? 1), 0);
        if (sum > g.max_items) return false;
      }
      if ("max_types" in g && g.max_types != null) {
        const kinds = new Set(
          sel.map(([i, k]) => g.types.find((t) => t === k || t === i.type) ?? i.type),
        );
        if (kinds.size > g.max_types) return false;
      }
    }
    return true;
  }

  cutOk(step: GradeStep, cut: string | null): boolean {
    if (!("cut" in step) || step.cut == null || cut == null) return true;
    return this.cutOrder.indexOf(cut) <= this.cutOrder.indexOf(step.cut.max);
  }

  attrPass(g: GraderBlock, step: GradeStep, F: Normalized, attr: AttributeName, optimistic = false): boolean {
    if (attr === "centering") {
      if (F.design_borderless) {
        throw new Error("centering was excluded from the cap; attr_pass(centering) must not be called");
      }
      return this.centeringOk(step.centering, F.centering, F.card_category, optimistic);
    }
    if (attr === "corners") return this.ceOk(step.corners, F.corners, step.forbidden_corner_types);
    if (attr === "edges") return this.ceOk(step.edges, F.edges, step.forbidden_edge_types);
    if (attr === "surface") return this.surfaceOk(step.surface, F.surface, g.ignore_surface_types ?? []);
    if (attr === "cut") return this.cutOk(step, F.cut);
    return false;
  }

  /** Centering is omitted when not measurable so a filled 50/50 cannot inflate the cap. */
  private attrs(F: Normalized): AttributeName[] {
    return F.design_borderless ? ATTRS.filter((a) => a !== "centering") : [...ATTRS];
  }

  private gradePoint(g: GraderBlock, F: Normalized, optimistic = false) {
    const steps = g.steps;
    const attrs = this.attrs(F);
    const caps: Partial<Record<AttributeName, number>> = {};
    for (const a of attrs) {
      const found = steps.findIndex((s) => this.attrPass(g, s, F, a, optimistic));
      caps[a] = found >= 0 ? found : steps.length - 1;
    }
    const worst = Math.max(...attrs.map((a) => caps[a]!));
    let idx = steps.length - 1;
    for (let i = worst; i < steps.length; i++) {
      if (attrs.every((a) => this.attrPass(g, steps[i]!, F, a, optimistic))) {
        idx = i;
        break;
      }
    }
    const base = steps[idx]!;
    const quals: string[] = [];
    for (const q of g.qualifiers) {
      const t = q.trigger as { surface_type?: string; min_severity?: string; cut_at_least?: string };
      if (
        t.surface_type &&
        F.surface.some(
          (i) => i.type === t.surface_type && this.si(i.severity) >= this.si(t.min_severity ?? "none"),
        )
      ) {
        quals.push(q.code);
      }
      if (t.cut_at_least && F.cut && this.cutOrder.indexOf(F.cut) >= this.cutOrder.indexOf(t.cut_at_least)) {
        quals.push(q.code);
      }
    }
    let grade = base.grade;
    let label = base.label;
    const hg = g.half_grades;
    if (hg.mode === "rule" && quals.length === 0 && (hg.eligible_base_grades ?? []).includes(grade)) {
      const up = steps.find((s) => s.grade === grade + 1);
      const c = base.centering;
      const m = hg.rule?.centering_margin_points ?? 0;
      const centOk =
        F.design_borderless !== true &&
        (c.front_max == null ||
          (F.centering.front != null && F.centering.front <= c.front_max - m)) &&
        (c.back_max == null ||
          (F.centering.back != null && F.centering.back <= c.back_max - m));
      if (up && centOk) {
        const fails = ATTRS.filter((a) => a !== "centering" && !this.attrPass(g, up, F, a, optimistic));
        if (fails.length === 1) {
          grade = grade + 0.5;
          label = `${base.label} +0.5`;
        }
      }
    }
    const binding = attrs.filter((a) => caps[a] === worst);
    const bindingStatus = [
      ...new Set(
        binding
          .filter((a) => a in steps[caps[a]!]!)
          .map((a) => this.blockStatus(steps[caps[a]!]!, a, F))
          .filter((s): s is string => Boolean(s)),
      ),
    ].sort();
    return {
      grade,
      label,
      step_index: idx,
      qualifiers: quals,
      caps: Object.fromEntries(attrs.map((a) => [a, steps[caps[a]!]!.grade])) as Record<string, number>,
      cap_indexes: { ...caps },
      binding,
      binding_status: bindingStatus,
      notes: F.design_borderless ? ["centering not measurable"] : [],
    };
  }

  /** Status of the block that actually decided the cap. TCG uses centering.tcg when present. */
  private blockStatus(step: GradeStep, attr: AttributeName, F: Normalized): string | undefined {
    if (attr === "cut") return step.cut?.status;
    const block = step[attr] as { status?: string; tcg?: { status?: string } };
    if (attr === "centering" && F.card_category === "tcg" && block.tcg) return block.tcg.status;
    return block.status;
  }

  private shift(F: Normalized, direction: number): Normalized {
    const G = clone(F);
    for (const key of ["corners", "edges", "surface"] as const) {
      for (const i of G[key]) {
        if (i.confidence < this.certain) {
          const j = Math.max(0, Math.min(this.sev.length - 1, this.si(i.severity) + direction));
          i.severity = this.sev[j]!;
        }
      }
    }
    for (const face of ["front", "back"] as const) {
      if (F.design_borderless || F.centering[face] == null) {
        G.centering[face] = F.centering[face];
      } else {
        G.centering[face] = F.centering[face]! + direction * F.centering_uncertainty;
      }
    }
    return G;
  }

  normalize(findings: GradeFindings): Normalized {
    const c = findings.centering;
    const { value, confidence } = borderlessFlag(findings);
    const F: Normalized = {
      centering: { front: null, back: null },
      centering_uncertainty: 0,
      design_borderless: value && confidence >= 0.9,
      card_category: findings.flags.card_category ?? "sports",
      cut: findings.cut?.diamond_cut ?? null,
      corners: clone(findings.corners),
      edges: clone(findings.edges),
      surface: clone(findings.surface),
    };
    if (F.design_borderless) {
      // Ignore any measured ratio so a filled 50/50 cannot inflate the grade.
      F.centering = { front: null, back: null };
      F.centering_uncertainty = 0;
      return F;
    }
    const axisVal = (axis: { value: number | null } | undefined, name: string): number => {
      if (axis?.value == null) throw new Error(`unmeasured ${name}`);
      return axis.value;
    };
    F.centering = {
      front: Math.max(axisVal(c.front_lr, "front_lr"), axisVal(c.front_tb, "front_tb")),
      back: Math.max(axisVal(c.back_lr, "back_lr"), axisVal(c.back_tb, "back_tb")),
    };
    F.centering_uncertainty = Math.max(
      c.front_lr.uncertainty_points,
      c.front_tb.uncertainty_points,
      c.back_lr.uncertainty_points,
      c.back_tb.uncertainty_points,
    );
    return F;
  }

  retakeReasons(findings: GradeFindings): string[] {
    const R: Record<string, number | boolean | null> = {};
    for (const x of this.r.retake_rules) R[x.id] = x.threshold;
    const out: string[] = [];
    // 1. CV pre-checks first, before Gemini / is_trading_card / photo-quality.
    const preReason = firstFailingReason(findings.precheck, {
      cv_prechecks: cvPrechecks(this.r),
    });
    if (preReason) return [preReason];
    // 2. is_trading_card gate, then photo-quality, borderless, and centering.
    if (!isConfirmedTradingCard(findings, this.r)) {
      return ["not_a_card"];
    }
    const imgs: Record<string, GradeFindings["photo_quality"][number]> = {};
    for (const p of findings.photo_quality ?? []) imgs[p.face] = p;
    if (new Set(Object.keys(imgs)).size !== 2 || !imgs.front || !imgs.back) {
      return ["missing_face"];
    }
    const fl = findings.flags ?? {
      holder_present: false,
      multiple_cards_or_slab: false,
      card_category: "sports" as const,
    };
    if (fl.holder_present) out.push("holder");
    if (fl.multiple_cards_or_slab) out.push("multi");
    for (const p of Object.values(imgs)) {
      // Round to whole pixels first: a true 1200 px card measures 1199.6-1199.99 after warping (sub-pixel noise).
      if (Math.round(p.card_long_side_px) < Number(R.resolution)) out.push("resolution");
      if (p.native_px_per_mm < Number(R.native_density)) out.push("native_density");
      if (p.blur_laplacian_var < Number(R.blur_global)) out.push("blur_global");
      if (p.corner_blur_laplacian_var_min < Number(R.blur_corner)) out.push("blur_corner");
      if (p.glare_fraction > Number(R.glare_global)) out.push("glare_global");
      if (p.glare_in_corner_or_border) out.push("glare_critical");
      if (!p.quad_detected || p.quad_fit_residual_px > Number(R.quad)) out.push("quad");
      if (p.max_corner_angle_dev_deg > Number(R.skew)) out.push("skew");
      if (p.rectified_aspect_error_pct > Number(R.aspect)) out.push("aspect");
      if (p.frame_margin_pct < Number(R.framing)) out.push("framing");
      if (p.occlusion) out.push("occlusion");
    }
    const c = findings.centering ?? {};
    const { value: flag, confidence: flagConf } = borderlessFlag(findings);
    if (flag && flagConf < 0.9) out.push("centering_confidence");
    const axes = [c.front_lr, c.front_tb, c.back_lr, c.back_tb];
    const skipCentering = flag && flagConf >= 0.9;
    const axesMissing = !skipCentering && axes.some((a) => a == null || a.value == null);
    if (
      axesMissing ||
      (findings.corners?.length ?? 0) !== 4 ||
      (findings.edges?.length ?? 0) !== 4 ||
      new Set(Object.keys(findings.surface_scan_confidence ?? {})).size !== 2 ||
      findings.flags?.alteration_suspected == null
    ) {
      return [...new Set([...out, "missing_finding"])].sort();
    }
    if (!skipCentering) {
      if (axes.some((a) => a!.confidence < Number(R.centering_confidence))) out.push("centering_confidence");
      if (axes.some((a) => a!.uncertainty_points > Number(R.centering_uncertainty))) {
        out.push("centering_uncertainty");
      }
    }
    const confs: number[] = [];
    for (const k of ["corners", "edges", "surface"] as const) {
      for (const i of findings[k]) confs.push(i.confidence);
    }
    confs.push(...Object.values(findings.surface_scan_confidence));
    if (findings.cut) confs.push(findings.cut.confidence);
    if (findings.flags?.alteration_suspected) confs.push(findings.flags.alteration_suspected.confidence);
    if (confs.some((x) => x < Number(R.finding_confidence))) out.push("finding_confidence");
    return [...new Set(out)].sort();
  }

  grade(grader: RulesGraderId, findings: GradeFindings, validatedN = 0): EngineGradeResult {
    const g = this.r.graders[grader];
    const reasons = this.retakeReasons(findings);
    const baseOut: EngineGradeResult = {
      grader,
      disclaimer: this.r.disclaimer,
      validated: validatedN >= 30,
      status: "retake",
    };
    if (reasons.length) {
      return { ...baseOut, status: "retake", reasons };
    }
    if (findings.cut == null && g.steps.some((s) => s.cut)) {
      return { ...baseOut, status: "retake", reasons: ["missing_finding"] };
    }
    const alt = findings.flags?.alteration_suspected;
    if (alt?.value && alt.confidence >= 0.8) {
      return { ...baseOut, status: "cannot_grade", reasons: ["alteration_suspected"] };
    }
    const F = this.normalize(findings);
    const point = this.gradePoint(g, F);
    const hi = this.gradePoint(g, this.shift(F, -1), true);
    const lo = this.gradePoint(g, this.shift(F, 1));
    const low = Math.min(lo.grade, point.grade);
    const high = Math.max(hi.grade, point.grade);
    const rt = this.r.retake_rules.find((x) => x.id === "range_too_wide")?.threshold;
    if (typeof rt === "number" && high - low > rt) {
      return { ...baseOut, status: "retake", reasons: ["range_too_wide"], range: { low, high } };
    }
    const c = findings.centering;
    const confs: number[] = [];
    for (const k of ["corners", "edges", "surface"] as const) {
      for (const i of findings[k]) confs.push(i.confidence);
    }
    confs.push(...Object.values(findings.surface_scan_confidence));
    if (F.design_borderless) {
      confs.push(c.design_borderless?.confidence || 0);
    } else {
      confs.push(c.front_lr.confidence, c.front_tb.confidence, c.back_lr.confidence, c.back_tb.confidence);
    }
    if (findings.is_trading_card?.confidence != null) {
      confs.push(findings.is_trading_card.confidence);
    }
    let conf = Math.min(...confs);
    if (low !== high) conf *= 0.85;
    if (point.binding_status.includes("assumption") || F.design_borderless) conf *= 0.9;
    conf = Math.round(conf * 1000) / 1000;
    let lab: "high" | "medium" | "low" = conf >= 0.85 ? "high" : conf >= 0.7 ? "medium" : "low";
    if (validatedN < 30 && lab === "high") lab = "medium";
    return {
      ...baseOut,
      status: "graded",
      grade: point.grade,
      label: point.label,
      qualifiers: point.qualifiers,
      range: { low, high, confidence: conf, confidence_label: lab },
      caps: point.caps,
      cap_indexes: point.cap_indexes,
      binding: point.binding,
      binding_status: point.binding_status,
      ...(point.notes.length ? { notes: point.notes } : {}),
    };
  }
}

export const RULES_ENGINE = new RulesEngine(GRADE_RULES);

export function toCompany(id: RulesGraderId): GraderId {
  if (id === "psa") return "PSA";
  if (id === "cgc") return "CGC";
  if (id === "sgc") return "SGC";
  throw new Error(`Unknown rules grader: ${String(id)}`);
}

export function rulesIdFor(grader: GraderId): RulesGraderId {
  if (grader === "PSA") return "psa";
  if (grader === "CGC") return "cgc";
  if (grader === "SGC") return "sgc";
  throw new Error(`Unknown grader: ${String(grader)}`);
}

function ratio(value: number | null | undefined): string | null {
  if (value == null) return null;
  const larger = Math.round(value * 10) / 10;
  const smaller = Math.round((100 - larger) * 10) / 10;
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
  return `${fmt(larger)}/${fmt(smaller)}`;
}

function axisMeasured(axis?: { value: number | null } | null): boolean {
  return axis?.value != null;
}

function worseAxis(
  a?: { value: number | null } | null,
  b?: { value: number | null } | null,
): number | null {
  if (a?.value == null || b?.value == null) return null;
  return Math.max(a.value, b.value);
}

function stepForCap(raw: EngineGradeResult, attr: string, rules: GradeRulesFile): GradeStep | undefined {
  const g = rules.graders[raw.grader];
  const idx = raw.cap_indexes?.[attr as AttributeName];
  if (idx != null) return g.steps[idx];
  const cap = raw.caps?.[attr];
  return g.steps.find((s) => s.grade === cap);
}

function limitingFactors(grader: GraderId, raw: EngineGradeResult, rules: GradeRulesFile): string[] {
  const reasons: string[] = [];
  if (raw.status === "retake") {
    for (const id of raw.reasons ?? []) {
      const rule = retakeRule(rules, id);
      reasons.push(rule ? `${id}: ${rule.reason}` : id);
    }
    return reasons;
  }
  if (raw.status === "cannot_grade") {
    return raw.reasons ?? ["alteration_suspected"];
  }
  for (const attr of raw.binding ?? []) {
    const cap = raw.caps?.[attr];
    const step = stepForCap(raw, attr, rules);
    const block = step
      ? ((step as unknown as Record<string, { status?: string; interpretation?: boolean; basis_quote?: string }>)[
          attr === "cut" ? "cut" : attr
        ] ?? null)
      : null;
    const interp = block?.interpretation ? "assumption" : block?.status ?? "published";
    const quote = block?.basis_quote ? ` — “${block.basis_quote}”` : "";
    reasons.push(
      `${grader} ${attr} caps at ${cap} (${interp}${block?.interpretation ? ", interpretation:true" : ""})${quote}`,
    );
  }
  return reasons;
}

function toPrediction(raw: EngineGradeResult, rules: GradeRulesFile): CompanyPrediction {
  const grader = toCompany(raw.grader);
  const factors = limitingFactors(grader, raw, rules);
  if (raw.status !== "graded" || raw.range == null || raw.grade == null) {
    return {
      grader,
      engine_status: raw.status,
      limiting_attribute: raw.status === "cannot_grade" ? "unknown" : "photo_quality",
      limiting_factors: factors,
      status: "assumption",
      reasons: raw.reasons,
      validated: raw.validated,
    };
  }
  const statuses = (raw.binding_status ?? []).filter(Boolean);
  const status: CompanyPrediction["status"] = statuses.every((s) => s === "published")
    ? "published"
    : statuses.every((s) => s === "assumption")
      ? "assumption"
      : "mixed";
  const low = raw.range.low;
  const high = raw.range.high;
  const lowTier: CompanyGradeTier = /pristine/i.test(raw.label ?? "") ? "pristine" : "standard";
  const highTier = lowTier;
  const lowCompany = companyGrade(grader, low, lowTier);
  const highCompany = companyGrade(grader, high, highTier);
  const binding = raw.binding ?? [];
  const limiting_attribute: LimitingAttribute =
    binding.length > 1
      ? "multiple"
      : binding[0] === "cut"
        ? "unknown"
        : ((binding[0] as LimitingAttribute | undefined) ?? "unknown");
  return {
    grader,
    engine_status: "graded",
    low,
    high,
    ...(raw.range.confidence != null
      ? { confidence: Math.min(0.99, raw.range.confidence) }
      : {}),
    confidence_label: (raw.range.confidence_label as CompanyPrediction["confidence_label"]) ?? "medium",
    label: raw.label,
    label_low: lowCompany.label,
    label_high: highCompany.label,
    point_grade: raw.grade,
    tier_low: lowTier,
    tier_high: highTier,
    limiting_attribute,
    limiting_factors: factors,
    status,
    qualifiers: raw.qualifiers,
    caps: raw.caps,
    binding,
    validated: raw.validated,
  };
}

export function evaluateFindings(
  findings: GradeFindings,
  rules: GradeRulesFile = GRADE_RULES,
  extraRetakeReasons: string[] = [],
  selected: GraderId,
): EngineResult {
  const engine = rules === GRADE_RULES ? RULES_ENGINE : new RulesEngine(rules);
  const selectedKey = rulesIdFor(selected);
  let graded = engine.grade(selectedKey, findings);
  if (extraRetakeReasons.length) {
    graded = {
      ...graded,
      status: "retake",
      reasons: [...new Set([...(graded.reasons ?? []), ...extraRetakeReasons])].sort(),
      grade: undefined,
      label: undefined,
      range: undefined,
    };
  }
  const photoReasons = engine.retakeReasons(findings);
  const cannot = graded.status === "cannot_grade";
  const selectedRetake = graded.status === "retake";
  const anyRetake = photoReasons.length > 0 || extraRetakeReasons.length > 0 || selectedRetake;
  const reasons = [
    ...new Set([...photoReasons, ...extraRetakeReasons, ...(graded.reasons ?? [])]),
  ];
  const c = findings.centering;
  const { value: borderlessValue, confidence: borderlessConf } = borderlessFlag(findings);
  const skipCentering = borderlessValue && borderlessConf >= 0.9;
  const frontMeasured = axisMeasured(c?.front_lr) && axisMeasured(c?.front_tb);
  const backMeasured = axisMeasured(c?.back_lr) && axisMeasured(c?.back_tb);
  const unmeasured = [
    frontMeasured ? null : "Front not measured",
    backMeasured ? null : "Back not measured",
  ].filter((s): s is string => Boolean(s));
  const centeringNotes = anyRetake
    ? [`Retake: ${reasons.join("; ")}`, ...unmeasured].join(". ") + (unmeasured.length ? "." : "")
    : cannot
      ? CANNOT_GRADE_USER_MESSAGE
      : skipCentering
        ? "centering not measurable"
        : [
            frontMeasured
              ? `Front worse-axis ${ratio(worseAxis(c.front_lr, c.front_tb))}`
              : "Front not measured",
            backMeasured
              ? `back worse-axis ${ratio(worseAxis(c.back_lr, c.back_tb))}`
              : "back not measured",
          ].join("; ") + ".";
  return {
    selected_grader: selected,
    retake: { required: anyRetake, reasons },
    cannot_grade: cannot,
    predictions: { [selected]: toPrediction(graded, rules) },
    raw: { [selectedKey]: graded },
    attributeCaps: {
      [selected]: {
        centering: graded.caps?.centering,
        corners: graded.caps?.corners,
        edges: graded.caps?.edges,
        surface: graded.caps?.surface,
      },
    },
    centering: {
      front_lr: skipCentering ? null : ratio(c?.front_lr?.value),
      front_tb: skipCentering ? null : ratio(c?.front_tb?.value),
      front_worse: skipCentering ? null : ratio(worseAxis(c?.front_lr, c?.front_tb)),
      back_lr: skipCentering ? null : ratio(c?.back_lr?.value),
      back_tb: skipCentering ? null : ratio(c?.back_tb?.value),
      back_worse: skipCentering ? null : ratio(worseAxis(c?.back_lr, c?.back_tb)),
      measurable: skipCentering ? false : frontMeasured && backMeasured,
      notes: centeringNotes,
    },
  };
}

function minConf(values: number[]): number | undefined {
  if (!values.length) return undefined;
  return Math.min(...values, 0.99);
}

function companySubgrade(
  score: number | undefined,
  evidence: string,
  confidence: number | undefined,
): {
  score: number;
  low: number;
  high: number;
  confidence: number;
  evidence: string;
} | undefined {
  if (score == null || confidence == null) return undefined;
  const snapped = Math.min(10, Math.max(1, Math.round(score * 2) / 2));
  return {
    score: snapped,
    low: snapped,
    high: snapped,
    confidence: Math.min(0.99, confidence),
    evidence,
  };
}

function maxSideResidualPx(photo: GradeFindings["photo_quality"][number]): number | undefined {
  const sides = photo.outline_fit_residual_px;
  if (!sides) return undefined;
  return Math.max(sides.top, sides.right, sides.bottom, sides.left);
}

/** Message hints from CV numbers already on the findings. Does not change retake reasons. */
export function retakeMessageHintsFromFindings(findings: GradeFindings): RetakeMessageHints {
  const photos = findings.photo_quality ?? [];
  const holder = findings.precheck?.holder_plastic.signal_count;
  const quad = photos.length ? Math.max(...photos.map((p) => p.quad_fit_residual_px)) : undefined;
  const sides = photos.map(maxSideResidualPx).filter((n): n is number => n != null);
  const hints: RetakeMessageHints = {};
  if (typeof holder === "number" && Number.isFinite(holder)) hints.holder_signal_count = holder;
  if (quad != null && Number.isFinite(quad)) hints.quad_fit_residual_px = quad;
  if (sides.length) hints.max_side_residual_px = Math.max(...sides);
  return hints;
}

export function estimateFromEngine(input: {
  findings: GradeFindings;
  result: EngineResult;
  grader: GraderId;
  cardName: string;
  cardCategory: string | null;
}): GradeEstimate {
  const { findings, result, grader } = input;
  const pred = result.predictions[grader];
  const caps = result.attributeCaps[grader];
  const raw = result.raw[rulesIdFor(grader)];
  if (!pred || !caps || !raw) {
    throw new Error(`rules engine missing ${grader} prediction`);
  }

  const checks: GradeEstimate["photo_quality"]["checks"] = [];
  const push = (
    name: GradeEstimate["photo_quality"]["checks"][number]["name"],
    status: "pass" | "degrade_confidence" | "reshoot_required",
    reason?: string,
  ) => {
    checks.push(reason ? { name, status, reason } : { name, status });
  };
  const reasons = result.retake.reasons;
  const has = (id: string) => reasons.includes(id) || reasons.some((r) => r.startsWith(`${id}:`) || r === id);
  const hints = retakeMessageHintsFromFindings(findings);
  push("blur", has("blur_global") || has("blur_corner") ? "reshoot_required" : "pass");
  push("glare", has("glare_global") || has("glare_critical") ? "reshoot_required" : "pass");
  push("angle", has("skew") || has("aspect") ? "reshoot_required" : "pass");
  push("crop", has("framing") || has("quad") || has("missing_face") ? "reshoot_required" : "pass");
  push("occlusion", has("occlusion") ? "reshoot_required" : "pass");
  push("holder", has("holder") ? "reshoot_required" : "pass");
  push(
    "missing_back",
    has("missing_face") ? "reshoot_required" : "pass",
    has("missing_face") ? "No back photo. A 10 cannot be predicted." : undefined,
  );
  push("resolution", has("resolution") || has("native_density") ? "reshoot_required" : "pass");
  push("lighting", has("finding_confidence") ? "degrade_confidence" : "pass");
  push("multiple_or_slab", has("multi") ? "reshoot_required" : "pass");
  push(
    "alteration_risk",
    result.cannot_grade ? "reshoot_required" : "pass",
    result.cannot_grade ? "Suspected alteration — cannot grade" : undefined,
  );

  const reshoot = result.retake.required;
  const missingBack = has("missing_face");
  const cannot = result.cannot_grade;
  const withholdNumbers = reshoot || cannot;
  const retakeCopy = retakeUserMessage(reasons, GRADE_RULES, retakeFallbackUserMessage(GRADE_RULES), hints);
  const selectedRange =
    !withholdNumbers && pred.engine_status === "graded" && pred.low != null && pred.high != null
      ? { low: pred.low, high: pred.high }
      : undefined;
  const conf =
    withholdNumbers || pred.confidence == null ? undefined : Math.min(0.99, pred.confidence);

  const centeringSub = withholdNumbers
    ? undefined
    : companySubgrade(caps.centering, result.centering.notes, findings.centering.front_lr.confidence);
  const cornersSub = withholdNumbers
    ? undefined
    : companySubgrade(
        caps.corners,
        pred.limiting_factors.find((r) => /corner/i.test(r)) ?? "Corners mapped through grade-rules.json.",
        minConf(findings.corners.map((c) => c.confidence)),
      );
  const edgesSub = withholdNumbers
    ? undefined
    : companySubgrade(
        caps.edges,
        pred.limiting_factors.find((r) => /edge/i.test(r)) ?? "Edges mapped through grade-rules.json.",
        minConf(findings.edges.map((e) => e.confidence)),
      );
  const surfaceSub = withholdNumbers
    ? undefined
    : companySubgrade(
        caps.surface,
        pred.limiting_factors.find((r) => /surface/i.test(r)) ?? "Surface mapped through grade-rules.json.",
        minConf([
          ...findings.surface.map((s) => s.confidence),
          findings.surface_scan_confidence.front,
          findings.surface_scan_confidence.back,
        ]),
      );
  const subgrades =
    centeringSub && cornersSub && edgesSub && surfaceSub
      ? { centering: centeringSub, corners: cornersSub, edges: edgesSub, surface: surfaceSub }
      : undefined;

  return parseGradeEstimate({
    schema_version: GRADE_SCHEMA_VERSION,
    disclaimer: RUBRIC_DISCLAIMER,
    card_identification: {
      category: input.cardCategory,
      notes: input.cardName,
    },
    photo_quality: {
      checks,
      summary: reshoot
        ? retakeCopy
        : cannot
          ? CANNOT_GRADE_USER_MESSAGE
          : `Measured findings mapped through grade-rules.json (${GRADE_RULES.schema_version}). Weakest attribute: ${pred.limiting_attribute}.`,
      holder_present: findings.flags.holder_present,
      missing_back: missingBack,
      ...(hints.holder_signal_count != null ? { holder_signal_count: hints.holder_signal_count } : {}),
      ...(hints.quad_fit_residual_px != null ? { quad_fit_residual_px: hints.quad_fit_residual_px } : {}),
      ...(hints.max_side_residual_px != null ? { max_side_residual_px: hints.max_side_residual_px } : {}),
      capture_guidance: reshoot
        ? reasons.includes("not_a_card") || reasons.some((id) => isCvPrecheckReason(id))
          ? [retakeCopy]
          : [
              "Plain contrasting background",
              "Card out of sleeve and top-loader",
              "Front and back, one card filling the frame",
              "Camera square to the card",
              "Even diffuse light, no flash bounce",
              "All four corners in frame",
              ...result.retake.reasons,
            ]
        : [],
    },
    centering_measurements: result.centering,
    ...(subgrades ? { subgrades } : {}),
    limiting_attribute: pred.limiting_attribute,
    ...(selectedRange
      ? {
          grade_range: { low: Math.min(selectedRange.low, selectedRange.high), high: selectedRange.high },
          most_likely: pred.point_grade ?? selectedRange.high,
        }
      : {}),
    ...(conf != null ? { confidence: conf } : {}),
    possible_qualifiers: (raw.qualifiers ?? []).flatMap((code) =>
      code === "MK" || code === "MC" || code === "OC" || code === "ST" || code === "PD" || code === "OF"
        ? [{ code, likelihood: "likely" as const, evidence: `${code} from rules engine` }]
        : [],
    ),
    ungradable_risk: {
      flagged: cannot,
      suspected: cannot ? ["unknown"] : [],
      evidence: cannot ? "Suspected alteration — cannot grade" : "",
    },
    reshoot_required: reshoot || missingBack,
    evidence_summary: pred.limiting_factors.join(" "),
    retake_reasons: result.retake.reasons,
    limiting_factors: pred.limiting_factors,
    company_predictions: result.predictions,
  });
}
