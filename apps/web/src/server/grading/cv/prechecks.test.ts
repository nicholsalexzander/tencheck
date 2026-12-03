import { describe, expect, it } from "vitest";
import { firstFailingReason, cvPrechecks, type FindingsPrecheck } from "@tencheck/shared";
import { inspectCardImage, type CardVisionOk } from "./card-vision";
import { MUST_NOT_REJECT_VARIANTS, physicalCardPng, type SyntheticCardVariant } from "./synthetic";
import { rgbFromRaster } from "./precheck-reference";

function inspectOk(variant: SyntheticCardVariant): CardVisionOk {
  const png = physicalCardPng({ variant });
  const result = inspectCardImage(png, "front");
  expect(result.ok, `${variant} should inspect`).toBe(true);
  if (!result.ok) throw new Error(`${variant} failed inspect`);
  return result;
}

/** Old WIP subpixel-triad screen score, kept only to compare with grid_score. */
function subpixelTriadScore(ok: CardVisionOk): number {
  const rgb = rgbFromRaster(ok.warped);
  const w = rgb.w;
  const h = rgb.h;
  const x0 = Math.floor(w * 0.1);
  const y0 = Math.floor(h * 0.1);
  const x1 = w - x0;
  const y1 = h - y0;
  let hits = 0;
  let n = 0;
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1 - 8; x += 3) {
      n += 1;
      const o = (y * w + x) * 3;
      const r0 = rgb.data[o] ?? 0;
      const g0 = rgb.data[o + 1] ?? 0;
      const b0 = rgb.data[o + 2] ?? 0;
      const r1 = rgb.data[o + 3] ?? 0;
      const g1 = rgb.data[o + 4] ?? 0;
      const b1 = rgb.data[o + 5] ?? 0;
      const r2 = rgb.data[o + 6] ?? 0;
      const g2 = rgb.data[o + 7] ?? 0;
      const b2 = rgb.data[o + 8] ?? 0;
      const rgbTriad = r0 > g0 + 40 && r0 > b0 + 40 && g1 > r1 + 40 && g1 > b1 + 40 && b2 > r2 + 40 && b2 > g2 + 40;
      const bgrTriad = b0 > g0 + 40 && b0 > r0 + 40 && g1 > r1 + 40 && g1 > b1 + 40 && r2 > g2 + 40 && r2 > b2 + 40;
      if (rgbTriad || bgrTriad) hits += 1;
    }
  }
  return n ? hits / n : 0;
}

function rowFor(name: string, m: FindingsPrecheck) {
  const reason = firstFailingReason(m, { cv_prechecks: cvPrechecks() });
  return {
    fixture: name,
    print_energy: m.card_like.print_energy,
    colorfulness: m.card_like.colorfulness,
    aspect_error_pct: m.card_like.aspect_error_pct,
    grid_score: m.screen_moire.grid_score,
    signal_count: m.holder_plastic.signal_count,
    signals: [
      m.holder_plastic.rigid_outer_edge ? "rigid_outer_edge" : "",
      m.holder_plastic.double_outline ? "double_outline" : "",
      m.holder_plastic.edge_specular_bands ? "edge_specular_bands" : "",
      m.holder_plastic.slab_label ? "slab_label" : "",
    ]
      .filter(Boolean)
      .join(",") || "none",
    pass: !reason,
    reason: reason ?? "",
  };
}

describe("CV pre-check measurements on fixtures", () => {
  it("records calibration numbers for must_not_reject and screen fixtures (does not retune)", async () => {
    const rows = [];
    for (const name of MUST_NOT_REJECT_VARIANTS) {
      rows.push(rowFor(name, inspectOk(name).precheck));
      await new Promise((r) => setImmediate(r));
    }
    const falseRejects = rows.filter((r) => !r.pass).length;
    const triad = inspectOk("reject_screen");
    const grid = inspectOk("reject_screen_grid");
    const holder = inspectOk("reject_holder");
    const screenRows = [
      {
        ...rowFor("reject_screen", triad.precheck),
        fixture: "reject_screen (subpixel triad)",
        triad: subpixelTriadScore(triad),
        fail: triad.precheck.screen_moire.grid_score > 0.06,
      },
      {
        ...rowFor("reject_screen_grid", grid.precheck),
        fixture: "reject_screen_grid (2d sinusoid)",
        triad: subpixelTriadScore(grid),
        fail: grid.precheck.screen_moire.grid_score > 0.06,
      },
    ];
    console.log("cv_prechecks calibration (must_not_reject)", rows);
    console.log("cv_prechecks calibration (screen)", screenRows);
    console.log("cv_prechecks calibration (holder)", rowFor("reject_holder", holder.precheck));
    console.log(`false-reject rate: ${falseRejects} of ${MUST_NOT_REJECT_VARIANTS.length}`);
    expect(MUST_NOT_REJECT_VARIANTS).toHaveLength(7);
    expect(falseRejects).toBe(0);
    for (const r of rows) {
      expect(r.signal_count, r.fixture).toBe(0);
      expect(r.signals, r.fixture).toBe("none");
    }
    expect(holder.precheck.holder_plastic.rigid_outer_edge).toBe(true);
    expect(holder.precheck.holder_plastic.edge_specular_bands).toBe(true);
    expect(holder.precheck.holder_plastic.signal_count).toBeGreaterThanOrEqual(2);
    expect(firstFailingReason(holder.precheck, { cv_prechecks: cvPrechecks() })).toBe("precheck_holder");
    expect(grid.precheck.screen_moire.grid_score).toBeGreaterThan(0.06);
    expect(firstFailingReason(grid.precheck, { cv_prechecks: cvPrechecks() })).toBe("precheck_screen");
    expect(firstFailingReason(triad.precheck, { cv_prechecks: cvPrechecks() })).toBe("precheck_screen");
    for (const c of cvPrechecks().checks) {
      expect(c.user_message).not.toMatch(/PSA/i);
    }
  });
});
