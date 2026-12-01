import {
  DEFAULT_GEMINI_MODEL,
  GRADE_RULES,
  hasGradeLikeOutput,
  type CornerFinding,
  type EdgeFinding,
  type GradeFindings,
  type SurfaceItem,
} from "@tencheck/shared";
import { z } from "zod";
import type { RegionCrop } from "./cv/card-vision";

const SEV = GRADE_RULES.severity_order as [string, ...string[]];
const TYPES = [
  ...GRADE_RULES.findings_schema.corners.types,
  ...GRADE_RULES.findings_schema.edges.types,
  ...GRADE_RULES.findings_schema.surface.types,
] as [string, ...string[]];

export const GEMINI_FINDINGS_PROMPT = `You are TenCheck's card-condition observer. You only report what you can see in the crops.

You are NOT a grader. You do NOT output, pick, suggest, estimate, or imply a PSA, SGC, CGC, BGS, or numeric grade. You do NOT output grade, grade_range, most_likely, subgrade, score, or company labels.

For each crop, list observed defects only:
- type: one of ${TYPES.join(", ")}
- severity: one of ${SEV.join(", ")}
- location: short phrase
- evidence_crop_id: the crop id you were given
- confidence: 0-1 how sure you are of the observation

If a region is unreadable (blur, glare, crop), set confidence below 0.5 and type "none". Never invent damage you cannot see. Never compensate by guessing a grade.`;

export const geminiDefectSchema = z.object({
  region: z.string(),
  type: z.string(),
  severity: z.string(),
  location: z.string(),
  evidence_crop_id: z.string(),
  confidence: z.number().min(0).max(1),
});

export const geminiFindingsResponseSchema = z
  .object({
    defects: z.array(geminiDefectSchema),
  })
  .strict();

export type GeminiFindingsResponse = z.infer<typeof geminiFindingsResponseSchema>;

export const GEMINI_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    defects: {
      type: "array",
      items: {
        type: "object",
        properties: {
          region: { type: "string" },
          type: { type: "string", enum: TYPES },
          severity: { type: "string", enum: SEV },
          location: { type: "string" },
          evidence_crop_id: { type: "string" },
          confidence: { type: "number" },
        },
        required: ["region", "type", "severity", "location", "evidence_crop_id", "confidence"],
      },
    },
  },
  required: ["defects"],
};

export type GeminiCallResult =
  | {
      ok: true;
      findings: GeminiFindingsResponse;
      promptTokens: number;
      completionTokens: number;
      model: string;
    }
  | {
      ok: false;
      reason: string;
      promptTokens: number;
      completionTokens: number;
      model: string;
    };

export type GeminiTransport = (body: unknown, model: string, key: string) => Promise<{
  ok: boolean;
  json: unknown;
}>;

const GEMINI_URL = (model: string) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

export async function defaultGeminiTransport(
  body: unknown,
  model: string,
  key: string,
): Promise<{ ok: boolean; json: unknown }> {
  const response = await fetch(GEMINI_URL(model), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-goog-api-key": key,
    },
    body: JSON.stringify(body),
  });
  const json: unknown = await response.json().catch(() => null);
  return { ok: response.ok, json };
}

function extractText(payload: unknown): { text: string; prompt: number; completion: number } {
  const p = payload as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  };
  const text = p.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
  return {
    text,
    prompt: p.usageMetadata?.promptTokenCount ?? 0,
    completion: p.usageMetadata?.candidatesTokenCount ?? 0,
  };
}

export function parseGeminiFindingsPayload(raw: unknown): GeminiCallResult {
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  if (hasGradeLikeOutput(raw)) {
    return {
      ok: false,
      reason: "Gemini response contained grade-like fields or labels; treating as a retake, not a grade",
      promptTokens: 0,
      completionTokens: 0,
      model,
    };
  }
  const parsed = geminiFindingsResponseSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      reason: `Malformed Gemini findings JSON: ${parsed.error.issues.map((i) => i.message).join("; ")}`,
      promptTokens: 0,
      completionTokens: 0,
      model,
    };
  }
  const types = new Set(TYPES);
  const sevs = new Set(SEV);
  for (const defect of parsed.data.defects) {
    if (!types.has(defect.type)) {
      return {
        ok: false,
        reason: `Gemini returned unknown defect type '${defect.type}' on ${defect.region}`,
        promptTokens: 0,
        completionTokens: 0,
        model,
      };
    }
    if (!sevs.has(defect.severity)) {
      return {
        ok: false,
        reason: `Gemini returned unknown severity '${defect.severity}' on ${defect.region}`,
        promptTokens: 0,
        completionTokens: 0,
        model,
      };
    }
  }
  return { ok: true, findings: parsed.data, promptTokens: 0, completionTokens: 0, model };
}

