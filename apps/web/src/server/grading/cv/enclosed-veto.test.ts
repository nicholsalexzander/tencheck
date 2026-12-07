import { afterEach, describe, expect, it } from "vitest";
import { GRADE_RULES, type GradeRulesFile } from "@tencheck/shared";
import {
  ENCLOSED_VETO_FLOOR_ENV,
  ENCLOSED_VETO_FULL_SUPPORT,
  ENCLOSING_FULL_SUPPORT,
  enclosedByObject,
  enclosedVetoFloorActive,
  fullLengthSupport,
  quadArea,
  type Candidate,
  type EdgeMap,
  type Quad,
  type SideSupport,
} from "./card-locator";
import { inspectCacheKey } from "./card-vision";

const saved = process.env[ENCLOSED_VETO_FLOOR_ENV];
afterEach(() => {
  if (saved === undefined) delete process.env[ENCLOSED_VETO_FLOOR_ENV];
  else process.env[ENCLOSED_VETO_FLOOR_ENV] = saved;
});

function rulesWithFloor(enabled: boolean): GradeRulesFile {
  return {
    ...GRADE_RULES,
    enclosed_veto_floor: { ...GRADE_RULES.enclosed_veto_floor!, enabled },
  };
}

function support(minStep = 40): SideSupport {
  return { sides: [1, 1, 1, 1], min: 1, mean: 1, continued: false, steady: true, minStep };
}

function cand(quad: Quad, minStep = 40): Candidate {
  return { quad, support: support(minStep), score: 1, area: quadArea(quad) };
}

function blankEm(w: number, h: number): EdgeMap {
  const n = w * h;
  const luma = new Float32Array(n);
  return {
    w,
    h,
    edge: new Uint8Array(n),
    dir: new Float32Array(n),
    mag: new Float32Array(n),
    luma,
    chans: [luma],
  };
}

/** Paint `frac` of each side of `q` as aligned edge pixels (a 5-px band along the normal). */
function paintQuadEdges(em: EdgeMap, q: Quad, frac: number): void {
  for (let i = 0; i < 4; i++) {
    const a = q[i]!, b = q[(i + 1) % 4]!;
    const vx = b.x - a.x;
    const vy = b.y - a.y;
    const len = Math.hypot(vx, vy);
    const nx = -vy / len;
    const ny = vx / len;
    let normal = Math.atan2(ny, nx);
    if (normal < 0) normal += Math.PI;
    const steps = Math.max(12, Math.round(len));
    const until = Math.round(steps * frac);
    for (let k = 0; k < until; k++) {
      const t = k / steps;
      const x = Math.round(a.x + vx * t);
      const y = Math.round(a.y + vy * t);
      for (let o = -2; o <= 2; o++) {
        const xx = x + Math.round(nx * o);
        const yy = y + Math.round(ny * o);
        if (xx < 0 || yy < 0 || xx >= em.w || yy >= em.h) continue;
        const idx = yy * em.w + xx;
        em.edge[idx] = 1;
        em.dir[idx] = normal;
        em.mag[idx] = 100;
      }
    }
  }
}

function sceneWithOuterSupport(targetMin: number, targetMax: number): { em: EdgeMap; inner: Candidate; outer: Candidate } {
  const innerQ: Quad = [
    { x: 70, y: 55 },
    { x: 134, y: 55 },
    { x: 134, y: 145 },
    { x: 70, y: 145 },
  ];
  const outerQ: Quad = [
    { x: 50, y: 30 },
    { x: 150, y: 30 },
    { x: 150, y: 170 },
    { x: 50, y: 170 },
  ];
  const inner = cand(innerQ);
  const outer = cand(outerQ);
  for (const frac of [0.62, 0.64, 0.66, 0.68, 0.7, 0.72, 0.58, 0.74]) {
    const em = blankEm(200, 200);
    paintQuadEdges(em, outerQ, frac);
    const s = fullLengthSupport(em, outerQ);
    if (s > targetMin && s < targetMax) return { em, inner, outer };
  }
  throw new Error("could not build an enclosing quad whose full-length support sits between the two floors");
}

