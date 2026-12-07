import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  DEFAULT_IOU_TOLERANCE,
  parseKnownFailures,
  reconcileKnownFailures,
  type ActualFail,
  type KnownFailuresFile,
} from "../src/known-failures.ts";

const list = (cells: KnownFailuresFile["known"]): KnownFailuresFile => ({
  iou_tolerance: DEFAULT_IOU_TOLERANCE,
  known: cells,
});
const row = (id: string, cells: KnownFailuresFile["known"][0]["cells"]): KnownFailuresFile["known"][0] => ({
  case_id: id, reason: "x", cells,
});
const fail = (id: string, column: ActualFail["column"], iou: number | null): ActualFail => ({ case_id: id, column, iou });

const FILE: KnownFailuresFile = list([
  row("billy_cream", { app72: { iou: 0.397 } }),
  row("billy_busy", { orig: { iou: 0.84 }, app72: { iou: 0.839 }, app85_72: { iou: 0.835 } }),
]);

test("exact match of the listed cells exits cleanly", () => {
  const r = reconcileKnownFailures(
    [fail("billy_cream", "app72", 0.397), fail("billy_busy", "orig", 0.84), fail("billy_busy", "app72", 0.839), fail("billy_busy", "app85_72", 0.835)],
    FILE,
  );
  assert.equal(r.ok, true);
  assert.deepEqual(r.issues, []);
});

test("an IoU drift within the 0.01 tolerance is accepted", () => {
  const r = reconcileKnownFailures(
    [fail("billy_cream", "app72", 0.397 + 0.01), fail("billy_busy", "orig", 0.84 - 0.009), fail("billy_busy", "app72", 0.839), fail("billy_busy", "app85_72", 0.835)],
    FILE,
  );
  assert.equal(r.ok, true);
});

test("an IoU that moves more than 0.01 is a change (exit 1)", () => {
  const r = reconcileKnownFailures(
    [fail("billy_cream", "app72", 0.397 + 0.0101), fail("billy_busy", "orig", 0.84), fail("billy_busy", "app72", 0.839), fail("billy_busy", "app85_72", 0.835)],
    FILE,
  );
  assert.equal(r.ok, false);
  assert.equal(r.issues[0]!.kind, "moved");
  assert.match(r.issues[0]!.message, /moved from 0\.397 to 0\.407/);
});

test("a new unlisted failure is unknown (exit 1)", () => {
  const r = reconcileKnownFailures(
    [fail("billy_cream", "app72", 0.397), fail("billy_busy", "orig", 0.84), fail("billy_busy", "app72", 0.839), fail("billy_busy", "app85_72", 0.835), fail("new_row", "orig", 0.5)],
    FILE,
  );
  assert.equal(r.ok, false);
  assert.equal(r.issues.some((i) => i.kind === "unknown" && i.case_id === "new_row"), true);
});

test("a new cell on a listed row is a change (exit 1)", () => {
  const r = reconcileKnownFailures(
    [fail("billy_cream", "app72", 0.397), fail("billy_cream", "orig", 0.4), fail("billy_busy", "orig", 0.84), fail("billy_busy", "app72", 0.839), fail("billy_busy", "app85_72", 0.835)],
    FILE,
  );
  assert.equal(r.ok, false);
  assert.equal(r.issues[0]!.kind, "new_cell");
  assert.equal(r.issues[0]!.column, "orig");
});

test("a listed cell that now passes is stale: the entry must be removed (exit 1)", () => {
  const r = reconcileKnownFailures(
    [fail("billy_busy", "orig", 0.84), fail("billy_busy", "app72", 0.839), fail("billy_busy", "app85_72", 0.835)],
    FILE,
  );
  assert.equal(r.ok, false);
  assert.equal(r.issues[0]!.kind, "stale");
  assert.match(r.issues[0]!.message, /billy_cream \[app72] now passes/);
});

test("removing a listed row from the file while it still fails is unknown, not a silent pass", () => {
  const trimmed = list([row("billy_busy", { orig: { iou: 0.84 }, app72: { iou: 0.839 }, app85_72: { iou: 0.835 } })]);
  const r = reconcileKnownFailures(
    [fail("billy_cream", "app72", 0.397), fail("billy_busy", "orig", 0.84), fail("billy_busy", "app72", 0.839), fail("billy_busy", "app85_72", 0.835)],
    trimmed,
  );
  assert.equal(r.ok, false);
  assert.equal(r.issues[0]!.kind, "unknown");
});

test("committed known-failures.json parses, names the five rows, and marks the three tight assumption rows", () => {
  const file = parseKnownFailures(JSON.parse(readFileSync(resolve(import.meta.dirname, "../known-failures.json"), "utf8")));
  assert.equal(file.iou_tolerance, 0.01);
  assert.deepEqual(file.known.map((r) => r.case_id), [
    "t206_billy_light_cream_12pct",
    "t206_billy_busy_12pct",
    "modern_2p5x3p5_tight",
    "sample_card_back",
    "gate_white_border_modern_tight",
  ]);
  assert.deepEqual(Object.keys(file.known[0]!.cells), ["app72"]);
  const note = "possible print-window locator miss, unverified";
  for (const id of ["modern_2p5x3p5_tight", "sample_card_back", "gate_white_border_modern_tight"]) {
    const r = file.known.find((x) => x.case_id === id)!;
    assert.equal(r.locator_note, note);
    assert.equal(r.ground_truth_method, "assumption");
    assert.deepEqual(Object.keys(r.cells).sort(), ["app72", "app85_72", "orig"]);
  }
  for (const id of ["t206_billy_light_cream_12pct", "t206_billy_busy_12pct"]) {
    assert.equal(file.known.find((x) => x.case_id === id)!.locator_note, undefined);
  }
});
