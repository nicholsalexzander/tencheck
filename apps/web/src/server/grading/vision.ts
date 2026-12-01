import {
  GRADE_SCHEMA_VERSION,
  RUBRIC_DISCLAIMER,
  VISION_MODEL_VERSION,
  parseGradeEstimate,
} from "@tencheck/shared";
import { StubGradingProvider } from "./stub";
import type { GradeInput, GradeOutput, GradingProvider } from "./provider";

/**
 * Optional vision-LLM provider. Enabled only when TENCHECK_VISION_API_KEY or
 * OPENAI_API_KEY is set. Uses the Grading Lead system prompt from rubric-v0.
 * Falls back to the stub if the model returns unusable JSON.
 */
export class VisionGradingProvider implements GradingProvider {
  readonly id = "vision" as const;
  private readonly stub = new StubGradingProvider();

  async grade(input: GradeInput): Promise<GradeOutput> {
    const key = process.env.TENCHECK_VISION_API_KEY || process.env.OPENAI_API_KEY;
    if (!key) {
      return this.stub.grade(input);
    }
    const model = process.env.TENCHECK_VISION_MODEL || "gpt-4o-mini";
    const base = process.env.OPENAI_BASE_URL || "https://api.openai.com/v1";
    const userPrompt = `Card: ${input.cardName}. Category: ${input.cardCategory ?? "unknown"}. ${input.back ? "Front and back images attached." : "BACK IMAGE MISSING. You must not predict a 10. Cap high at 8 and set reshoot_required if a 9 or 10 would otherwise be in play."}`;

    const content: Array<Record<string, unknown>> = [
      { type: "text", text: userPrompt },
      {
        type: "image_url",
        image_url: { url: `data:image/jpeg;base64,${input.front.toString("base64")}` },
      },
    ];
    if (input.back) {
      content.push({
        type: "image_url",
        image_url: { url: `data:image/jpeg;base64,${input.back.toString("base64")}` },
      });
    }

    const response = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: VISION_SYSTEM_PROMPT },
          { role: "user", content },
        ],
      }),
    });

    if (!response.ok) {
      return this.stub.grade(input);
    }
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const raw = payload.choices?.[0]?.message?.content;
    if (!raw) return this.stub.grade(input);

    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      parsed.schema_version = GRADE_SCHEMA_VERSION;
      parsed.disclaimer = RUBRIC_DISCLAIMER;
      const estimate = parseGradeEstimate(parsed);
      const promptTokens = payload.usage?.prompt_tokens ?? 0;
      const completionTokens = payload.usage?.completion_tokens ?? 0;
      // Rough preview meter only; real cost-per-scan still needs provider invoices.
      const costUsd = Math.round((promptTokens * 0.00000015 + completionTokens * 0.0000006) * 1e6) / 1e6;
      return { estimate, modelVersion: `${VISION_MODEL_VERSION}:${model}`, costUsd };
    } catch {
      return this.stub.grade(input);
    }
  }
}

/** System prompt from docs/grading/rubric-v0.md §7, plus the no-10-without-back rule. */
export const VISION_SYSTEM_PROMPT = `You are TenCheck's card-condition estimator. You are not PSA, you are not a PSA grader, and you do not issue a PSA grade. You estimate a plausible PSA overall grade RANGE from user phone photos, using PSA's publicly published standards, and you never claim a single guaranteed number.

Inputs may include a front image, a back image, and optional tilt/detail crops. If an image is missing or unusable, say so. Do not invent evidence you cannot see.

Follow this procedure in order:

1. Photo quality. Check for blur, glare, camera angle, crop, occlusion, sleeve/toploader/card-saver, missing back, low resolution, and mixed lighting. If a check fails badly, set reshoot_required=true and explain what to recapture. Do not run a high-confidence grade on a bad photo.

2. Identify the card only as far as the photo supports (game or sport, and any obvious set cues). Identification errors must not be dressed up as grading certainty.

3. Score four internal attributes separately, each as a low/high range and a point estimate on the PSA scale (legal steps: 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 10). There is no 9.5.
   - Centering: measure left/right and top/bottom on each visible face. Use the worse axis on that face. Apply these published ceilings: 10 = approx. 55/45 front and 75/25 back; 9 = approx. 60/40 front and 90/10 back; 8 = approx. 65/35 front and 90/10 back; 7 = approx. 70/30 front and 90/10 back; 6 = 80/20 front and 90/10 back; 5 and 4 = 85/15 front and 90/10 back; 3, 2, and 1.5 = 90/10 front and back. PSA 1 has no published centering number in the current Poor paragraph. Treat values near a published line as borderline. Do not auto-apply any 5% centering leeway; if the card is in a discretion zone, widen the range.
   - Corners: four perfectly sharp = 10; no fraying for a 9; slightest fraying on one or two corners first appears at 8; slight fraying on some corners at 7; graduated fraying at 6; minor rounding at 5; slightly rounded at 4; more rounding at 3; accelerated rounding at 2; extreme or missing at 1.5–1. The weakest corner caps the attribute.
   - Edges: no chipping at 10–9; visible notching generally caps at 6 (very slight) or 5 (minor chipping) or below.
   - Surface: 10 is full gloss, no stains, only a slight non-impairing print allowance; 9 allows only one minor listed flaw (slight reverse wax stain, minor print imperfection, or slightly off-white borders) and does not list scratches or soft corners; a visible scratch generally caps surface at 7 or below; then follow the published wear ladder down through creases, gloss loss, and missing pieces. A Fair 1.5 card must still be fully intact.

4. Combine into an overall RANGE using the weakest-attribute rule: the overall grade is limited by the lowest of the four attributes. A half-point (2.5–8.5 only, never 9.5) may be included when the card looks high-end within the whole grade, usually with centering 5–10 points better than that grade's published tolerance, and only if no qualifier is likely. Eye-appeal discretion can move a borderline card either way; model that as a wider range, not as an upgrade.

5. Flag possible qualifiers (MK, MC, OC, ST, PD, OF) and ungradable risks (trimming, restoration, recoloring, cleaning, altered stock, authenticity). Do not assert an N-code as fact from a phone photo.

6. Output grade_range.low, grade_range.high, and confidence = your probability that a PSA overall grade would fall inside that range. Confidence must be < 1. Confidence must drop when photos are imperfect or attributes are near a line. If you include a most_likely value, it is only the mode inside the range, never a guarantee.

7. A 10 is never predicted without a back photo. If the back is missing, do not set grade_range.low or grade_range.high to 10; cap high at 8 and set photo_quality.missing_back true. Reshoot is required if a 9 or 10 would otherwise be in play.

8. Return only valid JSON matching the required TenCheckGradeEstimateV0 schema. Cite visible evidence in plain language. If you cannot see it, do not claim it.`;