describe("enclosedVetoFloorActive", () => {
  it("unset, empty, 0 and off are false; 1, on, true and yes are true", () => {
    expect(enclosedVetoFloorActive({})).toBe(false);
    expect(enclosedVetoFloorActive({ [ENCLOSED_VETO_FLOOR_ENV]: undefined })).toBe(false);
    expect(enclosedVetoFloorActive({ [ENCLOSED_VETO_FLOOR_ENV]: "" })).toBe(false);
    expect(enclosedVetoFloorActive({ [ENCLOSED_VETO_FLOOR_ENV]: "0" })).toBe(false);
    expect(enclosedVetoFloorActive({ [ENCLOSED_VETO_FLOOR_ENV]: "off" })).toBe(false);
    expect(enclosedVetoFloorActive({ [ENCLOSED_VETO_FLOOR_ENV]: "false" })).toBe(false);
    expect(enclosedVetoFloorActive({ [ENCLOSED_VETO_FLOOR_ENV]: "no" })).toBe(false);
    expect(enclosedVetoFloorActive({ [ENCLOSED_VETO_FLOOR_ENV]: "1" })).toBe(true);
    expect(enclosedVetoFloorActive({ [ENCLOSED_VETO_FLOOR_ENV]: "on" })).toBe(true);
    expect(enclosedVetoFloorActive({ [ENCLOSED_VETO_FLOOR_ENV]: "true" })).toBe(true);
    expect(enclosedVetoFloorActive({ [ENCLOSED_VETO_FLOOR_ENV]: "yes" })).toBe(true);
  });

  it("JSON default false gives the floor off; JSON true with no env gives it on", () => {
    expect(GRADE_RULES.enclosed_veto_floor?.enabled).toBe(false);
    expect(enclosedVetoFloorActive({}, GRADE_RULES)).toBe(false);
    expect(enclosedVetoFloorActive({}, rulesWithFloor(false))).toBe(false);
    expect(enclosedVetoFloorActive({}, rulesWithFloor(true))).toBe(true);
  });

  it("env on overrides JSON false; env off overrides JSON true", () => {
    const jsonOff = rulesWithFloor(false);
    const jsonOn = rulesWithFloor(true);
    expect(enclosedVetoFloorActive({ [ENCLOSED_VETO_FLOOR_ENV]: "1" }, jsonOff)).toBe(true);
    expect(enclosedVetoFloorActive({ [ENCLOSED_VETO_FLOOR_ENV]: "on" }, jsonOff)).toBe(true);
    expect(enclosedVetoFloorActive({ [ENCLOSED_VETO_FLOOR_ENV]: "true" }, jsonOff)).toBe(true);
    expect(enclosedVetoFloorActive({ [ENCLOSED_VETO_FLOOR_ENV]: "yes" }, jsonOff)).toBe(true);
    expect(enclosedVetoFloorActive({ [ENCLOSED_VETO_FLOOR_ENV]: "0" }, jsonOn)).toBe(false);
    expect(enclosedVetoFloorActive({ [ENCLOSED_VETO_FLOOR_ENV]: "off" }, jsonOn)).toBe(false);
    expect(enclosedVetoFloorActive({ [ENCLOSED_VETO_FLOOR_ENV]: "false" }, jsonOn)).toBe(false);
    expect(enclosedVetoFloorActive({ [ENCLOSED_VETO_FLOOR_ENV]: "no" }, jsonOn)).toBe(false);
  });
});

describe("enclosedByObject veto floor", () => {
  it("JSON default false: enclosedByObject uses 0.60 (unchanged vs current head)", () => {
    expect(ENCLOSING_FULL_SUPPORT).toBe(0.6);
    expect(ENCLOSED_VETO_FULL_SUPPORT).toBe(0.75);
    expect(GRADE_RULES.enclosed_veto_floor?.enabled).toBe(false);
    delete process.env[ENCLOSED_VETO_FLOOR_ENV];
    expect(enclosedVetoFloorActive()).toBe(false);

    const { em, inner, outer } = sceneWithOuterSupport(0.6, 0.75);
    expect(fullLengthSupport(em, outer.quad)).toBeGreaterThanOrEqual(0.6);
    expect(fullLengthSupport(em, outer.quad)).toBeLessThan(0.75);
    expect(enclosedByObject(em, [inner, outer], inner, {}, GRADE_RULES)).toBe(true);
  });

  it("JSON true with no env: the same mid-support encloser no longer vetoes", () => {
    const { em, inner, outer } = sceneWithOuterSupport(0.6, 0.75);
    expect(enclosedByObject(em, [inner, outer], inner, {}, rulesWithFloor(true))).toBe(false);
  });

  it("env on overrides JSON false", () => {
    const { em, inner, outer } = sceneWithOuterSupport(0.6, 0.75);
    expect(enclosedByObject(em, [inner, outer], inner, { [ENCLOSED_VETO_FLOOR_ENV]: "1" }, rulesWithFloor(false))).toBe(
      false,
    );
  });

  it("env off overrides JSON true", () => {
    const { em, inner, outer } = sceneWithOuterSupport(0.6, 0.75);
    expect(enclosedByObject(em, [inner, outer], inner, { [ENCLOSED_VETO_FLOOR_ENV]: "0" }, rulesWithFloor(true))).toBe(
      true,
    );
  });
});

describe("inspectCacheKey enclosed-veto flag", () => {
  it("includes the effective floor setting from JSON and env", () => {
    const buf = Buffer.from("enclosed-veto-cache-key");
    const jsonOff = inspectCacheKey(buf, "front", {}, rulesWithFloor(false));
    const jsonOn = inspectCacheKey(buf, "front", {}, rulesWithFloor(true));
    const envOn = inspectCacheKey(buf, "front", { [ENCLOSED_VETO_FLOOR_ENV]: "1" }, rulesWithFloor(false));
    const envOff = inspectCacheKey(buf, "front", { [ENCLOSED_VETO_FLOOR_ENV]: "0" }, rulesWithFloor(true));
    expect(jsonOff).not.toBe(jsonOn);
    expect(jsonOn).toContain("evf");
    expect(jsonOff).not.toContain("evf");
    expect(envOn).toContain("evf");
    expect(envOff).not.toContain("evf");
    expect(envOn).toBe(jsonOn);
    expect(envOff).toBe(jsonOff);
  });
});
