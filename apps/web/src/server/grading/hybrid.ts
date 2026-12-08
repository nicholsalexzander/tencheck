import {
  GRADE_RULES,
  HYBRID_MODEL_VERSION,
  HYBRID_PRECHECK_MODEL,
  cheapCvRetakeReasons,
  cvPrechecks,
  estimateFromEngine,
  evaluateFindings,
  firstFailingReason,
  requireGrader,
  retakeRule,
  type GradeFindings,
  type PhotoQualityImage,
} from "@tencheck/shared";
import { inspectCardImageSafe, precheckFaceLog, visionPrecheckBlock, type RegionCrop } from "./cv/card-vision";
import { recordPrecheckLog, recordRetakeReasons, recordScanTimings } from "../scan-request-log";
import {
  applyGeminiToFindings,
  estimateGeminiCostUsd,
  geminiFlagConfidences,
  requestGeminiFindings,
  resolveGeminiModel,
  type GeminiRetryClock,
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
import { emptyVisionFindings, findingsForCheapCvSkip, findingsFromVision } from "./vision-findings";
export { findingsCategory, findingsForCheapCvSkip, findingsFromVision } from "./vision-findings";

export type HybridGradingOptions = {
  transport?: GeminiTransport;
  apiKey?: string;
  model?: string;
  fallbackModel?: string | null;
  maxRetries?: number;
  clock?: GeminiRetryClock;
  budgetMs?: number;
  attemptTimeoutMs?: number;
};

export class HybridGradingProvider implements GradingProvider {
  readonly id = "hybrid" as const;
  private readonly stub = new StubGradingProvider();

  constructor(private readonly opts: HybridGradingOptions = {}) {}

  async grade(input: GradeInput): Promise<GradeOutput> {
    const inspectFrontStarted = Date.now();
    const front = inspectCardImageSafe(input.front, "front");
    recordScanTimings({ inspect_front: Date.now() - inspectFrontStarted });
    const inspectBackStarted = Date.now();
    const back = input.back ? inspectCardImageSafe(input.back, "back") : null;
    if (input.back) recordScanTimings({ inspect_back: Date.now() - inspectBackStarted });
    const photos: PhotoQualityImage[] = [front.photo];
    if (back) photos.push(back.photo);

    const precheck = visionPrecheckBlock(front, back);
    const cvFindings: GradeFindings = front.ok
      ? { ...findingsFromVision(front, back?.ok ? back : null, input.cardCategory, precheck), photo_quality: photos }
      : { ...emptyVisionFindings(photos, input.cardCategory, precheck) };

    const precheckReason = firstFailingReason(precheck, { cv_prechecks: cvPrechecks() });
    const cheapReasons = front.ok && back?.ok ? cheapCvRetakeReasons(photos) : [];
    const skipVision =
      cvPrechecks().skip_vision_call_on_fail && (precheckReason != null || cheapReasons.length > 0);
    recordPrecheckLog({
      reason: precheckReason,
      skipped_vision: skipVision,
      faces: back ? [precheckFaceLog(front), precheckFaceLog(back)] : [precheckFaceLog(front)],
    });
    if (precheckReason != null && skipVision) return this.finish(input, cvFindings, 0, 0);

    // No confirmed outline on either face (including every whole-photo outline): retake from the
    // CV findings. Checked before the key so neither Gemini nor the demo stub can grade it.
    if (!front.ok || !back || !back.ok) {
      return this.finish(input, cvFindings, 0, 0);
    }

    if (cheapReasons.length && skipVision) {
      return this.finish(input, findingsForCheapCvSkip(cvFindings), 0, 0);
    }

    const key = this.opts.apiKey ?? process.env.GEMINI_API_KEY?.trim();
    if (!key) {
      if (isDemoStubAllowed()) return this.stub.grade(input);
      throw new GradingUnavailableError();
    }

    const base = findingsFromVision(front, back, input.cardCategory, precheck);
    const crops: RegionCrop[] = [...front.crops, ...(back?.crops ?? [])];
    const model = this.opts.model || resolveGeminiModel();
    const geminiStarted = Date.now();
    const gemini = await requestGeminiFindings({
      crops,
      cardName: input.cardName,
      key,
      model,
      fallbackModel: this.opts.fallbackModel,
      transport: this.opts.transport,
      maxRetries: this.opts.maxRetries,
      clock: this.opts.clock,
      budgetMs: this.opts.budgetMs,
      attemptTimeoutMs: this.opts.attemptTimeoutMs,
    });
    recordScanTimings({ gemini: Date.now() - geminiStarted });

    if (!gemini.ok) {
      return this.finish(
        input,
        base,
        gemini.promptTokens,
        gemini.completionTokens,
        gemini.model,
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
    return this.finish(input, findings, gemini.promptTokens, gemini.completionTokens, gemini.model, extra);
  }

  private finish(
    input: GradeInput,
    findings: GradeFindings,
    promptTokens: number,
    completionTokens: number,
    model?: string,
    extraRetakeReasons: string[] = [],
  ): GradeOutput {
    // Gemini findings are company-neutral. Only this grader's rubric is applied.
    const grader = requireGrader(input.grader, "HybridGradingProvider");
    const result = evaluateFindings(findings, GRADE_RULES, extraRetakeReasons, grader);
    const estimate = estimateFromEngine({
      findings,
      result,
      grader,
      cardName: input.cardName,
      cardCategory: input.cardCategory,
    });
    const modelId = model ?? HYBRID_PRECHECK_MODEL;
    recordRetakeReasons(estimate.retake_reasons);
    return {
      estimate,
      modelVersion: `${HYBRID_MODEL_VERSION}:${modelId}`,
      costUsd: estimateGeminiCostUsd(promptTokens, completionTokens),
      promptTokens,
      completionTokens,
      sampleGrade: false,
    };
  }
}
