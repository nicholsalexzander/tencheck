import {
  DISCLAIMER,
  SAMPLE_PRICES_LABEL,
  computeEntitlement,
  computeVerdict,
  makeSubgrade,
  mapPredictedRange,
  parseGradeEstimate,
  photoQualityFlags,
  sampleValuesFor,
  validationFor,
  GRADE_SCHEMA_VERSION,
  RUBRIC_DISCLAIMER,
  type GraderId,
  type SampleValues,
} from "@tencheck/shared";
import type { ScanPayload } from "./types";

const emberValues: SampleValues = sampleValuesFor({
  id: "charizard-base-holo",
  name: "Ember Drake",
  set: "Origin Set",
  year: 2026,
  category: "pokemon",
  raw: 64,
  grade9: 204,
  grade10: 520,
  psa9: 204,
  psa10: 520,
  cgc9: 167,
  cgc10: 374,
  cgcPristine10: 468,
  sgc9: 151,
  sgc10: 333,
  sgcPristine10: 426,
  notes: "Nightvault sample. Sample prices only.",
});

function photoQuality() {
  return {
    checks: [
      { name: "blur" as const, status: "pass" as const },
      { name: "glare" as const, status: "pass" as const },
      { name: "angle" as const, status: "pass" as const },
      { name: "crop" as const, status: "pass" as const },
      { name: "occlusion" as const, status: "pass" as const },
      { name: "holder" as const, status: "pass" as const },
      { name: "missing_back" as const, status: "pass" as const },
      { name: "resolution" as const, status: "pass" as const },
      { name: "lighting" as const, status: "pass" as const },
      { name: "multiple_or_slab" as const, status: "pass" as const },
      { name: "alteration_risk" as const, status: "pass" as const },
    ],
    summary: "Usable front and back; attributes scored from a deterministic preview stub.",
    holder_present: false,
    missing_back: false,
    capture_guidance: [],
  };
}

function psaEstimate() {
  const subgrades = {
    centering: makeSubgrade(8.5, "55/45 left-right"),
    corners: makeSubgrade(9, "Sharp, light wear TL"),
    edges: makeSubgrade(8.5, "Minor whitening, back"),
    surface: makeSubgrade(8, "Faint print line"),
  };
  return parseGradeEstimate({
    schema_version: GRADE_SCHEMA_VERSION,
    disclaimer: RUBRIC_DISCLAIMER,
    card_identification: { category: "pokemon", notes: "Ember Drake · Origin Set 041/180" },
    photo_quality: photoQuality(),
    subgrades,
    limiting_attribute: "surface",
    grade_range: { low: 8, high: 9 },
    most_likely: 8.5,
    confidence: 0.72,
    possible_qualifiers: [],
    ungradable_risk: { flagged: false, suspected: [], evidence: "" },
    reshoot_required: false,
    evidence_summary: "Weakest published attribute is surface. Overall range 8–9.",
    company_predictions: {
      PSA: {
        grader: "PSA" as const,
        engine_status: "stub" as const,
        low: 8,
        high: 9,
        confidence: 0.72,
        limiting_attribute: "surface" as const,
        limiting_factors: ["surface"],
        status: "assumption" as const,
      },
    },
  });
}

function cgcEstimate() {
  const subgrades = {
    centering: makeSubgrade(9, "Near 55/45"),
    corners: makeSubgrade(9, "Sharp"),
    edges: makeSubgrade(9, "Clean"),
    surface: makeSubgrade(9, "Light print line"),
  };
  return parseGradeEstimate({
    schema_version: GRADE_SCHEMA_VERSION,
    disclaimer: RUBRIC_DISCLAIMER,
    card_identification: { category: "pokemon", notes: "Ember Drake · Origin Set" },
    photo_quality: photoQuality(),
    subgrades,
    limiting_attribute: "centering",
    grade_range: { low: 9, high: 10 },
    most_likely: 9,
    confidence: 0.78,
    possible_qualifiers: [],
    ungradable_risk: { flagged: false, suspected: [], evidence: "" },
    reshoot_required: false,
    evidence_summary: "CGC scale: 9 to Gem Mint 10. Perfect 10 is retired.",
    company_predictions: {
      CGC: {
        grader: "CGC" as const,
        engine_status: "stub" as const,
        low: 9,
        high: 10,
        confidence: 0.78,
        limiting_attribute: "centering" as const,
        limiting_factors: ["centering"],
        status: "assumption" as const,
      },
    },
  });
}

