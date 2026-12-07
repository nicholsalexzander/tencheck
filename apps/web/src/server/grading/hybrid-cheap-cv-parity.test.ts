/**
 * Decision parity for cheap-CV skip vs calling Gemini. Kept in its own file so
 * hybrid-cheap-cv.test.ts stays under Vitest's 60s worker RPC timeout
 * (`Timeout calling "onTaskUpdate"`), same split as hybrid-precheck.test.ts.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  GRADE_RULES,
  cheapCvRetakeReasons,
  cvPrechecks,
  evaluateFindings,
  firstFailingReason,
} from "@tencheck/shared";
import { inspectCardImageSafe, visionPrecheckBlock, type CardVisionOk, type CardVisionResult } from "./cv/card-vision";
import {
  MUST_NOT_REJECT_VARIANTS,
  physicalCardPng,
  syntheticCardPng,
  type SyntheticCardVariant,
} from "./cv/synthetic";
import { applyGeminiToFindings, EXPECTED_CROP_IDS, parseGeminiFindingsPayload } from "./gemini";
import { emptyVisionFindings, findingsForCheapCvSkip, findingsFromVision } from "./vision-findings";

process.env.TENCHECK_SLEEVE_BAND = "0";

const CARD_MM = { w: 63.5, h: 88.9 };
const SMALL_H = 1000;
const SMALL_W = Math.round((SMALL_H * CARD_MM.w) / CARD_MM.h);
const MARGIN = 80;
const SMALL = { width: SMALL_W + MARGIN * 2, height: SMALL_H + MARGIN * 2, margin: MARGIN };

const CLEAN_FLAGS = {
  holder_present: { value: false, confidence: 0.93 },
  multiple_cards_or_slab: { value: false, confidence: 0.93 },
  alteration_suspected: { value: false, confidence: 0.93 },
};

function cleanPayload() {
  return {
    defects: EXPECTED_CROP_IDS.map((id) => ({
      region: id,
      type: "none",
      severity: "none",
      location: id,
      evidence_crop_id: id,
      confidence: 0.93,
    })),
    flags: CLEAN_FLAGS,
    cut: { diamond_cut: "none" as const, confidence: 0.93 },
    design_borderless: { value: false, confidence: 0.95 },
    is_trading_card: { value: true, confidence: 0.95 },
  };
}

function locatableSmall(face?: "front" | "back") {
  return syntheticCardPng({
    ...SMALL,
    face,
    left: 55,
    right: 45,
    cornerRadiusMm: 3.175,
  });
}

function cvFindings(front: CardVisionResult, back: CardVisionResult | null) {
  const photos = back ? [front.photo, back.photo] : [front.photo];
  const precheck = visionPrecheckBlock(front, back);
  return front.ok
    ? { ...findingsFromVision(front, back?.ok ? back : null, "sports", precheck), photo_quality: photos }
    : emptyVisionFindings(photos, "sports", precheck);
}

function decisionFromInspect(front: CardVisionResult, back: CardVisionResult | null, skipCheap: boolean) {
  const findings = cvFindings(front, back);
  const precheckReason = firstFailingReason(findings.precheck, { cv_prechecks: cvPrechecks() });
  const cheap = front.ok && back?.ok ? cheapCvRetakeReasons(findings.photo_quality) : [];
  let used = findings;
  if (precheckReason != null) {
    /* CV findings only — same as the old hybrid precheck skip. */
  } else if (!front.ok || !back?.ok) {
    /* missing outline — Gemini never ran */
  } else if (skipCheap && cheap.length > 0) {
    used = findingsForCheapCvSkip(findings);
  } else {
    const parsed = parseGeminiFindingsPayload(cleanPayload(), EXPECTED_CROP_IDS);
    if (!parsed.ok) throw new Error(parsed.reason);
    used = applyGeminiToFindings(
      findingsFromVision(front as CardVisionOk, back as CardVisionOk, "sports", findings.precheck),
      parsed.findings,
    );
  }
  const result = evaluateFindings(used, GRADE_RULES, [], "PSA");
  return {
    reshoot: result.retake.required,
    reasons: [...result.retake.reasons],
    cheap,
  };
}

const here = dirname(fileURLToPath(import.meta.url));
const fixturesDir = join(here, "cv/fixtures");

describe("decision parity: cheap-CV skip vs calling Gemini", () => {
  it("keeps the same retake/grade decision and reasons on the existing fixture set", () => {
    const pairs: Array<{ name: string; front: Buffer; back: Buffer }> = [];
    for (const variant of MUST_NOT_REJECT_VARIANTS) {
      pairs.push({
        name: variant,
        front: physicalCardPng({ variant }),
        back: physicalCardPng({ variant, face: "back" }),
      });
    }
    const rejects: SyntheticCardVariant[] = ["reject_not_card_like", "reject_screen_grid", "reject_holder"];
    for (const variant of rejects) {
      pairs.push({
        name: variant,
        front: physicalCardPng({ variant }),
        back: physicalCardPng({ variant, face: "back" }),
      });
    }
    pairs.push({
      name: "small-synthetic",
      front: locatableSmall(),
      back: locatableSmall("back"),
    });
    pairs.push({
      name: "empty",
      front: syntheticCardPng({ empty: true }),
      back: syntheticCardPng({ empty: true, face: "back" }),
    });
    for (const file of ["e2-modern-dark-f35-u1600.jpg", "e2-modern-dark-f50-u1600.jpg", "vintage/billy-t206.jpg"]) {
      const buf = readFileSync(join(fixturesDir, file));
      pairs.push({ name: file, front: buf, back: buf });
    }

    let cheapSkip = 0;
    const mismatches: string[] = [];
    for (const pair of pairs) {
      const front = inspectCardImageSafe(pair.front, "front");
      const back = inspectCardImageSafe(pair.back, "back");
      const before = decisionFromInspect(front, back, false);
      const after = decisionFromInspect(front, back, true);
      if (after.cheap.length) cheapSkip += 1;
      if (before.reshoot !== after.reshoot || before.reasons.join("|") !== after.reasons.join("|")) {
        mismatches.push(
          `${pair.name}: before ${before.reshoot} [${before.reasons.join(",")}] vs after ${after.reshoot} [${after.reasons.join(",")}]`,
        );
      }
    }
    console.info(
      `decision parity: ${pairs.length} fixtures, ${pairs.length - mismatches.length} identical, cheap-skip ${cheapSkip}`,
    );
    expect(mismatches, mismatches.join("\n")).toEqual([]);
    expect(pairs.length).toBeGreaterThan(10);
    expect(cheapSkip).toBeGreaterThan(0);
  }, 180_000);
});
