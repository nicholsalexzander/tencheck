import { describe, expect, it } from "vitest";
import {
  CV_PRECHECK_MUST_NOT_REJECT,
  CV_PRECHECK_REASON_IDS,
  PLACEHOLDER_CV_PRECHECKS,
  compareCvPrecheck,
  cvPrecheckReasons,
  cvPrecheckUserMessage,
  parseCvPrechecks,
  type CvPrecheckMeasurements,
} from "./cv-prechecks";
import { GRADE_RULES, cvPrechecks, retakeUserMessage } from "./grade-rules";

const SAMPLE: CvPrecheckMeasurements = {
  chroma_std: 20,
  luma_std: 20,
  print_energy: 0.4,
  card_like_score: 0.5,
  fft_peak_ratio: 4,
  subpixel_stripe_score: 0.2,
  screen_score: 0.2,
  nested_outline_score: 0.1,
  specular_ring_score: 0.1,
  holder_score: 0.1,
};

describe("cv_prechecks plumbing", () => {
  it("uses the in-code placeholder until grade-rules.json grows a cv_prechecks section", () => {
    const fromFile = (GRADE_RULES as { cv_prechecks?: unknown }).cv_prechecks;
    const cfg = cvPrechecks();
    if (fromFile == null) {
      expect(cfg.placeholder).toBe(true);
      expect(cfg).toEqual(PLACEHOLDER_CV_PRECHECKS);
      expect(cfg.checks.not_card_like.threshold).toBe(0);
      expect(cfg.checks.screen_detected.threshold).toBeGreaterThan(1);
      expect(cfg.checks.holder_detected.threshold).toBeGreaterThan(1);
    } else {
      expect(cfg.placeholder).toBe(false);
      expect(cfg.checks.not_card_like.reason_id).toBeTruthy();
    }
    expect(cfg.must_not_reject).toEqual([...CV_PRECHECK_MUST_NOT_REJECT]);
    expect(CV_PRECHECK_REASON_IDS).toEqual(["not_card_like", "screen_detected", "holder_detected"]);
  });

  it("placeholder thresholds never reject a typical printed-card measurement", () => {
    expect(cvPrecheckReasons(SAMPLE, PLACEHOLDER_CV_PRECHECKS)).toEqual([]);
    expect(cvPrecheckReasons({ ...SAMPLE, card_like_score: 0 }, PLACEHOLDER_CV_PRECHECKS)).toEqual([]);
    expect(cvPrecheckReasons({ ...SAMPLE, screen_score: 1, holder_score: 1 }, PLACEHOLDER_CV_PRECHECKS)).toEqual([]);
  });

  it("reads reason ids, user messages and thresholds from JSON-shaped cv_prechecks", () => {
    const parsed = parseCvPrechecks({
      placeholder: false,
      must_not_reject: ["holo_foil", "tilt"],
      checks: {
        not_card_like: {
          reason_id: "not_card_like",
          user_message: "Not a card.",
          min_card_like_score: 0.25,
          reject_when: "card_like_score < min_card_like_score",
        },
        screen_detected: {
          user_message: "That is a screen.",
          screen_score_threshold: 0.4,
        },
        holder_detected: {
          user_message: "Take it out of the holder.",
          threshold: 0.35,
          reject_if: "holder_score >= threshold",
        },
      },
    });
    expect(parsed.placeholder).toBe(false);
    expect(parsed.must_not_reject).toEqual(["holo_foil", "tilt"]);
    expect(parsed.checks.not_card_like.threshold).toBe(0.25);
    expect(parsed.checks.not_card_like.op).toBe("lt");
    expect(parsed.checks.screen_detected.threshold).toBe(0.4);
    expect(parsed.checks.screen_detected.op).toBe("gte");
    expect(parsed.checks.holder_detected.threshold).toBe(0.35);
    expect(cvPrecheckReasons({ ...SAMPLE, card_like_score: 0.1 }, parsed)).toEqual(["not_card_like"]);
    expect(cvPrecheckReasons({ ...SAMPLE, screen_score: 0.5 }, parsed)).toEqual(["screen_detected"]);
    expect(cvPrecheckReasons({ ...SAMPLE, holder_score: 0.4 }, parsed)).toEqual(["holder_detected"]);
    expect(cvPrecheckUserMessage(["screen_detected"], parsed)).toBe("That is a screen.");
  });

  it("prefers cv_precheck user_message over not_a_card in retakeUserMessage", () => {
    expect(retakeUserMessage(["not_a_card", "screen_detected"])).toBe(
      PLACEHOLDER_CV_PRECHECKS.checks.screen_detected.user_message,
    );
    expect(compareCvPrecheck(0.2, "lt", 0.3)).toBe(true);
    expect(compareCvPrecheck(0.2, "gte", 0.3)).toBe(false);
  });
});
