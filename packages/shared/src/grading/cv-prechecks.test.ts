import { describe, expect, it } from "vitest";
import {
  CV_PRECHECK_MUST_NOT_REJECT,
  CV_PRECHECK_REASON_IDS,
  PASSING_PRECHECK,
  CARD_LIKE_FRAME_TOUCH_PCT,
  combinePrechecks,
  cvPrecheckUserMessage,
  firstFailingReason,
  frameMarginPctFromQuad,
  parseCvPrechecks,
} from "./cv-prechecks";
import { GRADE_RULES, cvPrechecks, enclosedVetoFloorEnabled, retakeUserMessage } from "./grade-rules";

describe("cv_prechecks from grade-rules.json", () => {
  it("types skip_vision_call_on_fail, order, normalization, policy, input, missing_block, checks, must_not_reject", () => {
    const cfg = cvPrechecks();
    expect(cfg.skip_vision_call_on_fail).toBe(true);
    expect(cfg.order).toEqual(["card_like", "screen_moire", "holder_plastic"]);
    expect(cfg.normalization.long_edge_px).toBe(512);
    expect(cfg.normalization.luma_weights).toEqual([0.299, 0.587, 0.114]);
    expect(cfg.normalization.card_mm).toEqual({ width: 63.5, height: 88.9 });
    expect(cfg.input.path).toBe("findings.precheck");
    expect(cfg.input.fields?.card_like).toEqual([
      "quad_detected",
      "aspect_error_pct",
      "print_energy",
      "colorfulness",
      "outline_confident",
      "frame_margin_pct",
    ]);
    expect(cfg.missing_block.reason_id).toBe("precheck_missing");
    expect(cfg.missing_block.user_message).toBeTruthy();
    expect(cfg.policy.toLowerCase()).toMatch(/false reject of a real card is worse/);
    const byId = Object.fromEntries(cfg.checks.map((c) => [c.id, c]));
    expect(byId.card_like?.reason_id).toBe("precheck_not_card_like");
    expect(byId.screen_moire?.reason_id).toBe("precheck_screen");
    expect(byId.holder_plastic?.reason_id).toBe("precheck_holder");
    expect(byId.screen_moire?.threshold).toBe(0.06);
    expect(byId.screen_moire?.direction).toBe("greater_than");
    expect(byId.holder_plastic?.threshold).toEqual({
      min_signals: 2,
      require_outer_or_label: 1,
      inner_peak_abs_frac: 0.01,
      gap_frac_min: 0.018,
      gap_frac_max: 0.25,
      gap_std_max_frac: 0.04,
      min_sides: 3,
      band_print_energy_max: 12,
      band_colorfulness_max: 15,
      peak_grad_min: 4,
    });
    expect(byId.holder_plastic?.measurement.toLowerCase()).toMatch(/outside the fitted card/);
    expect(byId.holder_plastic?.measurement).toMatch(/require_outer_or_label/);
    expect(byId.holder_plastic?.measurement).toMatch(/Rec\.601 luma >= 250/);
    expect(byId.holder_plastic?.measurement).toMatch(/isGlarePixel is unchanged/);
    expect(byId.holder_plastic?.measurement).not.toMatch(/same definition as card-vision\.ts isGlarePixel/);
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
      "precheck_card_not_found",
      "precheck_sleeve_band",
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
    expect(
      firstFailingReason(
        {
          ...PASSING_PRECHECK,
          holder_plastic: {
            rigid_outer_edge: false,
            double_outline: true,
            edge_specular_bands: true,
            slab_label: false,
            signal_count: 2,
          },
        },
        rules,
      ),
    ).toBeNull();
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

  it("combinePrechecks keeps quad_source frame only when every face used the frame", () => {
    const frame = {
      ...PASSING_PRECHECK,
      card_like: { ...PASSING_PRECHECK.card_like, quad_source: "frame" as const },
    };
    const fitted = {
      ...PASSING_PRECHECK,
      card_like: { ...PASSING_PRECHECK.card_like, quad_source: "fitted" as const },
    };
    expect(combinePrechecks([frame, frame]).card_like.quad_source).toBe("frame");
    expect(combinePrechecks([frame, fitted]).card_like.quad_source).toBe("fitted");
    expect(combinePrechecks([fitted]).card_like.quad_source).toBe("fitted");
    expect(combinePrechecks([PASSING_PRECHECK]).card_like.quad_source).toBeUndefined();
  });

  it("an explicit outline_confident=false is the specific card-not-found retake, not 'not a trading card'", () => {
    const rules = { cv_prechecks: cvPrechecks() };
    const unsure = { ...PASSING_PRECHECK, card_like: { ...PASSING_PRECHECK.card_like, outline_confident: false } };
    expect(firstFailingReason(unsure, rules)).toBe("precheck_card_not_found");
    expect(CV_PRECHECK_REASON_IDS).toContain("precheck_card_not_found");
    expect(cvPrecheckUserMessage(["precheck_card_not_found"], cvPrechecks())).toMatch(/four edges/);
    expect(cvPrecheckUserMessage(["precheck_card_not_found"], cvPrechecks())).not.toMatch(/doesn't look like a trading card/);
    // Missing or true keeps the old behaviour (stored findings and goldens unchanged).
    expect(firstFailingReason(PASSING_PRECHECK, rules)).toBeNull();
    const sure = { ...PASSING_PRECHECK, card_like: { ...PASSING_PRECHECK.card_like, outline_confident: true } };
    expect(firstFailingReason(sure, rules)).toBeNull();
  });

  it("reports an unconfirmed outline only after the other checks (exact reasons)", () => {
    const rules = { cv_prechecks: cvPrechecks() };
    const unsure = { ...PASSING_PRECHECK.card_like, outline_confident: false };
    // Unconfirmed + not card-shaped, but not on the frame: keep not_card_like.
    expect(
      firstFailingReason(
        { ...PASSING_PRECHECK, card_like: { ...unsure, aspect_error_pct: 30, frame_margin_pct: 2.7 } },
        rules,
      ),
    ).toBe("precheck_not_card_like");
    // Frame-touching unconfirmed outline that is also not card-shaped: edges wording.
    expect(
      firstFailingReason(
        { ...PASSING_PRECHECK, card_like: { ...unsure, aspect_error_pct: 30, frame_margin_pct: 0.24 } },
        rules,
      ),
    ).toBe("precheck_card_not_found");
    // A screen with an unconfirmed outline is still a screen.
    expect(
      firstFailingReason({ ...PASSING_PRECHECK, card_like: unsure, screen_moire: { grid_score: 0.5 } }, rules),
    ).toBe("precheck_screen");
    // Otherwise card-like: couldn't find the card edges, with its own copy.
    expect(firstFailingReason({ ...PASSING_PRECHECK, card_like: unsure }, rules)).toBe("precheck_card_not_found");
    expect(retakeUserMessage(["precheck_card_not_found"])).toMatch(/couldn't find all four edges/);
    // Never invite a tight crop (round 4): the whole card with space around all four edges.
    expect(retakeUserMessage(["precheck_card_not_found"])).toMatch(/keep the whole card in the frame with a little space around all four edges\.$/);
  });

  it("fitted unconfirmed fallback that touches the frame (Scan A: 0.24%) is card_not_found", () => {
    const rules = { cv_prechecks: cvPrechecks() };
    const scanA = {
      ...PASSING_PRECHECK,
      card_like: {
        ...PASSING_PRECHECK.card_like,
        quad_detected: true,
        aspect_error_pct: 41.87,
        quad_source: "fitted" as const,
        outline_confident: false,
        frame_margin_pct: 0.24,
      },
    };
    expect(firstFailingReason(scanA, rules)).toBe("precheck_card_not_found");
    expect(retakeUserMessage(["precheck_card_not_found"])).toMatch(/couldn't find all four edges/);
    expect(retakeUserMessage(["precheck_card_not_found"])).not.toMatch(/doesn't look like a trading card/);
    // A confident (or missing-confidence) outline with the same aspect is still not_card_like.
    expect(
      firstFailingReason(
        { ...PASSING_PRECHECK, card_like: { ...PASSING_PRECHECK.card_like, aspect_error_pct: 41.87, outline_confident: true } },
        rules,
      ),
    ).toBe("precheck_not_card_like");
    expect(
      firstFailingReason({ ...PASSING_PRECHECK, card_like: { ...PASSING_PRECHECK.card_like, aspect_error_pct: 41.87 } }, rules),
    ).toBe("precheck_not_card_like");
  });

  it("a non-card or monitor with unused margin of 2.7% or more stays not_card_like", () => {
    const rules = { cv_prechecks: cvPrechecks() };
    const monitor = {
      ...PASSING_PRECHECK,
      card_like: {
        ...PASSING_PRECHECK.card_like,
        quad_detected: true,
        aspect_error_pct: 41.87,
        quad_source: "fitted" as const,
        outline_confident: false,
        frame_margin_pct: 2.7,
      },
    };
    expect(firstFailingReason(monitor, rules)).toBe("precheck_not_card_like");
    expect(retakeUserMessage(["precheck_not_card_like"])).toMatch(/doesn't look like a trading card/);
    expect(
      firstFailingReason(
        { ...monitor, card_like: { ...monitor.card_like, frame_margin_pct: 16 } },
        rules,
      ),
    ).toBe("precheck_not_card_like");
  });

  it("frame_margin_pct is the unused border around the quad as a percent of the short side", () => {
    expect(CARD_LIKE_FRAME_TOUCH_PCT).toBe(1);
    expect(frameMarginPctFromQuad([{ x: 0, y: 0 }, { x: 1104, y: 0 }, { x: 1104, y: 2399 }, { x: 0, y: 2399 }], 1105, 2400)).toBe(0);
    const inset = 0.0024 * 1105;
    expect(
      frameMarginPctFromQuad(
        [
          { x: inset, y: inset },
          { x: 1104 - inset, y: inset },
          { x: 1104 - inset, y: 2399 - inset },
          { x: inset, y: 2399 - inset },
        ],
        1105,
        2400,
      ),
    ).toBeCloseTo(0.24, 2);
    const a = { ...PASSING_PRECHECK, card_like: { ...PASSING_PRECHECK.card_like, frame_margin_pct: 0.24 } };
    const b = { ...PASSING_PRECHECK, card_like: { ...PASSING_PRECHECK.card_like, frame_margin_pct: 8 } };
    expect(combinePrechecks([a, b]).card_like.frame_margin_pct).toBe(0.24);
  });

  it("combines outline_confident conservatively and reports a located source", () => {
    const located = { ...PASSING_PRECHECK, card_like: { ...PASSING_PRECHECK.card_like, quad_source: "located" as const, outline_confident: true } };
    const unsure = { ...PASSING_PRECHECK, card_like: { ...PASSING_PRECHECK.card_like, quad_source: "fitted" as const, outline_confident: false } };
    expect(combinePrechecks([located, located]).card_like.outline_confident).toBe(true);
    expect(combinePrechecks([located, unsure]).card_like.outline_confident).toBe(false);
    expect(combinePrechecks([located, unsure]).card_like.quad_source).toBe("located");
    expect(combinePrechecks([PASSING_PRECHECK]).card_like.outline_confident).toBeUndefined();
  });

  it("sleeve band (on by default): its own retake and exact copy, only on an unconfirmed outline", () => {
    const rules = { cv_prechecks: cvPrechecks() };
    const copy = "If the card is in a sleeve or holder, take it out. Otherwise, try a darker background.";
    expect(GRADE_RULES.sleeve_band?.enabled).toBe(true);
    expect(GRADE_RULES.sleeve_band?.notes).toContain("enabled per Alex 2026-12-06");
    expect(GRADE_RULES.sleeve_band?.checked_date).toBe("2026-12-07");
    expect(GRADE_RULES.sleeve_band?.status).toBe("assumption");
    expect(CV_PRECHECK_REASON_IDS).toContain("precheck_sleeve_band");
    const band = (extra: Record<string, unknown>) => ({
      ...PASSING_PRECHECK,
      card_like: { ...PASSING_PRECHECK.card_like, ...extra },
    });
    expect(firstFailingReason(band({ outline_confident: false, sleeve_band: true }), rules)).toBe("precheck_sleeve_band");
    expect(cvPrecheckUserMessage(["precheck_sleeve_band"], cvPrechecks())).toBe(copy);
    expect(retakeUserMessage(["precheck_sleeve_band"], GRADE_RULES)).toBe(copy);
    expect(firstFailingReason(band({ outline_confident: false, sleeve_band: false }), rules)).toBe("precheck_card_not_found");
    expect(firstFailingReason(band({ outline_confident: true, sleeve_band: true }), rules)).toBeNull();
    // A screen keeps its own reason.
    const screen = band({ outline_confident: false, sleeve_band: true });
    screen.screen_moire = { grid_score: 0.5 };
    expect(firstFailingReason(screen, rules)).toBe("precheck_screen");
    const merged = combinePrechecks([PASSING_PRECHECK, band({ outline_confident: false, sleeve_band: true })]);
    expect(merged.card_like.sleeve_band).toBe(true);
    expect(combinePrechecks([PASSING_PRECHECK, PASSING_PRECHECK]).card_like.sleeve_band).toBeUndefined();
  });

  it("enclosed veto floor is an off-by-default assumption", () => {
    const g = GRADE_RULES.enclosed_veto_floor;
    expect(g?.enabled).toBe(false);
    expect(g?.full_support).toBe(0.75);
    expect(g?.status).toBe("assumption");
    expect(g?.notes).toContain("TENCHECK_ENCLOSED_VETO_FLOOR");
    expect(g?.notes).toMatch(/default OFF/i);
    expect(g?.notes).toContain("no Python port");
    expect(enclosedVetoFloorEnabled()).toBe(false);
    expect(
      enclosedVetoFloorEnabled({
        ...GRADE_RULES,
        enclosed_veto_floor: { ...GRADE_RULES.enclosed_veto_floor!, enabled: true },
      }),
    ).toBe(true);
  });
});