function sgcEstimate() {
  const subgrades = {
    centering: makeSubgrade(9, "55/45 or better"),
    corners: makeSubgrade(10, "Sharp"),
    edges: makeSubgrade(9, "Clean"),
    surface: makeSubgrade(9, "Gloss holds"),
  };
  const parsed = parseGradeEstimate({
    schema_version: GRADE_SCHEMA_VERSION,
    disclaimer: RUBRIC_DISCLAIMER,
    card_identification: { category: "pokemon", notes: "Ember Drake · Origin Set" },
    photo_quality: photoQuality(),
    subgrades,
    limiting_attribute: "centering",
    grade_range: { low: 9, high: 10 },
    most_likely: 9,
    confidence: 0.74,
    possible_qualifiers: [],
    ungradable_risk: { flagged: false, suspected: [], evidence: "" },
    reshoot_required: false,
    evidence_summary: "SGC scale: 9.5 is valid; 10 is Gem (not Pristine without 50/50).",
    company_predictions: {
      SGC: {
        grader: "SGC" as const,
        engine_status: "stub" as const,
        low: 9.5,
        high: 10,
        confidence: 0.74,
        limiting_attribute: "centering" as const,
        limiting_factors: ["centering"],
        status: "assumption" as const,
      },
    },
  });
  return {
    ...parsed,
    grade_range: { low: 9.5, high: 10 },
    most_likely: 9.5,
    company_predictions: {
      SGC: {
        grader: "SGC" as const,
        engine_status: "stub" as const,
        low: 9.5,
        high: 10,
        confidence: 0.74,
        limiting_attribute: "centering" as const,
        limiting_factors: ["centering"],
        status: "assumption" as const,
      },
    },
  };
}

function payload(input: {
  id: string;
  grader: GraderId;
  estimate: ReturnType<typeof psaEstimate>;
  card: SampleValues;
  created_at: string;
}): ScanPayload {
  const { id, grader, estimate, card, created_at } = input;
  const mapped = mapPredictedRange(estimate.grade_range!, grader, estimate.confidence);
  const verdict = computeVerdict({ estimate, values: card, grader });
  const validation = validationFor(grader);
  return {
    id,
    created_at,
    preview: true,
    front_uri: null,
    back_uri: null,
    grader,
    grade: {
      low: estimate.grade_range!.low,
      high: estimate.grade_range!.high,
      confidence: estimate.confidence ?? null,
    },
    grade_labels: { low: mapped.low.label, high: mapped.high.label },
    limiting_factor: estimate.limiting_attribute,
    photo_quality: photoQualityFlags(estimate),
    model_version: "tencheck-stub-v0",
    cost_usd: 0,
    estimate,
    card,
    verdict,
    share_image_url: "",
    disclaimer: DISCLAIMER,
    sample_prices_label: SAMPLE_PRICES_LABEL,
    validation: validation.validation,
    official_graded_sample_count: validation.officialGradedSampleCount,
    entitlement: computeEntitlement({ completedScanCount: 1, plan: "free" }),
  };
}

export const DEMO_SCAN_ID = "demo";

export function demoScan(grader: GraderId = "PSA"): ScanPayload {
  const card = { ...emberValues, cardName: "Ember Drake", set: "Origin Set", year: 2026 };
  if (grader === "CGC") {
    return payload({
      id: "demo-cgc",
      grader: "CGC",
      estimate: cgcEstimate(),
      card,
      created_at: "2026-11-28T15:04:00.000Z",
    });
  }
  if (grader === "SGC") {
    return payload({
      id: "demo-sgc",
      grader: "SGC",
      estimate: sgcEstimate(),
      card,
      created_at: "2026-11-28T15:04:00.000Z",
    });
  }
  return payload({
    id: DEMO_SCAN_ID,
    grader: "PSA",
    estimate: psaEstimate(),
    card,
    created_at: "2026-11-28T15:04:00.000Z",
  });
}

export function demoScanById(id: string): ScanPayload | null {
  if (id === "demo" || id === "demo-psa") return demoScan("PSA");
  if (id === "demo-cgc") return demoScan("CGC");
  if (id === "demo-sgc") return demoScan("SGC");
  return null;
}

export function demoRecentScans(): ScanPayload[] {
  const primary = demoScan("PSA");
  const second: ScanPayload = {
    ...primary,
    id: "demo-2",
    grader: "CGC",
    grade: { low: 9, high: 10, confidence: 0.8 },
    card: { ...primary.card, cardName: "Tide Serpent", set: "Origin Set", raw: 140, grade9: 180, grade10: 410 },
    created_at: "2026-11-27T18:00:00.000Z",
  };
  const third: ScanPayload = {
    ...primary,
    id: "demo-3",
    grader: "SGC",
    grade: { low: 6, high: 7, confidence: 0.7 },
    card: {
      ...primary.card,
      cardName: "J. Rivera, Rookie",
      set: "Harbor City",
      category: "sports",
      raw: 38,
      grade9: 55,
      grade10: 90,
    },
    created_at: "2026-11-24T12:00:00.000Z",
  };
  return [primary, second, third];
}