export async function requestGeminiFindings(input: {
  crops: RegionCrop[];
  cardName: string;
  key: string;
  model?: string;
  transport?: GeminiTransport;
}): Promise<GeminiCallResult> {
  const model = input.model || process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const parts: Array<Record<string, unknown>> = [
    {
      text: `${GEMINI_FINDINGS_PROMPT}\n\nCard: ${input.cardName}. Crops (ids): ${input.crops.map((c) => c.id).join(", ")}.`,
    },
  ];
  for (const crop of input.crops) {
    parts.push({ text: `Crop id: ${crop.id}` });
    parts.push({
      inlineData: {
        mimeType: "image/png",
        data: crop.png.toString("base64"),
      },
    });
  }
  const body = {
    systemInstruction: { parts: [{ text: GEMINI_FINDINGS_PROMPT }] },
    contents: [{ role: "user", parts }],
    generationConfig: {
      temperature: 0,
      responseMimeType: "application/json",
      responseSchema: GEMINI_RESPONSE_SCHEMA,
    },
  };
  const transport = input.transport ?? defaultGeminiTransport;
  const { ok, json } = await transport(body, model, input.key);
  const extracted = extractText(json);
  if (!ok || !extracted.text) {
    return {
      ok: false,
      reason: "Gemini request failed or returned empty findings",
      promptTokens: extracted.prompt,
      completionTokens: extracted.completion,
      model,
    };
  }
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(extracted.text);
  } catch {
    return {
      ok: false,
      reason: "Gemini response was not valid JSON",
      promptTokens: extracted.prompt,
      completionTokens: extracted.completion,
      model,
    };
  }
  const result = parseGeminiFindingsPayload(parsedJson);
  return { ...result, promptTokens: extracted.prompt, completionTokens: extracted.completion, model };
}

const CORNER_POS: Record<string, CornerFinding["position"]> = {
  tl: "top_left",
  tr: "top_right",
  bl: "bottom_left",
  br: "bottom_right",
};
const EDGE_POS: Record<string, EdgeFinding["position"]> = {
  top: "top",
  right: "right",
  bottom: "bottom",
  left: "left",
};

function si(s: string): number {
  const idx = GRADE_RULES.severity_order.indexOf(s);
  return idx < 0 ? GRADE_RULES.severity_order.length + 1 : idx;
}

export function applyGeminiToFindings(
  base: GradeFindings,
  gemini: GeminiFindingsResponse,
): GradeFindings {
  const corners = new Map(base.corners.map((c) => [c.position, { ...c }]));
  const edges = new Map(base.edges.map((e) => [e.position, { ...e }]));
  const surface: SurfaceItem[] = [...base.surface];
  const scan = { ...base.surface_scan_confidence };

  for (const defect of gemini.defects) {
    const id = defect.evidence_crop_id || defect.region;
    const cornerKey = id.match(/_(tl|tr|bl|br)$/)?.[1];
    const edgeKey = id.match(/_(top|right|bottom|left)$/)?.[1];
    const face: "front" | "back" = id.startsWith("back_") ? "back" : "front";
    if (cornerKey && CORNER_POS[cornerKey]) {
      const position = CORNER_POS[cornerKey];
      const prev = corners.get(position)!;
      const next: CornerFinding = {
        position,
        type: defect.type === "none" ? "none" : defect.type,
        severity: defect.type === "none" ? "none" : defect.severity,
        confidence: Math.min(prev.confidence, defect.confidence),
        evidence_crop: id,
        face_worst: si(defect.severity) >= si(prev.severity) ? face : prev.face_worst,
      };
      if (si(next.severity) > si(prev.severity) || defect.confidence < prev.confidence) {
        corners.set(position, next);
      }
    } else if (edgeKey && EDGE_POS[edgeKey] && !cornerKey) {
      const position = EDGE_POS[edgeKey];
      const prev = edges.get(position)!;
      const next: EdgeFinding = {
        position,
        type: defect.type === "none" ? "none" : defect.type,
        severity: defect.type === "none" ? "none" : defect.severity,
        confidence: Math.min(prev.confidence, defect.confidence),
        evidence_crop: id,
        face_worst: si(defect.severity) >= si(prev.severity) ? face : prev.face_worst,
      };
      if (si(next.severity) > si(prev.severity) || defect.confidence < prev.confidence) {
        edges.set(position, next);
      }
    } else if (id.endsWith("_surface")) {
      scan[face] = Math.min(scan[face], defect.confidence);
      if (defect.type !== "none") {
        surface.push({
          type: defect.type,
          face,
          severity: defect.severity,
          count: 1,
          confidence: defect.confidence,
          evidence_crop: id,
        });
      }
    }
  }

  return {
    ...base,
    corners: [...corners.values()],
    edges: [...edges.values()],
    surface,
    surface_scan_confidence: scan,
  };
}

export const GEMINI_INPUT_USD_PER_TOKEN = 0.75 / 1_000_000;
export const GEMINI_OUTPUT_USD_PER_TOKEN = 3.75 / 1_000_000;

export function estimateGeminiCostUsd(promptTokens: number, completionTokens: number): number {
  const usd = promptTokens * GEMINI_INPUT_USD_PER_TOKEN + completionTokens * GEMINI_OUTPUT_USD_PER_TOKEN;
  return Math.round(usd * 1e6) / 1e6;
}
