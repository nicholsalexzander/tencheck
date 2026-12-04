import { CAPTURE_GUIDANCE_RESHOOT } from "./capture";
import { combineOverall, makeSubgrade } from "./combine";
import {
  GRADE_SCHEMA_VERSION,
  RUBRIC_DISCLAIMER,
  STUB_MODEL_VERSION,
} from "./constants";
import { requireGrader, type GraderId } from "./graders/ids";
import { parseGradeEstimate, type GradeEstimate } from "./grading-schema";

export type StubGradeInput = {
  front: Uint8Array;
  back: Uint8Array | null;
  cardCategory: string | null;
  cardName: string;
  /** Company used for later mapping/verdict. Required so a stub score is never a silent PSA. */
  grader: GraderId;
};

export type StubGradeOutput = {
  estimate: GradeEstimate;
  modelVersion: string;
  costUsd: number;
  grader: GraderId;
  sampleGrade: true;
};

/** FNV-1a 32-bit. Portable (no node:crypto) so web and the app grade the same bytes the same way. */
export function hashBytesToInt(parts: Uint8Array[]): number {
  let h = 2166136261;
  for (const part of parts) {
    for (let i = 0; i < part.length; i++) {
      h ^= part[i]!;
      h = Math.imul(h, 16777619);
    }
  }
  return h >>> 0;
}

export type ImageBytesMeta = {
  width: number | null;
  height: number | null;
  bytes: number;
  format: "jpeg" | "png" | "webp" | "gif" | "unknown";
  meanLuma: number;
  hotPixelRatio: number;
};

function u16be(buf: Uint8Array, offset: number): number {
  return ((buf[offset] ?? 0) << 8) | (buf[offset + 1] ?? 0);
}

function u32be(buf: Uint8Array, offset: number): number {
  return (
    (((buf[offset] ?? 0) << 24) |
      ((buf[offset + 1] ?? 0) << 16) |
      ((buf[offset + 2] ?? 0) << 8) |
      (buf[offset + 3] ?? 0)) >>>
    0
  );
}

function jpegSize(buf: Uint8Array): { width: number; height: number } | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 8 < buf.length) {
    if (buf[offset] !== 0xff) return null;
    const marker = buf[offset + 1]!;
    const size = u16be(buf, offset + 2);
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return { height: u16be(buf, offset + 5), width: u16be(buf, offset + 7) };
    }
    offset += 2 + size;
  }
  return null;
}

function pngSize(buf: Uint8Array): { width: number; height: number } | null {
  if (buf.length < 24) return null;
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) {
    if (buf[i] !== sig[i]) return null;
  }
  return { width: u32be(buf, 16), height: u32be(buf, 20) };
}

function sampleLuma(buf: Uint8Array): { meanLuma: number; hotPixelRatio: number } {
  const start = Math.min(buf.length, 64);
  const end = buf.length;
  const stride = Math.max(1, Math.floor((end - start) / 400));
  let sum = 0;
  let n = 0;
  let hot = 0;
  for (let i = start; i < end; i += stride) {
    const v = buf[i]!;
    sum += v;
    n += 1;
    if (v > 245) hot += 1;
  }
  return { meanLuma: n ? sum / n : 0, hotPixelRatio: n ? hot / n : 0 };
}

export function inspectImageBytes(buf: Uint8Array): ImageBytesMeta {
  const png = pngSize(buf);
  const jpeg = png ? null : jpegSize(buf);
  const size = png ?? jpeg;
  let format: ImageBytesMeta["format"] = "unknown";
  if (png) format = "png";
  else if (jpeg) format = "jpeg";
  else if (buf[0] === 0x47 && buf[1] === 0x49) format = "gif";
  else if (buf[0] === 0x52 && buf[1] === 0x49) format = "webp";
  const luma = sampleLuma(buf);
  return {
    width: size?.width ?? null,
    height: size?.height ?? null,
    bytes: buf.length,
    format,
    ...luma,
  };
}

