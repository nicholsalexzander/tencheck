/**
 * Port of grading-eval/rules/test_grade_rules.py golden cases.
 * The Python file remains the Grading Lead's source of truth and runs in CI.
 */
import { describe, expect, it } from "vitest";
import { GRADE_RULES, parseGradeRules } from "./grade-rules";
import { defaultFindings, passingPhoto, type GradeFindings } from "./findings";
import { RULES_ENGINE, evaluateFindings, estimateFromEngine } from "./engine";
import { provenanceObjects } from "./grade-rules";
import bundled from "./grade-rules.json";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

function clean(front = 50.3, back = 50.4, conf = 0.95): GradeFindings {
  const ax = (v: number) => ({ value: v, confidence: 0.95, uncertainty_points: 0.3 });
  return defaultFindings({
    centering: {
      front_lr: ax(front),
      front_tb: ax(50.1),
      back_lr: ax(back),
      back_tb: ax(50.2),
    },
    corners: (["top_left", "top_right", "bottom_left", "bottom_right"] as const).map((position) => ({
      position,
      severity: "none",
      type: "none",
      confidence: conf,
    })),
    edges: (["top", "bottom", "left", "right"] as const).map((position) => ({
      position,
      severity: "none",
      type: "none",
      confidence: conf,
    })),
    surface: [],
    surface_scan_confidence: { front: conf, back: conf },
    cut: { diamond_cut: "none", confidence: conf },
  });
}

function G(grader: "psa" | "cgc" | "sgc", f: GradeFindings) {
  return RULES_ENGINE.grade(grader, f);
}

describe("grade-rules.json 1.0.0", () => {
  it("validates at load and matches the Grading Lead drop path", () => {
    const parsed = parseGradeRules(bundled);
    expect(parsed.schema_version).toBe("grade-rules/1.0.0");
    const here = dirname(fileURLToPath(import.meta.url));
    const leadPath = join(here, "../../../../grading-eval/rules/grade-rules.json");
    const lead = JSON.parse(readFileSync(leadPath, "utf8")) as typeof bundled;
    expect(bundled).toEqual(lead);
  });

  it("has the Lead top-level keys", () => {
    for (const k of [
      "schema_version",
      "generated_date",
      "binding_rule",
      "status_semantics",
      "severity_order",
      "diamond_cut_order",
      "findings_schema",
      "retake_rules",
      "graders",
      "algorithm",
      "disclaimer",
    ]) {
      expect(k in GRADE_RULES).toBe(true);
    }
    expect(GRADE_RULES.disclaimer).toMatch(/Not affiliated with PSA\/Collectors, CGC or SGC/);
    expect(GRADE_RULES.retake_rules.find((r) => r.id === "finding_confidence")?.threshold).toBe(0.8);
  });

  it("never uses Gold Label and keeps Perfect 10 unassignable", () => {
    for (const g of Object.values(GRADE_RULES.graders)) {
      for (const s of g.steps) {
        expect(s.label).not.toMatch(/Gold/);
        expect(s.label).not.toMatch(/Perfect/);
      }
    }
    expect(GRADE_RULES.graders.psa.numeric_steps).not.toContain(9.5);
    expect(GRADE_RULES.graders.psa.half_grades.no_9_5).toBe(true);
  });

  it("keeps published centering values", () => {
    const psa = Object.fromEntries(GRADE_RULES.graders.psa.steps.map((s) => [s.grade, s.centering]));
    expect([psa[10]?.front_max, psa[10]?.back_max]).toEqual([55, 75]);
    expect([psa[9]?.front_max, psa[9]?.back_max]).toEqual([60, 90]);
    expect([psa[6]?.front_max, psa[5]?.front_max, psa[3]?.front_max]).toEqual([80, 85, 90]);
    const cgc = Object.fromEntries(GRADE_RULES.graders.cgc.steps.map((s) => [s.label, s.centering]));
    expect([cgc["Gem Mint 10"]?.front_max, cgc["Gem Mint 10"]?.back_max, cgc["Gem Mint 10"]?.status]).toEqual([
      55,
      75,
      "published",
    ]);
    expect([cgc["Pristine 10"]?.front_max, cgc["Pristine 10"]?.back_max]).toEqual([50, 50]);
    expect([cgc["Mint 9"]?.front_max, cgc["Mint 9"]?.back_max, cgc["Mint 9"]?.status]).toEqual([
      60,
      90,
      "published",
    ]);
    expect([cgc["Excellent+ 5.5"]?.front_max, cgc["Excellent+ 5.5"]?.back_max]).toEqual([75, 90]);
    expect([cgc["Excellent 5"]?.front_max, cgc["Excellent 5"]?.back_max]).toEqual([75, 90]);
    const sgc = Object.fromEntries(
      GRADE_RULES.graders.sgc.steps.filter((s) => s.grade !== 10).map((s) => [s.grade, s.centering.front_max]),
    );
    expect([9, 8, 7, 6, 5, 4, 3, 2, 1.5].map((g) => sgc[g])).toEqual([60, 65, 70, 75, 80, 85, 90, 90, 90]);
  });

  it("marks SGC centering as interpretation on both faces (except Poor 1)", () => {
    for (const s of GRADE_RULES.graders.sgc.steps) {
      expect(s.centering.interpretation).toBe(true);
      if (s.label.startsWith("10 PRI")) {
        expect([s.centering.front_max, s.centering.back_max]).toEqual([50, 50]);
      } else if (s.grade === 10 || s.grade === 9.5) {
        expect([s.centering.front_max, s.centering.back_max]).toEqual([55, 75]);
      } else if (s.grade === 1) {
        expect(s.centering.front_max).toBeNull();
        expect(s.centering.back_max).toBeNull();
      } else {
        expect(s.centering.back_max).toBe(90);
      }
    }
  });
});

