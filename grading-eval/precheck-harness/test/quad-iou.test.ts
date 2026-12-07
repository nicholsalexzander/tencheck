import { test } from "node:test";
import assert from "node:assert/strict";
import { judgeOutline, polygonArea, quadIoU, type Pt } from "../src/quad-iou.ts";

const sq = (x0: number, y0: number, x1: number, y1: number): Pt[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test("identical quads -> 1; disjoint -> 0; contained -> area ratio", () => {
  near(quadIoU(sq(0, 0, 1, 1), sq(0, 0, 1, 1)), 1);
  near(quadIoU(sq(0, 0, 1, 1), sq(2, 2, 3, 3)), 0);
  near(quadIoU(sq(0, 0, 2, 2), sq(0.5, 0.5, 1.5, 1.5)), 0.25);
});

test("half-shifted unit squares -> 1/3, symmetric", () => {
  near(quadIoU(sq(0, 0, 1, 1), sq(0.5, 0, 1.5, 1)), 1 / 3);
  near(quadIoU(sq(0.5, 0, 1.5, 1), sq(0, 0, 1, 1)), 1 / 3);
});

test("winding order and start corner do not matter", () => {
  const a = sq(0, 0, 4, 2);
  const rev = [...a].reverse();
  const rot = [a[2]!, a[3]!, a[0]!, a[1]!];
  near(quadIoU(a, rev), 1);
  near(quadIoU(a, rot), 1);
});

test("rotated square vs axis square: known value", () => {
  // unit square vs the same square rotated 45 deg about its centre (both area 1): intersection = regular octagon, area 2*(sqrt2-1)
  const c = 0.5, h = Math.SQRT1_2;
  const diamond: Pt[] = [{ x: c, y: c - h }, { x: c + h, y: c }, { x: c, y: c + h }, { x: c - h, y: c }];
  const inter = 2 * (Math.SQRT2 - 1);
  near(quadIoU(sq(0, 0, 1, 1), diamond), inter / (2 - inter), 1e-9);
  near(polygonArea(sq(0, 0, 3, 2)), 6);
});

test("degenerate quad -> 0", () => {
  near(quadIoU(sq(0, 0, 0, 0), sq(0, 0, 1, 1)), 0);
});

test("judgeOutline: threshold 0.97 is inclusive; non-confident outlines are never judged", () => {
  const gt = { kind: "card" as const, quadNorm: sq(0, 0, 1, 1) };
  assert.equal(judgeOutline({ confident: true, quadNorm: sq(0, 0, 1, 1) }, gt).status, "ok");
  assert.equal(judgeOutline({ confident: true, quadNorm: sq(0, 0, 1, 0.97) }, gt).status, "ok"); // IoU exactly 0.97
  assert.equal(judgeOutline({ confident: true, quadNorm: sq(0, 0, 1, 0.9699) }, gt).status, "fail");
  assert.equal(judgeOutline({ confident: false, quadNorm: sq(0.4, 0.4, 0.5, 0.5) }, gt).status, "ok");
  assert.equal(judgeOutline({ confident: null, quadNorm: null }, gt).status, "ok");
});

test("judgeOutline: no-card frame fails on any confident outline; ambiguous and missing ground truth are skipped; missing quad fails", () => {
  const o = { confident: true, quadNorm: sq(0, 0, 1, 1) };
  assert.equal(judgeOutline(o, { kind: "no-card", quadNorm: null }).status, "fail");
  assert.equal(judgeOutline(o, { kind: "ambiguous", quadNorm: null }).status, "skip");
  assert.equal(judgeOutline(o, undefined).status, "skip");
  assert.equal(judgeOutline({ confident: true, quadNorm: null }, { kind: "card", quadNorm: sq(0, 0, 1, 1) }).status, "fail");
});
