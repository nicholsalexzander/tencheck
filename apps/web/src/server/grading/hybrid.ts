import {
  DEFAULT_GEMINI_MODEL,
  GRADE_RULES,
  HYBRID_MODEL_VERSION,
  estimateFromEngine,
  evaluateFindings,
  retakeRule,
  type AxisFinding,
  type GradeFindings,
  type PhotoQualityImage,
} from "@tencheck/shared";
import { inspectCardImage, type CardVisionOk, type CardVisionResult, type RegionCrop } from "./cv/card-vision";
import {
  applyGeminiToFindings,
  estimateGeminiCostUsd,
  geminiFlagConfidences,
  requestGeminiFindings,
  type GeminiTransport,
} from "./gemini";
import { StubGradingProvider } from "./stub";
import {
  GradingUnavailableError,
  isDemoStubAllowed,
  type GradeInput,
  type GradeOutput,
  type GradingProvider,
} from "./provider";

export type HybridGradingOptions = {
  transport?: GeminiTransport;
  apiKey?: string;
  model?: string;
};

function axisFinding(axis: { larger_percent: number | null; confidence: number }, longSide: number): AxisFinding {
  if (axis.larger_percent == null) {
    return { value: null, confidence: 0, uncertainty_points: 99 };
  }
  return {
    value: axis.larger_percent,
    confidence: axis.confidence,
    uncertainty_points: Math.max(0.5, 100 / Math.max(longSide, 1)),
  };
}

export function findingsCategory(cat: string | null | undefined): "sports" | "non_sports" | "tcg" {
  const c = (cat ?? "").toLowerCase();
  if (c === "tcg" || c === "pokemon" || c.includes("pokémon") || c.includes("pokemon")) return "tcg";
  if (c === "non_sports" || c === "non-sports") return "non_sports";
  return "sports";
}

function emptyAxis(): AxisFinding {
  return { value: null, confidence: 0, uncertainty_points: 99 };
}

/** CV-only findings. Corners/edges/surface/cut/flags wait for Gemini; nothing is seeded as clean. */
export function findingsFromVision(
  front: CardVisionOk,
  back: CardVisionOk | null,
  cardCategory: string | null = null,
): GradeFindings {
  const long = Math.max(front.photo.card_long_side_px, back?.photo.card_long_side_px ?? 0);
  const photos: PhotoQualityImage[] = [front.photo];
  if (back) photos.push(back.photo);
  return {
    centering: {
      front_lr: axisFinding(front.centering.lr, long),
      front_tb: axisFinding(front.centering.tb, long),
      back_lr: back ? axisFinding(back.centering.lr, long) : emptyAxis(),
      back_tb: back ? axisFinding(back.centering.tb, long) : emptyAxis(),
    },
    corners: [],
    edges: [],
    surface: [],
    surface_scan_confidence: { front: 0, back: 0 },
    flags: {
      holder_present: false,
      multiple_cards_or_slab: false,
      card_category: findingsCategory(cardCategory),
      alteration_suspected: { value: false, confidence: 0 },
    },
    photo_quality: photos,
  };
}

function inspectSafe(buf: Buffer, face: "front" | "back"): CardVisionResult {
  try {
    return inspectCardImage(buf, face);
  } catch {
    return {
      ok: false,
      reason: retakeRule(GRADE_RULES, "quad")?.reason ?? "Card outline must be found to rectify and measure.",
      photo: {
        face,
        card_long_side_px: 0,
        native_px_per_mm: 0,
        blur_laplacian_var: 0,
        corner_blur_laplacian_var_min: 0,
        glare_fraction: 0,
        glare_in_corner_or_border: false,
        quad_detected: false,
        quad_fit_residual_px: 99,
        max_corner_angle_dev_deg: 0,
        rectified_aspect_error_pct: 99,
        frame_margin_pct: 0,
        occlusion: false,
      },
    };
  }
}

export class HybridGradingProvider implements GradingProvider {
  readonly id = "hybrid" as const;
  private readonly stub = new StubGradingProvider();

  constructor(private readonly opts: HybridGradingOptions = {}) {}

  async grade(input: GradeInput): Promise<GradeOutput> {
    const key = this.opts.apiKey ?? process.env.GEMINI_API_KEY?.trim();
    if (!key) {
      if (isDemoStubAllowed()) return this.stub.grade(input);
      throw new GradingUnavailableError();
    }

    const front = inspectSafe(input.front, "front");
    const back = input.back ? inspectSafe(input.back, "back") : null;
    const photos: PhotoQualityImage[] = [front.photo];
    if (back) photos.push(back.photo);

    if (!front.ok || !back || !back.ok) {
      const findings: GradeFindings = front.ok
        ? { ...findingsFromVision(front, back?.ok ? back : null, input.cardCategory), photo_quality: photos }
        : {
            centering: {
              front_lr: emptyAxis(),
              front_tb: emptyAxis(),
              back_lr: emptyAxis(),
              back_tb: emptyAxis(),
            },
            corners: [],
            edges: [],
            surface: [],
            surface_scan_confidence: { front: 0, back: 0 },
            flags: {
              holder_present: false,
              multiple_cards_or_slab: false,
              card_category: findingsCategory(input.cardCategory),
              alteration_suspected: { value: false, confidence: 0 },
            },
            photo_quality: photos,
          };
      return this.finish(input, findings, 0, 0);
    }

    const base = findingsFromVision(front, back, input.cardCategory);
    const crops: RegionCrop[] = [...front.crops, ...(back?.crops ?? [])];
    const model = this.opts.model || process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
    const gemini = await requestGeminiFindings({
      crops,
      cardName: input.cardName,
      key,
      model,
      transport: this.opts.transport,
    });

    if (!gemini.ok) {
      return this.finish(
        input,
        base,
        gemini.promptTokens,
        gemini.completionTokens,
        model,
        ["model_output_invalid"],
      );
    }

    const extra: string[] = [];
    const floor = Number(retakeRule(GRADE_RULES, "finding_confidence")?.threshold ?? 0.8);
    if (geminiFlagConfidences(gemini.findings).some((c) => c < floor)) {
      extra.push("finding_confidence");
    }
    const findings = applyGeminiToFindings(base, gemini.findings);
    if (findings.corners.length !== 4 || findings.edges.length !== 4) {
      extra.push("model_output_invalid");
    }
    return this.finish(input, findings, gemini.promptTokens, gemini.completionTokens, model, extra);
  }

  private finish(
    input: GradeInput,
    findings: GradeFindings,
    promptTokens: number,
    completionTokens: number,
    model = this.opts.model || process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
    extraRetakeReasons: string[] = [],
  ): GradeOutput {
    const grader = input.grader ?? "PSA";
    const result = evaluateFindings(findings, GRADE_RULES, extraRetakeReasons, grader);
    const estimate = estimateFromEngine({
      findings,
      result,
      grader,
      cardName: input.cardName,
      cardCategory: input.cardCategory,
    });
    return {
      estimate,
      modelVersion: `${HYBRID_MODEL_VERSION}:${model}`,
      costUsd: estimateGeminiCostUsd(promptTokens, completionTokens),
      promptTokens,
      completionTokens,
      sampleGrade: false,
    };
  }
}
