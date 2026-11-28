import {
  DISCLAIMER,
  PREVIEW_GRADE_LABEL,
  computeEntitlement,
  computeVerdict,
  makeSubgrade,
  mapPredictedRange,
  parseGradeEstimate,
  photoQualityFlags,
  requireSampleCard,
  sampleValuesFor,
  uiGrade,
  GRADE_SCHEMA_VERSION,
  RUBRIC_DISCLAIMER,
} from "@tencheck/shared";
import type { ScanPayload } from "./types";

export const SAMPLE_CARD = require("../assets/sample-card.png") as number;
export const SAMPLE_CARD_BACK = require("../assets/sample-card-back.png") as number;
export const TIDE_SERPENT_CARD = require("../assets/tide-serpent.png") as number;
export const SILVER_ROOKIE_CARD = require("../assets/silver-rookie.png") as number;

/** Distinct original placeholder art per demo card. Never reuse Ember Drake. */
export function artForCardName(name: string): number {
  const n = name.toLowerCase();
  if (n.includes("tide serpent")) return TIDE_SERPENT_CARD;
  if (n.includes("silver rookie")) return SILVER_ROOKIE_CARD;
  return SAMPLE_CARD;
}

const charizard = requireSampleCard("charizard-base-holo");
const values = sampleValuesFor(charizard);

const subgrades = {
  centering: makeSubgrade(8, "Front borders look near 65/35 — 8 centering ceiling if the measurement holds."),
  corners: makeSubgrade(9, "Four corners look sharp at this resolution; no obvious whitening."),
  edges: makeSubgrade(9, "Edges look clean; no obvious chipping on the visible long sides."),
  surface: makeSubgrade(8, "Light surface wear on close inspection; most gloss retained."),
};

const estimate = parseGradeEstimate({
  schema_version: GRADE_SCHEMA_VERSION,
  disclaimer: RUBRIC_DISCLAIMER,
  card_identification: { category: "pokemon", notes: "1999 Base Set Ember Drake (Charizard-style sample)" },
  photo_quality: {
    checks: [
      { name: "blur", status: "pass" },
      { name: "glare", status: "pass" },
      { name: "angle", status: "pass" },
      { name: "crop", status: "pass" },
      { name: "occlusion", status: "pass" },
      { name: "holder", status: "pass" },
      { name: "missing_back", status: "pass" },
      { name: "resolution", status: "pass" },
      { name: "lighting", status: "pass" },
      { name: "multiple_or_slab", status: "pass" },
      { name: "alteration_risk", status: "pass" },
    ],
    summary: "Usable front and back; attributes scored from a deterministic preview stub.",
    holder_present: false,
    missing_back: false,
    capture_guidance: [],
  },
  subgrades,
  limiting_attribute: "centering",
  grade_range: { low: 8, high: 9 },
  most_likely: 8.5,
  confidence: 0.82,
  possible_qualifiers: [],
  ungradable_risk: { flagged: false, suspected: [], evidence: "" },
  reshoot_required: false,
  evidence_summary: "Weakest published attribute is centering. Overall range 8–9.",
});

const verdict = computeVerdict({ estimate, values, grader: "PSA" });
const mapped = mapPredictedRange(estimate.grade_range, "PSA", estimate.confidence);

export const DEMO_SCAN_ID = "demo";

export const demoScan = (): ScanPayload => ({
  id: DEMO_SCAN_ID,
  created_at: "2026-11-28T15:04:00.000Z",
  preview: true,
  front_uri: null,
  back_uri: null,
  grader: "PSA",
  grade: uiGrade(estimate),
  grade_labels: { low: mapped.low.label, high: mapped.high.label },
  limiting_factor: estimate.limiting_attribute,
  photo_quality: photoQualityFlags(estimate),
  model_version: "tencheck-stub-v0",
  cost_usd: 0,
  estimate,
  card: {
    ...values,
    cardName: "Ember Drake",
    set: "Kindling Series",
    year: 1999,
  },
  verdict,
  share_image_url: "",
  disclaimer: DISCLAIMER,
  sample_prices_label: values.label,
  entitlement: computeEntitlement({ completedScanCount: 1, plan: "free" }),
});

export const demoRecentScans = (): ScanPayload[] => {
  const primary = demoScan();
  const second: ScanPayload = {
    ...primary,
    id: "demo-2",
    grade: { low: 7, high: 8, confidence: 0.74 },
    card: { ...primary.card, cardName: "Tide Serpent", set: "Kindling Series" },
    created_at: "2026-11-27T18:00:00.000Z",
  };
  const third: ScanPayload = {
    ...primary,
    id: "demo-3",
    grade: { low: 9, high: 10, confidence: 0.61 },
    card: { ...primary.card, cardName: "Silver Rookie", set: "Diamond League", category: "sports" },
    created_at: "2026-11-26T12:00:00.000Z",
  };
  return [primary, second, third];
};

export { PREVIEW_GRADE_LABEL };
