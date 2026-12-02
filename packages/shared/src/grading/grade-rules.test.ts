import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import bundled from "./grade-rules.json";
import { GRADE_RULES, backCenteringDisplayLabel, cvPrechecks, parseGradeRules, provenanceSchema } from "./grade-rules";
import { PLACEHOLDER_CV_PRECHECKS } from "./cv-prechecks";

const here = dirname(fileURLToPath(import.meta.url));

describe("grade-rules.json 1.0.0", () => {
  it("validates at load and matches grading-eval/rules/grade-rules.json", () => {
    const parsed = parseGradeRules(bundled);
    expect(parsed.schema_version).toBe("grade-rules/1.0.0");
    const lead = JSON.parse(
      readFileSync(join(here, "../../../../grading-eval/rules/grade-rules.json"), "utf8"),
    );
    expect(bundled).toEqual(lead);
    expect(GRADE_RULES.retake_rules.find((r) => r.id === "finding_confidence")?.threshold).toBe(0.8);
    expect(GRADE_RULES.retake_rules.find((r) => r.id === "range_too_wide")?.threshold).toBe(1.0);
    const notACard = GRADE_RULES.retake_rules.find((r) => r.id === "not_a_card");
    expect(notACard?.threshold).toBe(0.8);
    expect(notACard?.user_message).toBe(
      "This doesn't look like a loose trading card. Please photograph one real card, out of any sleeve, toploader or slab, and not a screen or a printout.",
    );
    expect(GRADE_RULES.findings_schema.is_trading_card.required).toBe(true);
    expect(GRADE_RULES.algorithm.range.certain_confidence).toBe(0.9);
    expect(GRADE_RULES.graders.sgc.steps).toHaveLength(15);
    expect(GRADE_RULES.graders.sgc.back_centering?.display_label).toBe(
      "SGC back centering: TenCheck interpretation",
    );
    expect(GRADE_RULES.graders.sgc.back_centering?.back_limits).toEqual({
      "10 PRI": 50,
      "10 GM": 75,
      "9.5": 75,
      "9_through_1.5": 90,
      "1": null,
    });
    // Grading Lead has not landed cv_prechecks yet; plumbing uses the in-code placeholder.
    if ((GRADE_RULES as { cv_prechecks?: unknown }).cv_prechecks == null) {
      expect(cvPrechecks().placeholder).toBe(true);
      expect(cvPrechecks().checks.screen_detected.threshold).toBe(PLACEHOLDER_CV_PRECHECKS.checks.screen_detected.threshold);
    }
  });

  it("exposes the SGC back-centering label from JSON and hides it for PSA/CGC", () => {
    const fromJson = GRADE_RULES.graders.sgc.back_centering?.display_label;
    expect(fromJson).toBe("SGC back centering: TenCheck interpretation");
    expect(backCenteringDisplayLabel("SGC")).toBe(fromJson);
    expect(backCenteringDisplayLabel("PSA")).toBeNull();
    expect(backCenteringDisplayLabel("CGC")).toBeNull();
  });

  it("requires provenance fields and matching interpretation", () => {
    const ok = provenanceSchema.safeParse({
      status: "assumption",
      interpretation: true,
      source_url: "tencheck:design-assumption",
      checked_date: "2026-12-01",
    });
    expect(ok.success).toBe(true);
    expect(
      provenanceSchema.safeParse({
        status: "published",
        interpretation: true,
        source_url: "https://example.com",
        checked_date: "2026-12-01",
      }).success,
    ).toBe(false);
    expect(
      provenanceSchema.safeParse({
        status: "published",
        interpretation: false,
        source_url: "https://example.com",
        checked_date: "12/01/2026",
      }).success,
    ).toBe(false);
    for (const rule of GRADE_RULES.retake_rules) {
      expect(rule.interpretation).toBe(rule.status === "assumption");
    }
  });

  it("publishes only centering; corner/edge/surface limits are assumptions with quotes", () => {
    for (const g of Object.values(GRADE_RULES.graders)) {
      for (const step of g.steps) {
        expect(step.corners.status).toBe("assumption");
        expect(step.corners.interpretation).toBe(true);
        expect(step.edges.status).toBe("assumption");
        expect(step.edges.interpretation).toBe(true);
        expect(step.surface.status).toBe("assumption");
        expect(step.surface.interpretation).toBe(true);
        expect(step.corners.basis_quote || step.definition_quote).toBeTruthy();
      }
    }
  });
});
