import {
  DEFAULT_GEMINI_MODEL,
  GRADE_RULES,
  HYBRID_MODEL_VERSION,
  cvPrechecks,
  estimateFromEngine,
  evaluateFindings,
  retakeRule,
  type CvPrechecks,
  type GradeFindings,
  type PhotoQualityImage,
} from "@tencheck/shared";
import { inspectCardImageSafe, visionCvPrecheckReasons, visionShapeFailed, type RegionCrop } from "./cv/card-vision";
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
import { emptyVisionFindings, findingsFromVision } from "./vision-findings";
export { findingsCategory, findingsFromVision } from "./vision-findings";

export type HybridGradingOptions = {
  transport?: GeminiTransport;
  apiKey?: string;
  model?: string;
  /** Test injection only. Production reads `grade-rules.json` `cv_prechecks`. */
  cvPrechecks?: CvPrechecks;
};

export class HybridGradingProvider implements GradingProvider {
  readonly id = "hybrid" as const;
  private readonly stub: StubGradingProvider;

  constructor(private readonly opts: HybridGradingOptions = {}) {
    this.stub = new StubGradingProvider({ cvPrechecks: opts.cvPrechecks });
  }

  async grade(input: GradeInput): Promise<GradeOutput> {
    const front = inspectCardImageSafe(input.front, "front");
    const back = input.back ? inspectCardImageSafe(input.back, "back") : null;
    const photos: PhotoQualityImage[] = [front.photo];
    if (back) photos.push(back.photo);

    const shapeFailed = visionShapeFailed(front) || (back != null && visionShapeFailed(back));
    if (shapeFailed) {
      const findings: GradeFindings = front.ok
        ? { ...findingsFromVision(front, back?.ok ? back : null, input.cardCategory), photo_quality: photos }
        : emptyVisionFindings(photos, input.cardCategory);
      return this.finish(input, findings, 0, 0);
    }

    const precheckCfg = this.opts.cvPrechecks ?? cvPrechecks();
    const precheckReasons = visionCvPrecheckReasons(front, back, precheckCfg);
    if (precheckReasons.length) {
      const findings: GradeFindings = front.ok
        ? { ...findingsFromVision(front, back?.ok ? back : null, input.cardCategory), photo_quality: photos }
        : emptyVisionFindings(photos, input.cardCategory);
      return this.finish(input, findings, 0, 0, undefined, precheckReasons);
    }

    const key = this.opts.apiKey ?? process.env.GEMINI_API_KEY?.trim();
    if (!key) {
      if (isDemoStubAllowed()) return this.stub.grade(input);
      throw new GradingUnavailableError();
    }

    if (!front.ok || !back || !back.ok) {
      const findings: GradeFindings = front.ok
        ? { ...findingsFromVision(front, back?.ok ? back : null, input.cardCategory), photo_quality: photos }
        : emptyVisionFindings(photos, input.cardCategory);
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
