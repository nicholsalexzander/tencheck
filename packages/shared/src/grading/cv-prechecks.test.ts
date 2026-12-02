import { describe, expect, it } from "vitest";
import {
  CV_PRECHECK_MUST_NOT_REJECT,
  CV_PRECHECK_REASON_IDS,
  PASSING_PRECHECK,
  cvPrecheckUserMessage,
  firstFailingReason,
  parseCvPrechecks,
} from "./cv-prechecks";
import { GRADE_RULES, cvPrechecks, retakeUserMessage } from "./grade-rules";

describe("cv_prechecks from grade-rules.json", () => {
  it("types skip_vision_call_on_fail, order, normalization, policy, input, missing_block, checks, must_not_reject", () => {
    const cfg = cvPrechecks();
    expect(cfg.skip_vision_call_on_fail).toBe(true);
    expect(cfg.order).toEqual(["card_like", "screen_moire", "holder_plastic"]);
    expect(cfg.normalization.long_edge_px).toBe(512);
    expect(cfg.normalization.luma_weights).toEqual([0.299, 0.587, 0.114]);
    expect(cfg.normalization.card_mm).toEqual({ width: 63.5, height: 88.9 });
    expect(cfg.input.path).toBe("findings.precheck");
    expect(cfg.input.fields?.card_like).toEqual(["quad_detected", "aspect_error_pct", "print_energy", "colorfulness"]);
    expect(cfg.missing_block.reason_id).toBe("precheck_missing");
    expect(cfg.missing_block.user_message).toBeTruthy();
    expect(cfg.policy.toLowerCase()).toMatch(/false reject of a real card is worse/);
    const byId = Object.fromEntries(cfg.checks.map((c) => [c.id, c]));
    expect(byId.card_like?.reason_id).toBe("precheck_not_card_like");
    expect(byId.screen_moire?.reason_id).toBe("precheck_screen");
    expect(byId.holder_plastic?.reason_id).toBe("precheck_holder");
    expect(byId.screen_moire?.threshold).toBe(0.06);
    expect(byId.screen_moire?.direction).toBe("greater_than");
    expect(byId.holder_plastic?.threshold).toBe(2);
    expect(byId.card_like?.threshold).toEqual({
      aspect_error_pct_max: 20,
      print_energy_min: 1.5,
      colorfulness_min: 3,
    });
    expect(byId.card_like?.user_message).toMatch(/trading card/);
    expect(byId.card_like?.user_message).not.toMatch(/PSA/i);
    expect(cfg.must_not_reject.map((x) => x.case)).toEqual([...CV_PRECHECK_MUST_NOT_REJECT]);
    expect(CV_PRECHECK_REASON_IDS).toEqual([
      "precheck_not_card_like",
      "precheck_screen",
      "precheck_holder",
      "precheck_missing",
    ]);
    expect(GRADE_RULES.cv_prechecks).toBeTruthy();
  });

  it("does not strip user_message", () => {
    const parsed = parseCvPrechecks(GRADE_RULES.cv_prechecks);
    for (const c of parsed.checks) {
      expect(c.user_message.length).toBeGreaterThan(10);
    }
    expect(parsed.missing_block.user_message.length).toBeGreaterThan(10);
  });

  it("first_failing_reason order matches Python", () => {
    const rules = { cv_prechecks: cvPrechecks() };
    const pre = {
      card_like: { quad_detected: false, aspect_error_pct: 50, print_energy: 0, colorfulness: 0 },
      screen_moire: { grid_score: 0.5 },
      holder_plastic: {
        rigid_outer_edge: true,
        double_outline: true,
        edge_specular_bands: true,
        slab_label: false,
        signal_count: 3,
      },
    };
    expect(firstFailingReason(pre, rules)).toBe("precheck_not_card_like");
    pre.card_like = { ...PASSING_PRECHECK.card_like };
    expect(firstFailingReason(pre, rules)).toBe("precheck_screen");
    pre.screen_moire = { grid_score: 0.01 };
    expect(firstFailingReason(pre, rules)).toBe("precheck_holder");
    expect(firstFailingReason(null, rules)).toBe("precheck_missing");
    expect(firstFailingReason(undefined, rules)).toBe("precheck_missing");
    expect(firstFailingReason(PASSING_PRECHECK, rules)).toBeNull();
  });

  it("exposes JSON user_message for each reason_id", () => {
    const cfg = cvPrechecks();
    expect(cvPrecheckUserMessage(["precheck_screen"], cfg)).toBe(
      cfg.checks.find((c) => c.id === "screen_moire")?.user_message,
    );
    expect(retakeUserMessage(["precheck_not_card_like"])).toBe(
      cfg.checks.find((c) => c.id === "card_like")?.user_message,
    );
    expect(retakeUserMessage(["precheck_missing"])).toBe(cfg.missing_block.user_message);
    expect(retakeUserMessage(["precheck_holder"])).not.toMatch(/PSA/i);
  });
});