describe("golden findings (port of test_grade_rules.py)", () => {
  function assertGrade(f: GradeFindings, expectMap: Record<string, [number, string]>) {
    for (const [grader, [grade, labelStart]] of Object.entries(expectMap)) {
      const out = G(grader as "psa" | "cgc" | "sgc", f);
      expect(out.status, JSON.stringify(out)).toBe("graded");
      expect(out.grade, JSON.stringify(out)).toBe(grade);
      expect(out.label?.startsWith(labelStart), `${out.label} vs ${labelStart}`).toBe(true);
      expect(out.range!.low).toBeLessThanOrEqual(out.grade!);
      expect(out.range!.high).toBeGreaterThanOrEqual(out.grade!);
      expect(out.validated).toBe(false);
    }
  }

  it("flawless 50/50", () => {
    assertGrade(clean(), {
      psa: [10, "GEM-MT 10"],
      cgc: [10, "Pristine 10"],
      sgc: [10, "10 PRI"],
    });
  });

  it("54/46 clean is gem not pristine", () => {
    assertGrade(clean(54, 70), {
      psa: [10, "GEM-MT 10"],
      cgc: [10, "Gem Mint 10"],
      sgc: [10, "10 GM"],
    });
  });

  it("back 80/20", () => {
    // PSA/CGC enforce a 75/25 back for 10; CGC 9.5 inherits 75/25 (assumption) -> 9;
    // SGC now caps the back the same way (Alex 2026-12-01) -> 9, not 10 GM
    assertGrade(clean(52, 80), {
      psa: [9, "MINT 9"],
      cgc: [9, "Mint 9"],
      sgc: [9, "9 Mint"],
    });
  });

  it("front 58", () => {
    assertGrade(clean(58, 60), {
      psa: [9, "MINT 9"],
      cgc: [9, "Mint 9"],
      sgc: [9, "9 Mint"],
    });
  });

  it("two slight corners", () => {
    const f = clean(52, 55);
    f.corners[0]!.severity = "slight";
    f.corners[0]!.type = "whitening";
    f.corners[1]!.severity = "slight";
    f.corners[1]!.type = "whitening";
    assertGrade(f, {
      psa: [8.5, "NM-MT 8"],
      cgc: [10, "Gem Mint 10"],
      sgc: [9.5, "9.5"],
    });
  });

  it("light crease", () => {
    const f = clean(52, 55);
    f.surface.push({ type: "crease", face: "front", severity: "minor", count: 1, confidence: 0.93 });
    assertGrade(f, {
      psa: [4.5, "VG-EX 4"],
      cgc: [4.5, "VG/Ex+"],
      sgc: [4.5, "4 VG/EX"],
    });
  });

  it("PSA MK qualifier, no half", () => {
    const f = clean(52, 55);
    f.surface.push({ type: "writing", face: "back", severity: "minor", count: 1, confidence: 0.93 });
    const out = G("psa", f);
    expect([out.grade, out.qualifiers]).toEqual([10, ["MK"]]);
    expect(G("cgc", f).grade).toBe(2.5);
  });

  it("off-center front 72", () => {
    assertGrade(clean(72, 60), {
      psa: [6, "EX-MT 6"],
      cgc: [6.5, "Ex/NM+ 6.5"],
      sgc: [6, "6 EX/NM"],
    });
  });

  it("missing corner piece is poor", () => {
    const f = clean();
    f.corners[0]!.severity = "severe";
    f.corners[0]!.type = "missing_piece";
    assertGrade(f, {
      psa: [1, "PR 1"],
      cgc: [1, "Poor 1"],
      sgc: [1, "1 Poor"],
    });
  });

  it("centering uncertainty widens range", () => {
    const f = clean(59.5, 60);
    f.centering.front_lr.uncertainty_points = 0.8;
    const out = G("psa", f);
    expect([out.grade, out.range?.low, out.range?.high]).toEqual([9, 8, 9]);
    expect(out.range?.confidence_label).not.toBe("high");
  });

  it("uncertain corner on a PSA 10 asks for a retake", () => {
    const f = clean(54, 70);
    f.corners[0]!.confidence = 0.85;
    const out = G("psa", f);
    expect([out.status, out.reasons]).toEqual(["retake", ["range_too_wide"]]);
    expect(G("cgc", f).grade).toBe(10);
  });

  it("retake rules fire without emitting a grade", () => {
    const cases: Record<string, (f: GradeFindings) => void> = {
      finding_confidence: (f) => {
        f.corners[2]!.confidence = 0.79;
      },
      blur_corner: (f) => {
        f.photo_quality[0]!.corner_blur_laplacian_var_min = 20;
      },
      holder: (f) => {
        f.flags.holder_present = true;
      },
      glare_critical: (f) => {
        f.photo_quality[1]!.glare_in_corner_or_border = true;
      },
      skew: (f) => {
        f.photo_quality[0]!.max_corner_angle_dev_deg = 12;
      },
      centering_uncertainty: (f) => {
        f.centering.front_lr.uncertainty_points = 3;
      },
      missing_face: (f) => {
        f.photo_quality.pop();
      },
      missing_finding: (f) => {
        f.edges.pop();
      },
    };
    for (const [reason, mut] of Object.entries(cases)) {
      for (const grader of ["psa", "cgc", "sgc"] as const) {
        const f = clean();
        mut(f);
        const out = G(grader, f);
        expect(out.status, `${reason} ${grader}`).toBe("retake");
        expect(out.reasons, `${reason} ${grader}`).toContain(reason);
        expect(out).not.toHaveProperty("grade");
      }
    }
  });

  it("alteration returns cannot_grade", () => {
    const f = clean();
    f.flags.alteration_suspected = { value: true, confidence: 0.9 };
    expect(G("psa", f).status).toBe("cannot_grade");
  });

  it("TCG uses CGC tcg centering", () => {
    const f = clean(62, 60);
    f.flags.card_category = "tcg";
    expect(G("cgc", f).grade).toBe(8.5);
  });

  it("is deterministic", () => {
    const f = clean(57, 72);
    f.surface.push({ type: "print_spot", face: "front", severity: "slight", count: 2, confidence: 0.88 });
    const outs = new Set(
      Array.from({ length: 5 }, () => JSON.stringify(G("psa", structuredClone(f)))),
    );
    expect(outs.size).toBe(1);
  });

  it("evaluateFindings exposes {low,high,confidence} per company plus limiting factors", () => {
    const result = evaluateFindings(clean(58, 60));
    expect(result.predictions.PSA.engine_status).toBe("graded");
    expect(result.predictions.PSA).toMatchObject({ low: 9, high: 9 });
    expect(result.predictions.PSA.limiting_factors.length).toBeGreaterThan(0);
    expect(result.predictions.PSA.confidence).toBeLessThan(1);
  });

  it("TCG centering counts as an assumption", () => {
    const f = clean(58, 60);
    const sports = G("cgc", f).range?.confidence ?? 0;
    f.flags.card_category = "tcg";
    const tcg = G("cgc", f);
    expect(tcg.grade).toBe(9);
    expect(tcg.range?.confidence).toBeCloseTo(Math.round(sports * 0.9 * 1000) / 1000, 8);
  });

  it("CGC front 80 uses stricter 75", () => {
    // 5 and 5.5 now take 6's 75/25, so 80/20 is a 4.5 (was 5.5 when they inherited 85)
    assertGrade(clean(80, 60), { cgc: [4.5, "VG/Ex+"] });
  });

  function borderless(front = 50.3, back = 50.4, flagConf = 0.95, nullAxes = false): GradeFindings {
    const f = clean(front, back);
    f.centering.design_borderless = { value: true, confidence: flagConf };
    if (nullAxes) {
      for (const k of ["front_lr", "front_tb", "back_lr", "back_tb"] as const) {
        f.centering[k] = { value: null, confidence: 0, uncertainty_points: 99 };
      }
    }
    return f;
  }

  it("borderless skips centering with no retake", () => {
    const f = borderless(50.3, 50.4, 0.95, true);
    for (const [grader, grade, label] of [
      ["psa", 10, "GEM-MT 10"],
      ["cgc", 10, "Pristine 10"],
      ["sgc", 10, "10 PRI"],
    ] as const) {
      const out = G(grader, f);
      expect(out.status, JSON.stringify(out)).toBe("graded");
      expect(out.grade).toBe(grade);
      expect(out.label?.startsWith(label), `${out.label} vs ${label}`).toBe(true);
      expect(out.notes).toContain("centering not measurable");
      expect(out.caps).not.toHaveProperty("centering");
      expect([out.range?.low, out.range?.high]).toEqual([grade, grade]);
    }
  });

  it("borderless low confidence retakes", () => {
    const f = borderless(50.3, 50.4, 0.85, true);
    for (const grader of ["psa", "cgc", "sgc"] as const) {
      const out = G(grader, f);
      expect(out.status, JSON.stringify(out)).toBe("retake");
      expect(
        out.reasons?.some((r) => r === "centering_confidence" || r === "missing_finding"),
        JSON.stringify(out),
      ).toBe(true);
      expect(out).not.toHaveProperty("grade");
    }
  });

  it("borderless does not inflate from filled 50/50 or use a bad ratio", () => {
    const bad = borderless(80, 80);
    const measured = G("psa", clean(80, 80));
    expect(measured.grade!).toBeLessThan(10);
    const out = G("psa", bad);
    expect(out.status).toBe("graded");
    expect(out.grade).toBe(10);
    expect(out.notes).toContain("centering not measurable");
    expect(out.caps).not.toHaveProperty("centering");
    expect(out.range?.confidence).toBeCloseTo(0.855);
  });

  it("borderless blocks the half-point", () => {
    const f = borderless(52, 55);
    f.corners[0]!.severity = "slight";
    f.corners[0]!.type = "whitening";
    f.corners[1]!.severity = "slight";
    f.corners[1]!.type = "whitening";
    const plain = clean(52, 55);
    plain.corners[0]!.severity = "slight";
    plain.corners[0]!.type = "whitening";
    plain.corners[1]!.severity = "slight";
    plain.corners[1]!.type = "whitening";
    expect(G("psa", plain).grade).toBe(8.5);
    expect(G("psa", f).grade).toBe(8);
    expect(G("psa", f).qualifiers).toEqual([]);
  });

  it("55.4 fails a published 55 centering limit", () => {
    const f = clean();
    f.centering.front_lr.value = 55.4;
    expect(G("psa", f).grade).toBe(9);
    expect(G("psa", f).label).toMatch(/MINT 9/);
  });
});

