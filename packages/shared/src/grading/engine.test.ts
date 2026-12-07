/**
 * Port of grading-eval/rules/test_grade_rules.py golden cases.
 * The Python file remains the Grading Lead's source of truth and runs in CI.
 */
import { describe, expect, it } from "vitest";
import { GRADE_RULES, cvPrechecks, parseGradeRules, retakeFallbackUserMessage, retakeUserMessage } from "./grade-rules";
import { FAIL_CLOSED_PRECHECK, PASSING_PRECHECK } from "./cv-prechecks";
import { defaultFindings, passingPhoto, type GradeFindings } from "./findings";
import { RULES_ENGINE, cheapCvRetakeReasons, evaluateFindings, estimateFromEngine, rulesIdFor, toCompany } from "./engine";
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

const SGC_URL = "https://gosgc.com/card-grading/scale";
const SGC_DATE = "2026-12-02";
const SGC_CAPTURE = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../grading-eval/rules/sources/sgc-scale-2026-12-02.md",
);

function sgcKey(step: { grade: number; label: string }): string {
  if (step.label === "10 PRI (Pristine)") return "10 PRI";
  if (step.label === "10 GM (Gem)") return "10 GM";
  return String(step.grade);
}

function sgcCaptureText(): Record<string, string> {
  const raw = readFileSync(SGC_CAPTURE, "utf8");
  const out: Record<string, string> = {};
  for (const part of raw.split(/\n## Grade /).slice(1)) {
    const nl = part.indexOf("\n");
    const head = part.slice(0, nl);
    const body = part.slice(nl + 1);
    out[head.split(" \u2014 ")[0]!.trim()] = body.trim();
  }
  return out;
}

function* walk(value: unknown, path = ""): Generator<[string, unknown]> {
  yield [path, value];
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) yield* walk(value[i], `${path}[${i}]`);
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      yield* walk(v, path ? `${path}.${k}` : k);
    }
  }
}