const CONDITION_NOTES = [
  {
    centering: "Front borders look near 56/44; back not tight enough for a 10 band.",
    corners: "Four corners look sharp at this resolution; no obvious whitening.",
    edges: "Edges look clean; no obvious chipping on the visible long sides.",
    surface: "Gloss looks intact; no crease or stain visible in this still.",
    scores: [9, 9, 9, 9],
  },
  {
    centering: "Worse-axis front near 60/40, inside a 9 band, outside a 10.",
    corners: "Slightest whitening on one top corner; other three look sharp.",
    edges: "No obvious notching; mild compression on one short edge.",
    surface: "Strong gloss; a small print dot may be factory, not wear.",
    scores: [9, 8, 9, 9],
  },
  {
    centering: "Front near 65/35 — 8 centering ceiling if the measurement holds.",
    corners: "Slight fraying on two corners, first allowed in the 8 paragraph.",
    edges: "Very slight edge roughness, not a clean 9.",
    surface: "Light surface wear on close inspection; most gloss retained.",
    scores: [8, 8, 8, 7],
  },
  {
    centering: "Front near 70/30; centering alone would cap below 8.",
    corners: "Slight fraying on some corners, more than two.",
    edges: "Very slight notching starting to show on one long edge.",
    surface: "Visible wear under a still photo; possible light scratch.",
    scores: [7, 7, 6, 7],
  },
  {
    centering: "Off-center enough to sit in a 6–7 band on the front axis.",
    corners: "Minor rounding becoming evident.",
    edges: "Minor chipping language fits better than a high-end 8.",
    surface: "More visible wear; gloss loss possible, glare could hide a scratch.",
    scores: [6, 5, 5, 6],
  },
  {
    centering: "Comfortably inside a 9 front band on this still (approx. 58/42).",
    corners: "One soft corner — not in the published 9 flaw list.",
    edges: "Clean enough that edges are not the limiter.",
    surface: "A visible scratch generally caps surface at 7 or below.",
    scores: [9, 8, 9, 7],
  },
  {
    centering: "Looks close to 55/45 on the front still; back decides a 10.",
    corners: "Corners look gem-sharp in this photo.",
    edges: "No chipping visible at this resolution.",
    surface: "Full original gloss in the still; glare could hide a hairline.",
    scores: [10, 10, 10, 9],
  },
  {
    centering: "Front 80/20-ish; this is not a high-end copy on centering.",
    corners: "Slightly rounded corners.",
    edges: "Noticeable edge wear.",
    surface: "A light crease may be visible; modest wear.",
    scores: [6, 4, 4, 4],
  },
] as const;

/**
 * Deterministic stub grader. Same front/back bytes always produce the same
 * estimate. Used by the web API and by the on-device Preview mode path.
 */