describe("Lead validators (port of test_grade_rules.py Validate)", () => {
  it("every threshold has provenance", () => {
    let n = 0;
    for (const [path, obj] of provenanceObjects(GRADE_RULES)) {
      n += 1;
      expect(["published", "assumption"], path).toContain(obj.status);
      expect(obj.interpretation, path).toBe(obj.status === "assumption");
      expect(obj.source_url, path).toBeTruthy();
      expect(obj.checked_date, path).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(n).toBeGreaterThan(200);
  });

  it("enums and numbers are valid", () => {
    const sev = GRADE_RULES.severity_order;
    const cuts = GRADE_RULES.diamond_cut_order;
    const stypes = new Set(GRADE_RULES.findings_schema.surface.types);
    const lim = (l: { max_severity: string; max_counts: Record<string, number> }, where: string) => {
      expect(sev, where).toContain(l.max_severity);
      for (const [k, v] of Object.entries(l.max_counts)) {
        expect(sev, where).toContain(k);
        expect(Number.isInteger(v), where).toBe(true);
      }
    };
    for (const [gk, g] of Object.entries(GRADE_RULES.graders)) {
      for (const s of g.steps) {
        const w = `${gk}:${s.label}`;
        expect(g.numeric_steps, w).toContain(s.grade);
        for (const f of ["front_max", "back_max"] as const) {
          const v = s.centering[f];
          expect(v === null || (typeof v === "number" && v >= 50 && v <= 100), w).toBe(true);
        }
        lim(s.corners, w);
        lim(s.edges, w);
        lim(s.surface.default, w);
        for (const [key, l] of Object.entries(s.surface.rules)) {
          expect(stypes.has(key.split("@")[0]!), w).toBe(true);
          lim(l, w);
          if (key.includes("@")) expect(["front", "back"]).toContain(key.split("@")[1]);
        }
        for (const grp of s.surface.groups) {
          for (const t of grp.types) {
            expect(stypes.has(t.split("@")[0]!), w).toBe(true);
          }
        }
        if (s.cut) expect(cuts, w).toContain(s.cut.max);
        for (const t of s.forbidden_corner_types ?? []) {
          expect(GRADE_RULES.findings_schema.corners.types).toContain(t);
        }
      }
    }
  });
});

describe("estimateFromEngine product envelope", () => {
  it("omits grade_range and most_likely on a retake", () => {
    const f = clean();
    f.photo_quality.pop();
    const result = evaluateFindings(f);
    const est = estimateFromEngine({
      findings: f,
      result,
      grader: "PSA",
      cardName: "Front only",
      cardCategory: "pokemon",
    });
    expect(est.reshoot_required).toBe(true);
    expect(est.grade_range).toBeUndefined();
    expect(est.most_likely).toBeUndefined();
    expect(est.subgrades).toBeUndefined();
    expect(est.confidence).toBeUndefined();
  });

  it("omits subgrades, confidence, and numbers on cannot_grade", () => {
    const f = clean();
    f.flags.alteration_suspected = { value: true, confidence: 0.95 };
    const result = evaluateFindings(f);
    const est = estimateFromEngine({
      findings: f,
      result,
      grader: "PSA",
      cardName: "Trimmed",
      cardCategory: "sports",
    });
    expect(result.cannot_grade).toBe(true);
    expect(est.ungradable_risk?.flagged).toBe(true);
    expect(est.grade_range).toBeUndefined();
    expect(est.most_likely).toBeUndefined();
    expect(est.subgrades).toBeUndefined();
    expect(est.confidence).toBeUndefined();
    expect(est.photo_quality.summary).toMatch(/suspected alteration/i);
    expect(est.photo_quality.summary).not.toMatch(/Recapture using the on-screen guides/i);
  });

  it("displays an unmeasured face as not measured, not 50/50", () => {
    const f = clean();
    f.centering.back_lr = { value: null, confidence: 0, uncertainty_points: 99 };
    f.centering.back_tb = { value: null, confidence: 0, uncertainty_points: 99 };
    const result = evaluateFindings(f);
    expect(result.centering.back_lr).toBeNull();
    expect(result.centering.back_tb).toBeNull();
    expect(result.centering.back_worse).toBeNull();
    expect(result.centering.measurable).toBe(false);
    expect(result.centering.notes).toMatch(/not measured/i);
    expect(result.centering.notes).not.toMatch(/50\/50/);
  });

  it("missing cut and alteration are missing_findings", () => {
    const f = clean();
    f.cut = undefined;
    const cgc = G("cgc", f);
    expect(cgc.status).toBe("retake");
    expect(cgc.reasons).toEqual(["missing_finding"]);
    expect(cgc).not.toHaveProperty("grade");
    expect(G("psa", f).status).toBe("graded");
    const g = clean();
    const { alteration_suspected: _omit, ...flags } = g.flags;
    g.flags = flags;
    for (const grader of ["psa", "cgc", "sgc"] as const) {
      expect(G(grader, g).status).toBe("retake");
      expect(G(grader, g).reasons).toContain("missing_finding");
    }
  });

  it("fires a surface multi-defect group limit for scratch+scuff on one face", () => {
    const one = clean();
    one.surface = [
      { type: "scratch", face: "front", severity: "slight", count: 1, confidence: 0.95 },
    ];
    const two = clean();
    two.surface = [
      { type: "scratch", face: "front", severity: "slight", count: 1, confidence: 0.95 },
      { type: "scuff", face: "front", severity: "slight", count: 1, confidence: 0.95 },
    ];
    expect(G("cgc", two).grade!).toBeLessThan(G("cgc", one).grade!);
    expect(G("cgc", one).grade).toBeGreaterThanOrEqual(9);
  });

  it("sets reshoot_required when the selected grader retakes even if others grade", () => {
    const f = clean(54, 70);
    f.corners[0]!.confidence = 0.85;
    expect(G("psa", f).status).toBe("retake");
    expect(G("cgc", f).status).toBe("graded");
    const psa = evaluateFindings(f, GRADE_RULES, [], "PSA");
    const cgc = evaluateFindings(f, GRADE_RULES, [], "CGC");
    expect(psa.retake.required).toBe(true);
    expect(cgc.retake.required).toBe(false);
    const estPsa = estimateFromEngine({
      findings: f,
      result: psa,
      grader: "PSA",
      cardName: "Selected PSA retake",
      cardCategory: "sports",
    });
    expect(estPsa.reshoot_required).toBe(true);
    expect(estPsa.grade_range).toBeUndefined();
    const estCgc = estimateFromEngine({
      findings: f,
      result: cgc,
      grader: "CGC",
      cardName: "Selected CGC grade",
      cardCategory: "sports",
    });
    expect(estCgc.reshoot_required).toBe(false);
    expect(estCgc.grade_range).toEqual({ low: 10, high: 10 });
  });

  it("keeps SGC 9.5 instead of snapping it to 9", () => {
    const f = clean(52, 55);
    f.corners[0]!.severity = "slight";
    f.corners[0]!.type = "whitening";
    f.corners[1]!.severity = "slight";
    f.corners[1]!.type = "whitening";
    expect(G("sgc", f).grade).toBe(9.5);
    const result = evaluateFindings(f, GRADE_RULES, [], "SGC");
    const est = estimateFromEngine({
      findings: f,
      result,
      grader: "SGC",
      cardName: "SGC 9.5",
      cardCategory: "sports",
    });
    expect(est.grade_range).toEqual({ low: 9.5, high: 9.5 });
    expect(est.most_likely).toBe(9.5);
  });

  it("omits centering subgrades on a confirmed borderless card and still grades", () => {
    const f = clean();
    f.centering.design_borderless = { value: true, confidence: 0.95 };
    const result = evaluateFindings(f);
    expect(result.raw.psa.grade).toBe(10);
    expect(result.raw.psa.caps).not.toHaveProperty("centering");
    expect(result.centering.measurable).toBe(false);
    expect(result.centering.notes).toBe("centering not measurable");
    expect(result.centering.front_worse).toBeNull();
    const est = estimateFromEngine({
      findings: f,
      result,
      grader: "PSA",
      cardName: "Borderless",
      cardCategory: "sports",
    });
    expect(est.reshoot_required).toBe(false);
    expect(est.grade_range).toEqual({ low: 10, high: 10 });
    expect(est.subgrades).toBeUndefined();
    expect(est.centering_measurements?.notes).toBe("centering not measurable");
  });

  it("uses the selected grader for grade_range, not always PSA", () => {
    const f = clean(72, 60);
    expect(G("psa", f).grade).toBe(6);
    expect(G("cgc", f).grade).toBe(6.5);
    const result = evaluateFindings(f, GRADE_RULES, [], "CGC");
    const est = estimateFromEngine({
      findings: f,
      result,
      grader: "CGC",
      cardName: "CGC 6.5",
      cardCategory: "sports",
    });
    expect(est.grade_range).toEqual({ low: 6.5, high: 6.5 });
    expect(est.most_likely).toBe(6.5);
  });
});

describe("passingPhoto helper", () => {
  it("meets the published retake floors", () => {
    const p = passingPhoto("front");
    expect(p.card_long_side_px).toBeGreaterThanOrEqual(1600);
    expect(p.blur_laplacian_var).toBeGreaterThanOrEqual(100);
    expect(p.corner_blur_laplacian_var_min).toBeGreaterThanOrEqual(60);
    expect(p.glare_fraction).toBeLessThanOrEqual(0.01);
    expect(p.max_corner_angle_dev_deg).toBeLessThanOrEqual(8);
    expect(p.rectified_aspect_error_pct).toBeLessThanOrEqual(1.5);
    expect(p.frame_margin_pct).toBeGreaterThanOrEqual(2);
    expect(p.native_px_per_mm).toBeGreaterThanOrEqual(18);
    expect(p.quad_fit_residual_px).toBeLessThanOrEqual(2);
    expect(p.occlusion).toBe(false);
  });
});