function monotonicWarnings(): string[] {
  const sev = GRADE_RULES.severity_order;
  const warnings: string[] = [];
  for (const [gk, g] of Object.entries(GRADE_RULES.graders)) {
    const st = g.steps;
    for (let i = 0; i < st.length - 1; i++) {
      const a = st[i]!;
      const b = st[i + 1]!;
      for (const attr of ["corners", "edges"] as const) {
        if (sev.indexOf(b[attr].max_severity) < sev.indexOf(a[attr].max_severity)) {
          warnings.push(`${gk} ${b.label} ${attr} stricter than ${a.label}`);
        }
      }
      for (const face of ["front_max", "back_max"] as const) {
        const x = a.centering[face];
        const y = b.centering[face];
        if (x != null && y != null && y < x) {
          warnings.push(`${gk} ${b.label} centering ${face} stricter than ${a.label}`);
        }
      }
    }
  }
  return warnings;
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
      "cv_prechecks",
    ]) {
      expect(k in GRADE_RULES).toBe(true);
    }
    expect(GRADE_RULES.disclaimer).toMatch(/Not affiliated with PSA\/Collectors, CGC or SGC/);
    expect(GRADE_RULES.retake_rules.find((r) => r.id === "finding_confidence")?.threshold).toBe(0.8);
    expect(GRADE_RULES.retake_rules.find((r) => r.id === "not_a_card")?.threshold).toBe(0.8);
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
    expect(GRADE_RULES.graders.sgc.steps).toHaveLength(15);
    expect(GRADE_RULES.graders.sgc.numeric_steps).toEqual([
      1, 1.5, 2, 3, 4, 5, 6, 7, 7.5, 8, 8.5, 9, 9.5, 10,
    ]);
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
    // SGC back 90 below Gem (TenCheck interpretation, locked 2026-12-02) -> 9, not 10 GM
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
      sgc: [8.5, "8.5 NM/MT+"],
    });
  });

  it("light crease", () => {
    const f = clean(52, 55);
    f.surface.push({ type: "crease", face: "front", severity: "minor", count: 1, confidence: 0.93 });
    assertGrade(f, {
      psa: [4.5, "VG-EX 4"],
      cgc: [4.5, "VG/Ex+"],
      sgc: [4, "4 VG/EX"],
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
      sgc: [1.5, "1.5 Fair"],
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
      multi: (f) => {
        f.flags.multiple_cards_or_slab = true;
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

  it("evaluateFindings exposes {low,high,confidence} for the selected company plus limiting factors", () => {
    const result = evaluateFindings(clean(58, 60), GRADE_RULES, [], "PSA");
    expect(result.selected_grader).toBe("PSA");
    expect(Object.keys(result.predictions)).toEqual(["PSA"]);
    expect(result.predictions.PSA?.engine_status).toBe("graded");
    expect(result.predictions.PSA).toMatchObject({ low: 9, high: 9 });
    expect(result.predictions.PSA?.limiting_factors.length).toBeGreaterThan(0);
    expect(result.predictions.PSA?.confidence).toBeLessThan(1);
  });

  it("applies only the chosen company's rubric and returns exactly one grade", () => {
    const findings = clean(58, 60);
    for (const grader of ["PSA", "CGC", "SGC"] as const) {
      const result = evaluateFindings(findings, GRADE_RULES, [], grader);
      expect(result.selected_grader).toBe(grader);
      expect(Object.keys(result.predictions)).toEqual([grader]);
      expect(Object.keys(result.raw)).toEqual([grader.toLowerCase()]);
      expect(result.predictions[grader]?.engine_status).toBe("graded");
      expect(result.predictions[grader]?.low).toBe(9);
      expect(result.predictions[grader]?.high).toBe(9);
    }
  });

  it("throws on an unknown grader instead of falling back to PSA", () => {
    expect(() => rulesIdFor("BGS" as "PSA")).toThrow(/Unknown grader/);
    expect(() => toCompany("bgs" as "psa")).toThrow(/Unknown rules grader/);
    expect(() => evaluateFindings(clean(58, 60), GRADE_RULES, [], "BGS" as "PSA")).toThrow(
      /Unknown grader/,
    );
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
    const result = evaluateFindings(f, GRADE_RULES, [], "PSA");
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
    const result = evaluateFindings(f, GRADE_RULES, [], "PSA");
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
    const result = evaluateFindings(f, GRADE_RULES, [], "PSA");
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
    const sgc = G("sgc", f);
    expect(sgc.status).toBe("retake");
    expect(sgc.reasons).toEqual(["missing_finding"]);
    expect(sgc).not.toHaveProperty("grade");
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
    const result = evaluateFindings(f, GRADE_RULES, [], "PSA");
    expect(result.raw.psa?.grade).toBe(10);
    expect(result.raw.psa?.caps).not.toHaveProperty("centering");
    expect(Object.keys(result.predictions)).toEqual(["PSA"]);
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
    expect(Object.keys(est.company_predictions ?? {})).toEqual(["CGC"]);
    expect(est.company_predictions?.PSA).toBeUndefined();
    expect(est.company_predictions?.SGC).toBeUndefined();
  });
});

describe("SgcOwnRules (port of test_grade_rules.py)", () => {
  const sgc = GRADE_RULES.graders.sgc;

  it("has no proxy_of or borrowed PSA/CGC sources", () => {
    const text = JSON.stringify(sgc);
    for (const [path, obj] of walk(sgc)) {
      if (obj && typeof obj === "object" && !Array.isArray(obj)) {
        expect("proxy_of" in obj, path).toBe(false);
      }
    }
    for (const needle of ["proxy_of", "PROXY", "psacard.com", "gamestop.com", "cgccards.com", "psa:", "cgc:"]) {
      expect(text.includes(needle), needle).toBe(false);
    }
    for (const [path, obj] of walk(sgc)) {
      if (obj && typeof obj === "object" && !Array.isArray(obj) && "source_url" in obj) {
        expect((obj as { source_url: string }).source_url, path).toBe(SGC_URL);
        expect((obj as { checked_date?: string }).checked_date, path).toBe(SGC_DATE);
      }
    }
    expect(sgc.half_grades.mode).not.toBe("rule");
    expect(sgc.half_grades.eligible_base_grades).toBeUndefined();
  });

  it("cites the 2026-12-02 capture on every SGC grade", () => {
    const cap = sgcCaptureText();
    expect(Object.keys(cap)).toHaveLength(20);
    const seen = new Set<string>();
    for (const s of sgc.steps) {
      const k = sgcKey(s);
      seen.add(k);
      expect(s.definition_quote, k).toBe(cap[k]);
      expect(s.definition_source_url, k).toBe(SGC_URL);
      expect(s.definition_checked_date, k).toBe(SGC_DATE);
      expect(s.definition_capture_path, k).toMatch(/sgc-scale-2026-12-02\.md$/);
      for (const attr of ["centering", "corners", "edges", "surface", "cut"] as const) {
        const block = s[attr];
        if (!block) continue;
        expect(block.source_url, `${k}.${attr}`).toBe(SGC_URL);
        expect(block.checked_date, `${k}.${attr}`).toBe(SGC_DATE);
        const quote = "basis_quote" in block ? (block as { basis_quote?: string }).basis_quote : undefined;
        if (quote) expect(cap[k], `${k}.${attr} basis_quote is not verbatim`).toContain(quote);
      }
    }
    for (const u of sgc.unmodeled_grades ?? []) {
      const k = String(u.grade);
      seen.add(k);
      expect(u.definition_quote).toBe(cap[k]);
      expect(u.awardable).toBe(false);
    }
    expect(seen).toEqual(new Set(Object.keys(cap)));
    expect(sgc.source_capture?.checked_date).toBe(SGC_DATE);
    expect(sgc.source_capture?.page_last_updated).toBeNull();
    expect(sgc.source_capture?.alex_quote).toMatch(/Fix the SGC issue/);
  });

  it("keeps stated ratios published and matching the capture", () => {
    const cap = sgcCaptureText();
    for (const s of sgc.steps) {
      const k = sgcKey(s);
      const m = /(\d\d)\/(\d\d)/.exec(cap[k] ?? "");
      const c = s.centering;
      if (m) {
        const ratio = Number(m[1]);
        expect(c.front_max, k).toBe(ratio);
        expect(c.stated_ratio?.value, k).toBe(ratio);
        expect(c.stated_ratio?.status, k).toBe("published");
        expect(cap[k], k).toContain(c.stated_ratio?.quote ?? "\0");
      } else {
        expect(c.stated_ratio, k).toBeUndefined();
        expect(c.interpretation, k).toBe(true);
      }
    }
  });

  it("keeps centering ratios from the 2026-11-28 capture plus explicit 8.5/7.5", () => {
    const old: Record<string, number | null> = {
      "10 PRI": 50,
      "10 GM": 55,
      "9": 60,
      "8": 65,
      "7": 70,
      "6": 75,
      "5": 80,
      "4": 85,
      "3": 90,
      "2": 90,
      "1.5": 90,
    };
    const got = Object.fromEntries(sgc.steps.map((s) => [sgcKey(s), s.centering.front_max]));
    for (const [k, v] of Object.entries(old)) {
      expect(got[k], k).toBe(v);
    }
    expect([got["8.5"], got["7.5"]]).toEqual([65, 70]);
    expect(got["9.5"]).toBe(55);
    expect(got["1"]).toBeNull();
  });

  it("never outputs unmodeled plus-grades 6.5/5.5/4.5/3.5/2.5", () => {
    const unmodeled = new Set((sgc.unmodeled_grades ?? []).map((u) => u.grade));
    expect(unmodeled).toEqual(new Set([6.5, 5.5, 4.5, 3.5, 2.5]));
    const awardable = new Set(sgc.steps.map((s) => s.grade));
    expect([...unmodeled].some((g) => awardable.has(g))).toBe(false);
    expect([...unmodeled].some((g) => sgc.numeric_steps.includes(g))).toBe(false);
    const seen = new Set<number>();
    for (const front of [50.3, 52, 58, 63, 68, 72, 78, 83, 88]) {
      for (const [sev, typ] of [
        ["none", "none"],
        ["slight", "whitening"],
        ["minor", "fuzzy"],
        ["moderate", "rounding"],
        ["heavy", "rounding"],
      ] as const) {
        for (let n = 0; n < 5; n++) {
          const f = clean(front, 60);
          for (let i = 0; i < n; i++) {
            f.corners[i]!.severity = sev;
            f.corners[i]!.type = typ;
          }
          const out = G("sgc", f);
          if (out.status === "graded" && out.grade != null) seen.add(out.grade);
        }
      }
    }
    expect([...seen].filter((g) => unmodeled.has(g))).toEqual([]);
  });

  it("is monotonic on corners, edges, centering, cut, and surface", () => {
    const sev = GRADE_RULES.severity_order;
    const cuts = GRADE_RULES.diamond_cut_order;
    const bound = (lim: { max_severity: string; max_counts: Record<string, number> }, k: string) => {
      if (sev.indexOf(k) > sev.indexOf(lim.max_severity)) return 0;
      let b = 4;
      for (const [k1, n] of Object.entries(lim.max_counts)) {
        if (sev.indexOf(k1) <= sev.indexOf(k)) b = Math.min(b, n);
      }
      return b;
    };
    const dominates = (
      lo: { max_severity: string; max_counts: Record<string, number> },
      hi: { max_severity: string; max_counts: Record<string, number> },
      where: string,
    ) => {
      expect(sev.indexOf(lo.max_severity), where).toBeGreaterThanOrEqual(sev.indexOf(hi.max_severity));
      for (const [k, n] of Object.entries(lo.max_counts)) {
        expect(n, `${where} count at ${k}`).toBeGreaterThanOrEqual(bound(hi, k));
      }
    };
    const st = sgc.steps;
    for (let i = 0; i < st.length - 1; i++) {
      const hi = st[i]!;
      const lo = st[i + 1]!;
      const w = `${hi.label} -> ${lo.label}`;
      for (const attr of ["corners", "edges"] as const) dominates(lo[attr], hi[attr], `${w} ${attr}`);
      for (const face of ["front_max", "back_max"] as const) {
        const a = hi.centering[face];
        const b = lo.centering[face];
        if (a != null && b != null) expect(b, `${w} centering ${face}`).toBeGreaterThanOrEqual(a);
      }
      if (hi.cut && lo.cut) {
        expect(cuts.indexOf(lo.cut.max), `${w} cut`).toBeGreaterThanOrEqual(cuts.indexOf(hi.cut.max));
      }
      const types = new Set([...Object.keys(hi.surface.rules), ...Object.keys(lo.surface.rules)]);
      for (const t of types) {
        const a = hi.surface.rules[t] ?? hi.surface.default;
        const b = lo.surface.rules[t] ?? lo.surface.default;
        dominates(b, a, `${w} surface ${t}`);
      }
      dominates(lo.surface.default, hi.surface.default, `${w} surface default`);
    }
    expect(monotonicWarnings().filter((line) => line.startsWith("sgc"))).toEqual([]);
  });

  it("drops the old SGC 9 vs 9.5 monotonic warning", () => {
    const by = Object.fromEntries(sgc.steps.map((s) => [s.grade, s]));
    const sev = GRADE_RULES.severity_order;
    for (const attr of ["corners", "edges"] as const) {
      expect(sev.indexOf(by[9]![attr].max_severity)).toBeGreaterThanOrEqual(
        sev.indexOf(by[9.5]![attr].max_severity),
      );
    }
    expect(monotonicWarnings().filter((line) => line.includes("sgc"))).toEqual([]);
  });

  it("grades from SGC's own wording, not PSA's", () => {
    const one = clean();
    one.corners[0]!.severity = "slight";
    one.corners[0]!.type = "whitening";
    expect([G("sgc", one).grade, G("sgc", one).label]).toEqual([9.5, "9.5 Mint+"]);
    expect(G("psa", one).grade).toBe(8.5);
    const two = clean(52, 55);
    two.corners[0]!.severity = "slight";
    two.corners[0]!.type = "whitening";
    two.corners[1]!.severity = "slight";
    two.corners[1]!.type = "whitening";
    expect(G("sgc", two).grade).toBe(8.5);
    const fuzzy = clean();
    fuzzy.corners[0]!.severity = "minor";
    fuzzy.corners[0]!.type = "fuzzy";
    expect(G("sgc", fuzzy).grade).toBe(7);
    expect(G("cgc", fuzzy).grade).toBe(9);
    const print = clean();
    print.surface.push({ type: "print_line", face: "front", severity: "slight", count: 1, confidence: 0.93 });
    expect(G("sgc", print).grade).toBe(9.5);
    expect(G("psa", print).grade).toBe(10);
    const crease = clean();
    crease.surface.push({ type: "crease", face: "front", severity: "slight", count: 1, confidence: 0.93 });
    expect([G("sgc", crease).grade, G("sgc", crease).label]).toEqual([5, "5 EX"]);
    const scratches = clean();
    scratches.surface.push({ type: "scratch", face: "front", severity: "minor", count: 3, confidence: 0.93 });
    expect(G("sgc", scratches).grade).toBe(8.5);
    const writing = clean();
    writing.surface.push({ type: "writing", face: "back", severity: "minor", count: 1, confidence: 0.93 });
    expect(G("sgc", writing).grade).toBe(2);
    expect(G("sgc", writing).qualifiers).toEqual([]);
  });

  it("grades diamond-cut for SGC (very_slight/slight = 7, moderate = 6)", () => {
    for (const [cut, grade] of [
      ["none", 10],
      ["very_slight", 7],
      ["slight", 7],
      ["moderate", 6],
    ] as const) {
      const f = clean();
      f.cut = { diamond_cut: cut, confidence: 0.93 };
      const out = G("sgc", f);
      expect(out.grade, cut).toBe(grade);
      if (cut !== "none") expect(out.binding).toEqual(["cut"]);
    }
  });

  it("locks SGC back centering as TenCheck interpretation", () => {
    const label = "SGC back centering: TenCheck interpretation";
    const bc = sgc.back_centering;
    expect(bc?.display_label).toBe(label);
    expect(bc?.status).toBe("assumption");
    expect(bc?.interpretation).toBe(true);
    expect(bc?.notes).toMatch(/Decided 2026-12-02/);
    expect(bc?.notes).toMatch(/keep the current SGC back centering limits, labeled as our interpretation/);
    expect(bc?.notes).toMatch(/not SGC text/);
    expect(bc?.back_limits).toEqual({
      "10 PRI": 50,
      "10 GM": 75,
      "9.5": 75,
      "9_through_1.5": 90,
      "1": null,
    });
    const expected: Record<string, number | null> = {
      "10 PRI": 50,
      "10 GM": 75,
      "9.5": 75,
      "9": 90,
      "8.5": 90,
      "8": 90,
      "7.5": 90,
      "7": 90,
      "6": 90,
      "5": 90,
      "4": 90,
      "3": 90,
      "2": 90,
      "1.5": 90,
      "1": null,
    };
    const quote = "keep the current SGC back centering limits, labeled as our interpretation";
    for (const s of sgc.steps) {
      const k = sgcKey(s);
      expect(s.centering.back_max, k).toBe(expected[k]);
      expect(s.centering.interpretation, k).toBe(true);
      expect(s.centering.status, k).toBe("assumption");
      expect(s.centering.display_label, k).toBe(label);
      expect(s.centering.notes, k).toMatch(/Decided 2026-12-02/);
      expect(s.centering.notes, k).toContain(quote);
      expect(s.centering.notes, k).toMatch(/TenCheck's interpretation, not SGC text/);
    }
  });

  it("keeps SGC goldens unchanged vs 509ad425 (back limits locked)", () => {
    expect(G("sgc", clean(52, 80)).grade).toBe(9);
    expect(G("sgc", clean(54, 70)).label).toBe("10 GM (Gem)");
    expect(G("sgc", clean(50.3, 50.4)).label).toBe("10 PRI (Pristine)");
    const one = clean();
    one.corners[0]!.severity = "slight";
    one.corners[0]!.type = "whitening";
    expect([G("sgc", one).grade, G("sgc", one).label]).toEqual([9.5, "9.5 Mint+"]);
    const two = clean(52, 55);
    two.corners[0]!.severity = "slight";
    two.corners[0]!.type = "whitening";
    two.corners[1]!.severity = "slight";
    two.corners[1]!.type = "whitening";
    expect(G("sgc", two).grade).toBe(8.5);
    const crease = clean();
    crease.surface.push({ type: "crease", face: "front", severity: "slight", count: 1, confidence: 0.93 });
    expect([G("sgc", crease).grade, G("sgc", crease).label]).toEqual([5, "5 EX"]);
    const missing = clean();
    missing.corners[0]!.severity = "severe";
    missing.corners[0]!.type = "missing_piece";
    expect(G("sgc", missing).grade).toBe(1.5);
  });

  it("uses explicit 8.5/7.5 steps, not a PSA +0.5 rule", () => {
    const f = clean(52, 55);
    f.corners[0]!.severity = "minor";
    f.corners[0]!.type = "fuzzy";
    f.corners[1]!.severity = "minor";
    f.corners[1]!.type = "fuzzy";
    const out = G("sgc", f);
    expect(out.grade).toBe(7);
    expect(out.label?.endsWith("+0.5")).toBe(false);
    expect(G("sgc", clean(73, 60)).grade).toBe(6);
  });

  it("treats one missing corner piece as 1.5 Fair", () => {
    const f = clean();
    f.corners[0]!.severity = "severe";
    f.corners[0]!.type = "missing_piece";
    expect(G("sgc", f).grade).toBe(1.5);
    f.corners[1]!.severity = "severe";
    f.corners[1]!.type = "missing_piece";
    expect(G("sgc", f).grade).toBe(1);
  });

  it("withholds a grade on retake and cannot_grade", () => {
    const low = clean();
    low.corners[0]!.confidence = 0.5;
    const retake = G("sgc", low);
    expect(retake.status).toBe("retake");
    expect(retake).not.toHaveProperty("grade");
    const alt = clean();
    alt.flags.alteration_suspected = { value: true, confidence: 0.9 };
    const blocked = G("sgc", alt);
    expect(blocked.status).toBe("cannot_grade");
    expect(blocked).not.toHaveProperty("grade");
  });

  it("retakes SGC when the cut finding is missing", () => {
    const f = clean();
    f.cut = undefined;
    const out = G("sgc", f);
    expect(out.status).toBe("retake");
    expect(out.reasons).toEqual(["missing_finding"]);
    expect(out).not.toHaveProperty("grade");
  });
});

describe("not-a-card identity gate", () => {
  const NOT_A_CARD_MSG = GRADE_RULES.retake_rules.find((r) => r.id === "not_a_card")?.user_message ?? "";

  function assertNotACard(f: GradeFindings) {
    for (const grader of ["psa", "cgc", "sgc"] as const) {
      const out = G(grader, f);
      expect(out.status, grader).toBe("retake");
      expect(out.reasons, grader).toEqual(["not_a_card"]);
      expect(out).not.toHaveProperty("grade");
      expect(out).not.toHaveProperty("label");
      expect(out).not.toHaveProperty("caps");
      expect(out).not.toHaveProperty("range");
    }
  }

  it("keeps the JSON schema, inclusive 0.80 threshold, and user_message", () => {
    const fs = GRADE_RULES.findings_schema.is_trading_card;
    expect(fs.type).toBe("{value: bool, confidence: 0-1}");
    expect(fs.required).toBe(true);
    const defn = fs.definition.toLowerCase();
    for (const needle of [
      "screen",
      "screenshot",
      "phone",
      "monitor",
      "tv",
      "printout",
      "proxy",
      "sleeve",
      "toploader",
      "slab",
    ]) {
      expect(defn, needle).toContain(needle);
    }
    expect(defn).toContain("never assign a grade");
    const rule = GRADE_RULES.retake_rules.find((r) => r.id === "not_a_card");
    expect(rule?.threshold).toBe(0.8);
    expect(rule?.status).toBe("assumption");
    expect(rule?.interpretation).toBe(true);
    expect(rule?.checked_date).toBe("2026-12-02");
    expect(rule?.user_message).toBe(NOT_A_CARD_MSG);
    expect(NOT_A_CARD_MSG.toLowerCase()).toContain("loose trading card");
    expect(NOT_A_CARD_MSG).not.toMatch(/PSA/i);
  });

  it("value false gives not_a_card with no grade", () => {
    const f = clean();
    f.is_trading_card = { value: false, confidence: 0.99 };
    assertNotACard(f);
  });

  it("missing finding gives a retake", () => {
    const missing = clean();
    delete missing.is_trading_card;
    assertNotACard(missing);
    const noConf = clean();
    noConf.is_trading_card = { value: true } as GradeFindings["is_trading_card"];
    assertNotACard(noConf);
  });

  it("confidence 0.79 retakes and 0.80 grades", () => {
    const low = clean();
    low.is_trading_card = { value: true, confidence: 0.79 };
    assertNotACard(low);
    const edge = clean();
    edge.is_trading_card = { value: true, confidence: 0.8 };
    for (const grader of ["psa", "cgc", "sgc"] as const) {
      const out = G(grader, edge);
      const gold = G(grader, clean());
      expect(out.status).toBe("graded");
      expect(out.grade).toBe(gold.grade);
      expect(out.label).toBe(gold.label);
      expect(out.qualifiers).toEqual(gold.qualifiers);
      expect([out.range?.low, out.range?.high]).toEqual([gold.range?.low, gold.range?.high]);
    }
  });

  it("runs before photo quality, borderless, and centering", () => {
    const f = clean();
    f.is_trading_card = { value: false, confidence: 0.99 };
    f.photo_quality.pop();
    for (const k of ["front_lr", "front_tb", "back_lr", "back_tb"] as const) {
      f.centering[k] = { value: null, confidence: 0, uncertainty_points: 99 };
    }
    f.centering.design_borderless = { value: true, confidence: 0.5 };
    assertNotACard(f);
  });

  it("estimateFromEngine uses the JSON user_message and withholds numbers", () => {
    const f = clean();
    f.is_trading_card = { value: false, confidence: 0.95 };
    const result = evaluateFindings(f, GRADE_RULES, [], "PSA");
    const est = estimateFromEngine({
      findings: f,
      result,
      grader: "PSA",
      cardName: "Screenshot",
      cardCategory: "sports",
    });
    expect(est.reshoot_required).toBe(true);
    expect(est.retake_reasons).toEqual(["not_a_card"]);
    expect(est.grade_range).toBeUndefined();
    expect(est.subgrades).toBeUndefined();
    expect(est.photo_quality.summary).toBe(NOT_A_CARD_MSG);
    expect(est.photo_quality.capture_guidance).toEqual([NOT_A_CARD_MSG]);
  });

  it("real-card goldens are unchanged at is_trading_card 0.95", () => {
    const f = clean();
    expect(f.is_trading_card).toEqual({ value: true, confidence: 0.95 });
    expect(G("psa", f).grade).toBe(10);
    expect(G("cgc", f).grade).toBe(10);
    expect(G("sgc", f).grade).toBe(10);
    expect(G("psa", f).label).toMatch(/^GEM-MT 10/);
    expect(G("cgc", f).label).toMatch(/^Pristine 10/);
    expect(G("sgc", f).label).toMatch(/^10 PRI/);
  });
});

describe("CV pre-checks first", () => {
  const cvMsg = (id: string) => {
    const cfg = GRADE_RULES.cv_prechecks as { checks: Array<{ reason_id: string; user_message: string }>; missing_block: { user_message: string } };
    if (id === "precheck_missing") return cfg.missing_block.user_message;
    return cfg.checks.find((c) => c.reason_id === id)?.user_message ?? "";
  };

  function assertOnly(f: GradeFindings, reason: string) {
    for (const grader of ["psa", "cgc", "sgc"] as const) {
      const out = G(grader, f);
      expect(out.status, grader).toBe("retake");
      expect(out.reasons, grader).toEqual([reason]);
      expect(out).not.toHaveProperty("grade");
      expect(out).not.toHaveProperty("range");
    }
  }

  it("missing precheck block fails closed as precheck_missing", () => {
    const f = clean();
    delete f.precheck;
    assertOnly(f, "precheck_missing");
  });

  it("card_like fail is the only reason even if later gates would fire", () => {
    const f = clean();
    f.precheck = {
      ...PASSING_PRECHECK,
      card_like: { quad_detected: false, aspect_error_pct: 40, print_energy: 0, colorfulness: 0 },
    };
    f.is_trading_card = { value: false, confidence: 0.99 };
    f.photo_quality.pop();
    assertOnly(f, "precheck_not_card_like");
  });

  it("screen and holder fails are exclusive, glare-only does not fail, 0.06 still passes", () => {
    const screen = clean();
    screen.precheck = { ...PASSING_PRECHECK, screen_moire: { grid_score: 0.2 } };
    screen.is_trading_card = { value: false, confidence: 0.99 };
    assertOnly(screen, "precheck_screen");

    const holder = clean();
    holder.precheck = {
      ...PASSING_PRECHECK,
      holder_plastic: {
        rigid_outer_edge: true,
        double_outline: true,
        edge_specular_bands: false,
        slab_label: false,
        signal_count: 2,
      },
    };
    holder.is_trading_card = { value: false, confidence: 0.99 };
    assertOnly(holder, "precheck_holder");

    const glare = clean();
    glare.precheck = {
      ...PASSING_PRECHECK,
      holder_plastic: {
        rigid_outer_edge: false,
        double_outline: false,
        edge_specular_bands: true,
        slab_label: false,
        signal_count: 1,
      },
    };
    expect(G("psa", glare).status).toBe("graded");

    const outlinePlusSpecular = clean();
    outlinePlusSpecular.precheck = {
      ...PASSING_PRECHECK,
      holder_plastic: {
        rigid_outer_edge: false,
        double_outline: true,
        edge_specular_bands: true,
        slab_label: false,
        signal_count: 2,
      },
    };
    expect(G("psa", outlinePlusSpecular).status).toBe("graded");

    const edge = clean();
    edge.precheck = { ...PASSING_PRECHECK, screen_moire: { grid_score: 0.06 } };
    expect(G("psa", edge).status).toBe("graded");
    edge.precheck = { ...PASSING_PRECHECK, screen_moire: { grid_score: 0.0600001 } };
    assertOnly(edge, "precheck_screen");
  });

  it("precheck then not_a_card then photo quality; goldens still 10", () => {
    const identity = clean();
    identity.is_trading_card = { value: false, confidence: 0.99 };
    identity.photo_quality.pop();
    assertOnly(identity, "not_a_card");

    const blur = clean();
    blur.photo_quality[0]!.blur_laplacian_var = 1;
    const out = G("psa", blur);
    expect(out.status).toBe("retake");
    expect(out.reasons).toContain("blur_global");
    expect(out.reasons).not.toContain("precheck_not_card_like");
    expect(out.reasons).not.toContain("not_a_card");

    expect(G("psa", clean()).grade).toBe(10);
    expect(clean().precheck).toEqual(PASSING_PRECHECK);
    expect(FAIL_CLOSED_PRECHECK.card_like.quad_detected).toBe(false);
  });

  it("estimateFromEngine uses the JSON precheck user_message", () => {
    const f = clean();
    f.precheck = { ...PASSING_PRECHECK, screen_moire: { grid_score: 0.2 } };
    const result = evaluateFindings(f, GRADE_RULES, [], "PSA");
    const est = estimateFromEngine({
      findings: f,
      result,
      grader: "PSA",
      cardName: "Screen",
      cardCategory: "sports",
    });
    expect(est.retake_reasons).toEqual(["precheck_screen"]);
    expect(est.photo_quality.summary).toBe(cvMsg("precheck_screen"));
    expect(est.photo_quality.summary).not.toMatch(/PSA/i);
    expect(est.grade_range).toBeUndefined();
  });
});

describe("passingPhoto helper", () => {
  it("meets the published retake floors", () => {
    const p = passingPhoto("front");
    expect(p.card_long_side_px).toBeGreaterThanOrEqual(1200);
    expect(p.blur_laplacian_var).toBeGreaterThanOrEqual(100);
    expect(p.corner_blur_laplacian_var_min).toBeGreaterThanOrEqual(60);
    expect(p.glare_fraction).toBeLessThanOrEqual(0.01);
    expect(p.max_corner_angle_dev_deg).toBeLessThanOrEqual(8);
    expect(p.rectified_aspect_error_pct).toBeLessThanOrEqual(1.5);
    expect(p.frame_margin_pct).toBeGreaterThanOrEqual(2);
    expect(p.native_px_per_mm).toBeGreaterThanOrEqual(13.49);
    expect(p.quad_fit_residual_px).toBeLessThanOrEqual(2);
    expect(p.occlusion).toBe(false);
  });
});

describe("resolution floor at a 2400 px upload (Grading Lead probe: a true 1200 px card measures 1199.6-1199.99)", () => {
  const withCard = (long: number, density: number): GradeFindings => {
    const photo = (face: "front" | "back") => ({ ...passingPhoto(face), card_long_side_px: long, native_px_per_mm: density });
    return defaultFindings({ photo_quality: [photo("front"), photo("back")] });
  };
  const resReasons = (f: GradeFindings) =>
    RULES_ENGINE.retakeReasons(f).filter((r) => r === "resolution" || r === "native_density");

  it("passes a card measured at 1199.6 px / 13.494 px/mm", () => {
    expect(resReasons(withCard(1199.6, 13.494))).toEqual([]);
    expect(resReasons(withCard(1199.99, 13.498))).toEqual([]);
  });

  it("still retakes a card clearly under 1200 px, with the move-closer copy", () => {
    expect(resReasons(withCard(1199.4, 13.4916))).toEqual(["resolution"]);
    const f = withCard(1100, 1100 / 88.9);
    const result = evaluateFindings(f, GRADE_RULES, [], "PSA");
    const est = estimateFromEngine({ findings: f, result, grader: "PSA", cardName: "Small", cardCategory: "sports" });
    expect(est.retake_reasons).toEqual(expect.arrayContaining(["resolution", "native_density"]));
    expect(est.photo_quality.summary).toMatch(/Move closer so the card fills most of the frame/);
  });

  it("keeps the real thresholds (1200 px, 13.49 px/mm)", () => {
    const r = (id: string) => GRADE_RULES.retake_rules.find((x) => x.id === id)?.threshold;
    expect(r("resolution")).toBe(1200);
    expect(r("native_density")).toBe(13.49);
  });

  it("cheapCvRetakeReasons matches the engine subset for resolution/density/occlusion", () => {
    const small = withCard(1100, 1100 / 88.9);
    expect(cheapCvRetakeReasons(small.photo_quality)).toEqual(["native_density", "resolution"]);
    expect(cheapCvRetakeReasons(small.photo_quality)).toEqual(
      RULES_ENGINE.retakeReasons(small).filter((r) => r === "resolution" || r === "native_density" || r === "occlusion"),
    );
    const occluded = withCard(1600, 18);
    occluded.photo_quality[0]!.occlusion = true;
    expect(cheapCvRetakeReasons(occluded.photo_quality)).toEqual(["occlusion"]);
    expect(cheapCvRetakeReasons(defaultFindings().photo_quality)).toEqual([]);
  });

  it("keeps occlusion in the reasons when a small card is also occluded, but the copy is move-closer", () => {
    const f = withCard(1100, 1100 / 88.9);
    f.photo_quality[0]!.occlusion = true;
    const result = evaluateFindings(f, GRADE_RULES, [], "PSA");
    const est = estimateFromEngine({ findings: f, result, grader: "PSA", cardName: "Small", cardCategory: "sports" });
    expect(est.retake_reasons).toEqual(expect.arrayContaining(["resolution", "native_density", "occlusion"]));
    expect(est.photo_quality.summary).toMatch(/too small in the photo/);
    expect(est.photo_quality.summary).not.toMatch(/covering part of the card/);
  });

  it("keeps the occlusion reason on bite-inheritance misfire and shows the holder-sleeve copy", () => {
    const f = defaultFindings();
    f.photo_quality[0] = {
      ...f.photo_quality[0]!,
      occlusion: true,
      quad_fit_residual_px: 52,
      outline_fit_residual_px: { top: 0.41, right: 0.2, bottom: 0.3, left: 0.1 },
    };
    const result = evaluateFindings(f, GRADE_RULES, [], "PSA");
    const est = estimateFromEngine({ findings: f, result, grader: "PSA", cardName: "Holder", cardCategory: "sports" });
    expect(est.retake_reasons).toEqual(expect.arrayContaining(["occlusion"]));
    expect(est.retake_reasons).not.toContain("precheck_holder");
    expect(est.photo_quality.summary).toBe("Remove the card from its holder or sleeve and retake.");
    expect(est.photo_quality.quad_fit_residual_px).toBe(52);
    expect(est.photo_quality.max_side_residual_px).toBe(0.41);
  });
});

describe("retake copy (PR #27 round 3): plain words, fixed priority, never a raw rule id", () => {
  const ruleIds = GRADE_RULES.retake_rules.map((r) => r.id);
  const cv = cvPrechecks();
  const cvIds = [cv.missing_block.reason_id, ...cv.checks.map((c) => c.reason_id), ...cv.checks.map((c) => c.shape_reason_id), ...cv.checks.map((c) => c.sleeve_reason_id)].filter(
    (x): x is string => typeof x === "string" && x.length > 0,
  );
  const allIds = [...new Set([...ruleIds, ...cvIds, "model_output_invalid"])];
  // Any id with an underscore, or a one-word id (quad, skew, aspect...) as a word anywhere in the
  // message. "holder" is also English: it only counts when not after or/a/the/any/its ("its holder").
  const under = allIds.filter((id) => id.includes("_"));
  const words = allIds.filter((id) => !id.includes("_") && id !== "holder");
  const rawId = new RegExp(
    [`\\b(?:${under.join("|")})\\b`, `\\b(?:${words.join("|")})\\b`, "(?<!\\bor )(?<!\\ba )(?<!\\bthe )(?<!\\bany )(?<!\\bits )\\bholder\\b"].join("|"),
    "i",
  );
  const GLARE = "There's a reflection on the card. Tilt it or move away from the light and retake.";

  it("every retake rule has its own copy and a priority", () => {
    for (const r of GRADE_RULES.retake_rules) {
      expect(r.user_message?.trim().length ?? 0, r.id).toBeGreaterThan(10);
      expect(GRADE_RULES.retake_copy?.priority, r.id).toContain(r.id);
    }
    expect(GRADE_RULES.retake_copy?.extra_user_messages.model_output_invalid).toMatch(/try again/);
  });

  it("the raw-id pattern catches one-word ids inside a sentence, not English 'holder'", () => {
    for (const bad of ["Retake: quad", "Please fix the skew.", "aspect", "Reason holder.", "precheck_holder", "x Framing x"]) {
      expect(bad).toMatch(rawId);
    }
    for (const ok of [
      "Take it out of any stand, sleeve or holder, and retake.",
      "Remove the card from a holder.",
      "Remove the card from its holder or sleeve and retake.",
    ]) {
      expect(ok).not.toMatch(rawId);
    }
  });

  it("no user message ever contains a raw rule id (single reasons, pairs, unknown ids)", () => {
    const sets: string[][] = [[], ["something_unknown"], ...allIds.map((id) => [id])];
    for (const a of allIds) for (const b of allIds) sets.push([a, b]);
    for (const reasons of sets) {
      const msg = retakeUserMessage(reasons, GRADE_RULES, retakeFallbackUserMessage());
      expect(msg.length, reasons.join(",")).toBeGreaterThan(10);
      expect(msg, reasons.join(",")).not.toMatch(rawId);
      expect(msg).not.toMatch(/Retake required\./);
    }
  });

  it("uses the glare and aspect copy, and the most actionable reason first", () => {
    expect(retakeUserMessage(["glare_critical", "glare_global"])).toBe(GLARE);
    expect(retakeUserMessage(["aspect"])).toMatch(/^This card size isn't supported yet\./);
    // Engine order puts glare before quad/aspect; the user sees the framing / outline fix first.
    expect(retakeUserMessage(["glare_global", "framing"])).toMatch(/edge of the photo/);
    expect(retakeUserMessage(["blur_global", "glare_critical"])).toBe(GLARE);
    expect(retakeUserMessage(["model_output_invalid"])).toMatch(/Something went wrong/);
    expect(retakeUserMessage(["finding_confidence", "model_output_invalid"])).toMatch(/corners, edges and surface/);
  });

  it("ranks resolution and native_density ahead of occlusion", () => {
    expect(GRADE_RULES.retake_copy?.priority.indexOf("resolution") ?? 99).toBeLessThan(
      GRADE_RULES.retake_copy?.priority.indexOf("occlusion") ?? 0,
    );
    expect(GRADE_RULES.retake_copy?.priority.indexOf("native_density") ?? 99).toBeLessThan(
      GRADE_RULES.retake_copy?.priority.indexOf("occlusion") ?? 0,
    );
    expect(retakeUserMessage(["occlusion", "resolution", "native_density"])).toMatch(
      /too small in the photo/,
    );
    expect(retakeUserMessage(["occlusion", "resolution"])).not.toMatch(/covering part of the card/);
  });

  it("shows the holder-sleeve copy for holder signals or bite-inheritance occlusion", () => {
    const sleeve = "Remove the card from its holder or sleeve and retake.";
    expect(GRADE_RULES.retake_copy?.extra_user_messages.holder_sleeve).toBe(sleeve);
    expect(retakeUserMessage(["precheck_holder"])).toBe(sleeve);
    expect(retakeUserMessage(["occlusion"], GRADE_RULES, "", { holder_signal_count: 1 })).toBe(sleeve);
    expect(
      retakeUserMessage(["occlusion"], GRADE_RULES, "", {
        quad_fit_residual_px: 52,
        max_side_residual_px: 0.41,
      }),
    ).toBe(sleeve);
    expect(
      retakeUserMessage(["occlusion", "resolution"], GRADE_RULES, "", { holder_signal_count: 1 }),
    ).toMatch(/too small in the photo/);
    expect(retakeUserMessage(["occlusion"], GRADE_RULES, "", { quad_fit_residual_px: 0.8 })).toMatch(
      /covering part of the card/,
    );
  });

  it("the engine summary for a glare retake is the glare copy, not 'Retake required. <ids>'", () => {
    const f = clean();
    f.photo_quality = f.photo_quality.map((p) => ({ ...p, glare_fraction: 0.03, glare_in_corner_or_border: true }));
    const result = evaluateFindings(f, GRADE_RULES, [], "PSA");
    const est = estimateFromEngine({ findings: f, result, grader: "PSA", cardName: "Glare", cardCategory: "sports" });
    expect(est.retake_reasons).toEqual(expect.arrayContaining(["glare_critical", "glare_global"]));
    expect(est.photo_quality.summary).toBe(GLARE);
    expect(est.photo_quality.summary).not.toMatch(rawId);
  });
});