export function gradeWithStub(input: StubGradeInput): StubGradeOutput {
  const frontMeta = inspectImageBytes(input.front);
  const seed = hashBytesToInt(input.back ? [input.front, input.back] : [input.front]);
  const scene = CONDITION_NOTES[seed % CONDITION_NOTES.length]!;

  const missingBack = !input.back;
  const longEdge = Math.max(frontMeta.width ?? 0, frontMeta.height ?? 0);
  const lowRes = longEdge > 0 ? longEdge < 400 : input.front.length < 12_000;
  const glare = frontMeta.hotPixelRatio > 0.18 || (seed % 17 === 0 && !missingBack);
  const blur = seed % 19 === 0;
  const angle = seed % 23 === 0;
  const sleeve = seed % 29 === 0;
  const crop = seed % 31 === 0;

  type Status = "pass" | "degrade_confidence" | "reshoot_required";
  const checks: GradeEstimate["photo_quality"]["checks"] = [];

  const push = (
    name: GradeEstimate["photo_quality"]["checks"][number]["name"],
    status: Status,
    reason?: string,
  ) => {
    checks.push(reason ? { name, status, reason } : { name, status });
  };

  push(
    "blur",
    blur ? (lowRes ? "reshoot_required" : "degrade_confidence") : "pass",
    blur ? "Soft detail on a corner in this still." : undefined,
  );
  push(
    "glare",
    glare ? "degrade_confidence" : "pass",
    glare ? "Hot pixels / specular bloom that can hide gloss or a scratch." : undefined,
  );
  push(
    "angle",
    angle ? "degrade_confidence" : "pass",
    angle ? "Possible keystone; centering treated as borderline." : undefined,
  );
  push("crop", crop ? "reshoot_required" : "pass", crop ? "A corner may be clipped in the frame." : undefined);
  push("occlusion", "pass");
  push(
    "holder",
    sleeve ? "reshoot_required" : "pass",
    sleeve ? "Likely in a sleeve or top-loader. Reshoot out of the holder for a high-end range." : undefined,
  );
  push(
    "missing_back",
    missingBack ? "reshoot_required" : "pass",
    missingBack
      ? "No back photo. A 10 cannot be predicted; high-end 9 is also fragile without the reverse."
      : undefined,
  );
  push(
    "resolution",
    lowRes ? "degrade_confidence" : "pass",
    lowRes ? "Effective resolution is low for judging corners and edge chip." : undefined,
  );
  push("lighting", "pass");
  push("multiple_or_slab", "pass");
  push("alteration_risk", "pass");

  const reshootRequired = checks.some((c) => c.status === "reshoot_required");
  const photoDegraded = checks.some((c) => c.status !== "pass");

  const [c, k, e, s] = scene.scores;
  const subgrades = {
    centering: makeSubgrade(c, scene.centering, 0.5, glare || angle ? 0.6 : 0.8),
    corners: makeSubgrade(k, scene.corners, 0.5, blur || lowRes ? 0.55 : 0.78),
    edges: makeSubgrade(e, scene.edges, 0.5, lowRes ? 0.58 : 0.74),
    surface: makeSubgrade(s, scene.surface, 0.5, glare ? 0.58 : 0.76),
  };

  const combined = combineOverall({
    subgrades,
    missingBack,
    reshootRequired,
    photoDegraded,
  });

  const grader = requireGrader(input.grader, "gradeWithStub");
  const confidence = Math.min(0.99, combined.confidence);
  const company_predictions = {
    [grader]: reshootRequired
      ? {
          grader,
          engine_status: "retake" as const,
          limiting_attribute: combined.limiting_attribute,
          limiting_factors: [combined.limiting_attribute],
          status: "assumption" as const,
        }
      : {
          grader,
          // Never `graded`: this range is a deterministic preview, not the rules engine.
          engine_status: "stub" as const,
          low: combined.grade_range.low,
          high: combined.grade_range.high,
          confidence,
          limiting_attribute: combined.limiting_attribute,
          limiting_factors: [combined.limiting_attribute],
          status: "assumption" as const,
        },
  };

  const estimate = parseGradeEstimate({
    schema_version: GRADE_SCHEMA_VERSION,
    disclaimer: RUBRIC_DISCLAIMER,
    card_identification: {
      category: input.cardCategory,
      notes: input.cardName,
    },
    photo_quality: {
      checks,
      summary: missingBack
        ? "Back photo missing. Range is capped and a reshoot is required for any high-end call."
        : photoDegraded
          ? "Front (and back) usable with photo-quality caveats; confidence is reduced."
          : "Usable front and back; attributes scored from a deterministic preview stub.",
      holder_present: sleeve,
      missing_back: missingBack,
      capture_guidance: reshootRequired ? [...CAPTURE_GUIDANCE_RESHOOT] : [],
    },
    centering_measurements: {
      front_lr: null,
      front_tb: null,
      front_worse: null,
      back_lr: null,
      back_tb: null,
      back_worse: null,
      measurable: !angle && !missingBack,
      notes:
        "Preview stub does not run a real quad detector. Notes are seeded from the image bytes so the same photos grade the same way.",
    },
    subgrades,
    limiting_attribute: combined.limiting_attribute,
    grade_range: combined.grade_range,
    most_likely: combined.most_likely,
    confidence: combined.confidence,
    possible_qualifiers: [],
    ungradable_risk: { flagged: false, suspected: [], evidence: "" },
    reshoot_required: reshootRequired,
    evidence_summary: `Weakest published attribute is ${combined.limiting_attribute}. Overall range ${combined.grade_range.low}–${combined.grade_range.high}. This is a deterministic stub, not the later TenCheck grading model.`,
    company_predictions,
  });

  return {
    estimate,
    modelVersion: STUB_MODEL_VERSION,
    costUsd: 0,
    grader,
    sampleGrade: true,
  };
}
