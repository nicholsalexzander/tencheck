import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_DETERMINISM_SEED,
  DETERMINISM_IOU_MIN,
  allPassDiffs,
  isConfidentOrPassing,
  mulberry32,
  pairDiff,
  seededShuffle,
  type Observation,
} from "../src/determinism-compare.ts";
import { determinismExitCode, reportOnlyRequested } from "../src/determinism.ts";
import { realSkipNotice } from "../src/real-skip.ts";
import type { Pt } from "../src/quad-iou.ts";

const unit: Pt[] = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
const slightly: Pt[] = [{ x: 0, y: 0 }, { x: 0.9995, y: 0 }, { x: 0.9995, y: 0.9995 }, { x: 0, y: 0.9995 }];
const off: Pt[] = [{ x: 0, y: 0 }, { x: 0.9, y: 0 }, { x: 0.9, y: 0.9 }, { x: 0, y: 0.9 }];

const pass: Observation = { decision: "PASS", src: "fitted", conf: true, quadNorm: unit };
const passCopy: Observation = { decision: "PASS", src: "fitted", conf: true, quadNorm: unit };
const retake: Observation = { decision: "retake:aspect", src: "fitted", conf: false, quadNorm: unit };

describe("seededShuffle", () => {
  it("is deterministic for the default seed and a permutation of the input", () => {
    const items = Array.from({ length: 20 }, (_, i) => i);
    const a = seededShuffle(items, DEFAULT_DETERMINISM_SEED);
    const b = seededShuffle(items, DEFAULT_DETERMINISM_SEED);
    assert.deepEqual(a, b);
    assert.notDeepEqual(a, items);
    assert.deepEqual([...a].sort((x, y) => x - y), items);
  });
  it("changes order when the seed changes", () => {
    const items = Array.from({ length: 20 }, (_, i) => i);
    assert.notDeepEqual(seededShuffle(items, 1), seededShuffle(items, 2));
  });
  it("does not mutate the input", () => {
    const items = [1, 2, 3, 4, 5];
    seededShuffle(items, 7);
    assert.deepEqual(items, [1, 2, 3, 4, 5]);
  });
  it("mulberry32 is in [0,1)", () => {
    const rnd = mulberry32(DEFAULT_DETERMINISM_SEED);
    for (let i = 0; i < 100; i++) {
      const x = rnd();
      assert.ok(x >= 0 && x < 1);
    }
  });
});

describe("observation comparison", () => {
  it("identical observations have no diffs", () => {
    assert.deepEqual(pairDiff(pass, passCopy, "manifest", "shuffle"), []);
    assert.deepEqual(allPassDiffs({ manifest: pass, shuffle: passCopy, repeat: pass, standalone: passCopy }), []);
  });
  it("flags a decision change and names the passes", () => {
    const d = pairDiff(pass, retake, "manifest", "standalone");
    assert.equal(d.length, 2); // decision + conf
    assert.ok(d.some((x) => x.field === "decision" && x.a === "PASS" && x.b === "retake:aspect"));
    assert.deepEqual(d[0]!.passes, ["manifest", "standalone"]);
  });
  it("flags outline source and confident-flag changes", () => {
    const a: Observation = { ...pass, src: "located" };
    const b: Observation = { ...pass, conf: false };
    assert.equal(pairDiff(pass, a, "a", "b")[0]!.field, "src");
    assert.equal(pairDiff(pass, b, "a", "b")[0]!.field, "conf");
  });
  it("quad IoU below 0.999 is a failure; 1.0 is not", () => {
    const far: Observation = { ...pass, quadNorm: off };
    const d = pairDiff(pass, far, "cold:manifest", "cold:shuffle");
    assert.equal(d.length, 1);
    assert.equal(d[0]!.field, "quad");
    assert.ok((d[0]!.iou ?? 1) < DETERMINISM_IOU_MIN);
    assert.deepEqual(pairDiff(pass, { ...pass, quadNorm: unit }, "a", "b"), []);
  });
  it("quad IoU at or above 0.999 is accepted", () => {
    // A 0.0005 inset on a unit square has IoU well above 0.999.
    const close: Observation = { ...pass, quadNorm: slightly };
    const d = pairDiff(pass, close, "a", "b");
    assert.deepEqual(d, []);
  });
  it("null quad vs present quad is a difference", () => {
    const none: Observation = { ...pass, quadNorm: null };
    const d = pairDiff(pass, none, "a", "b");
    assert.equal(d[0]!.field, "quad");
    assert.equal(d[0]!.iou, 0);
  });
  it("two null quads are not a quad difference", () => {
    const a: Observation = { decision: "retake:card_not_found", src: null, conf: false, quadNorm: null };
    assert.deepEqual(pairDiff(a, { ...a }, "a", "b"), []);
  });
});

describe("confident / passing and exit code", () => {
  it("isConfidentOrPassing is true for PASS or a confident outline", () => {
    assert.equal(isConfidentOrPassing(pass), true);
    assert.equal(isConfidentOrPassing({ decision: "retake:aspect", src: "fitted", conf: true, quadNorm: unit }), true);
    assert.equal(isConfidentOrPassing(retake), false);
  });
  it("defaults to exit 1 on diffs, and 0 when report-only", () => {
    assert.equal(determinismExitCode(0, false), 0);
    assert.equal(determinismExitCode(0, true), 0);
    assert.equal(determinismExitCode(3, false), 1);
    assert.equal(determinismExitCode(3, true), 0);
  });
  it("report-only is flagged by --report-only or TENCHECK_DETERMINISM_REPORT_ONLY=1", () => {
    assert.equal(reportOnlyRequested(["node", "x"], {}), false);
    assert.equal(reportOnlyRequested(["node", "x", "--report-only"], {}), true);
    assert.equal(reportOnlyRequested(["node", "x"], { TENCHECK_DETERMINISM_REPORT_ONLY: "1" }), true);
  });
});

describe("realSkipNotice", () => {
  it("is empty when real rows were not requested or were loaded", () => {
    assert.deepEqual(realSkipNotice(null), []);
    assert.deepEqual(realSkipNotice(undefined), []);
  });
  it("returns the skip message as report/console lines when rows were skipped", () => {
    const msg = "real rows skipped: --real-dir/--real-gt not both present on this machine";
    assert.deepEqual(realSkipNotice(msg), [msg, ""]);
  });
});
