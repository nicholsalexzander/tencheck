/**
 * App-encoded column for the precheck harness (report-only flips + a ground-truth hard rule).
 *
 *   npx tsx src/app-encoded.ts --root <repo root, or work/<sha> from prepare-ref.py> [--out out-app-encoded]
 *       [--mustpass-root ../precheck-mustpass] [--ground-truth ground-truth.json]
 *       [--known-failures known-failures.json] [--no-phone]
 *       [--real-dir <private dir> --real-gt <private gt json>]      (rows are skipped when absent)
 *
 * Columns per row: orig (the fixture file as-is, what run.ts feeds), app72 (prepareScanPhoto at 0.72) and
 * app85_72 (capture re-encoded at 0.85, then the app encode). Flips between columns are REPORT-ONLY and never
 * change the exit code; the existing run.ts must-pass gate is untouched.
 *
 * Hard rule (unchanged): a confident outline with IoU < 0.97 against ground truth, or any confident
 * outline on a no-card frame, is a failure. known-failures.json lists the cells that already fail at the
 * pinned ref; they are reported as [known]. The run still exits 1 on any new failure AND on any change
 * to a listed cell: a listed cell that now passes, a new cell on a listed row, or an IoU that moved by
 * more than iou_tolerance (0.01).
 *
 *   [--from-report out/report.json]  re-check known-failures against a previous report (no CV re-run)
 *   [--determinism]  run the determinism check (see src/determinism.ts); default exit 1 on any difference
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { appEncode } from "./app-encode.ts";
import { generatePhoneFixtures } from "./gen-phone-fixtures.ts";
import { judgeOutline, HARD_IOU_MIN, type GroundTruth, type Pt } from "./quad-iou.ts";
import { parseKnownFailures, reconcileKnownFailures, type ActualFail, type Column as KnownColumn } from "./known-failures.ts";
import { realSkipNotice } from "./real-skip.ts";

export type Column = "orig" | "app72" | "app85_72";
export const COLUMNS: Column[] = ["orig", "app72", "app85_72"];
export const ENCODER_COLUMNS: Column[] = ["app72", "app85_72"];
const WORK_LONG_PX = 1600; // card-vision.ts WORK_LONG_PX

type Row = { set: string; case_id: string; path: string; expected: string; gt: GroundTruth | undefined; gtSource: string; gtMethod: string };
type Obs = { decision: string; src: string | null; conf: boolean | null; quadNorm: Pt[] | null; size: [number, number]; bytes: number };

function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []; let cur: string[] = []; let f = ""; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ",") { cur.push(f); f = ""; }
    else if (c === "\n") { cur.push(f); rows.push(cur); cur = []; f = ""; }
    else if (c !== "\r") f += c;
  }
  if (f || cur.length) { cur.push(f); rows.push(cur); }
  const head = rows.shift()!;
  return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

export function decisionOf(pre: string | null, ok: boolean): string {
  if (pre) return `retake:${pre.replace(/^precheck_/, "")}`;
  return ok ? "PASS" : "retake:not_ok";
}

function arg(name: string, def?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

function toNorm(points: any[] | null | undefined, w: number, h: number): Pt[] | null {
  if (!points || points.length !== 4) return null;
  const s = Math.min(1, WORK_LONG_PX / Math.max(w, h));
  const ww = Math.max(1, Math.round(w * s)), wh = Math.max(1, Math.round(h * s));
  return points.map((p: any) => (Array.isArray(p) ? { x: p[0] / ww, y: p[1] / wh } : { x: p.x / ww, y: p.y / wh }));
}

function replayReport(reportPath: string, knownArg: string | undefined, here: string): number {
  const harness = resolve(here, "..");
  const knownPath = knownArg ?? join(harness, "known-failures.json");
  const knownFile = existsSync(knownPath) ? parseKnownFailures(JSON.parse(readFileSync(knownPath, "utf8"))) : { known: [], iou_tolerance: 0.01 };
  const report = JSON.parse(readFileSync(reportPath, "utf8"));
  const actual: ActualFail[] = (report.hard_failures ?? []).map((h: any) => ({ case_id: h.case_id, column: h.column, iou: h.iou }));
  const reconciled = reconcileKnownFailures(actual, knownFile);
  for (const i of reconciled.issues) console.log(`[${i.kind}] ${i.message}`);
  console.log(reconciled.ok ? "known-failures match" : `known-failures mismatch (${reconciled.issues.length})`);
  return reconciled.ok ? 0 : 1;
}

export async function main(): Promise<number> {
  const here = dirname(new URL(import.meta.url).pathname);
  if (process.argv.includes("--determinism")) {
    const det = await import("./determinism.ts");
    return det.main();
  }
  const replay = arg("from-report");
  if (replay) return replayReport(resolve(replay), arg("known-failures"), here);

  const harness = resolve(here, "..");
  const root = resolve(arg("root", process.env.TENCHECK_REPO_ROOT ?? resolve(harness, "../.."))!);
  const mp = resolve(arg("mustpass-root", join(harness, "../precheck-mustpass"))!);
  const out = resolve(arg("out", join(harness, "out-app-encoded"))!);
  mkdirSync(join(out, "encoded"), { recursive: true });
  const vision: any = await import(pathToFileURL(join(root, "apps/web/src/server/grading/cv/card-vision.ts")).href);
  const gradingDir = join(root, "packages/shared/src/grading");
  const shared: any = { ...(await import(pathToFileURL(join(gradingDir, "cv-prechecks.ts")).href)), ...(await import(pathToFileURL(join(gradingDir, "grade-rules.ts")).href)) };
  const gtFile = JSON.parse(readFileSync(arg("ground-truth", join(harness, "ground-truth.json"))!, "utf8"));

  const rows: Row[] = [];
  const addManifest = (set: string, mf: string) => {
    for (const r of parseCsv(readFileSync(mf, "utf8"))) {
      const g = gtFile.rows[r.case_id];
      rows.push({ set, case_id: r.case_id, path: join(dirname(mf), r.file), expected: r.expected, gtSource: g?.source ?? "none", gtMethod: g?.method ?? "none",
        gt: g ? { kind: g.kind, quadNorm: g.quad ? g.quad.map(([x, y]: number[]) => ({ x: x! / g.frame[0], y: y! / g.frame[1] })) : null } : undefined });
    }
  };
  addManifest("mustpass", join(mp, "manifest.csv"));
  addManifest("adversarial", join(mp, "adversarial/manifest.csv"));
  addManifest("gates", join(mp, "adversarial/gates/manifest.csv"));

  if (!process.argv.includes("--no-phone")) {
    for (const p of await generatePhoneFixtures(mp, join(harness, "images/phone"))) {
      rows.push({ set: "phone", case_id: p.case_id, path: p.file, expected: p.expected, gtSource: p.source, gtMethod: "generator",
        gt: { kind: "card", quadNorm: p.quad.map(([x, y]) => ({ x: x / 3024, y: y / 4032 })) } });
    }
  }
  const realDir = arg("real-dir"), realGt = arg("real-gt");
  let realSkipped: string | null = null;
  if (realDir && realGt && existsSync(realDir) && existsSync(realGt)) {
    // Private photos never live in the repo: ground truth is a private JSON {file: {frame:[w,h], quad:[[x,y]x4]}}.
    const g = JSON.parse(readFileSync(realGt, "utf8"));
    for (const [file, v] of Object.entries<any>(g)) {
      const p = join(realDir, file);
      if (!existsSync(p)) continue;
      rows.push({ set: "real", case_id: `real:${basename(file)}`, path: p, expected: "pass", gtSource: "private ground truth", gtMethod: "private",
        gt: { kind: "card", quadNorm: v.quad.map(([x, y]: number[]) => ({ x: x! / v.frame[0], y: y! / v.frame[1] })) } });
    }
  } else if (realDir || realGt) realSkipped = "real rows skipped: --real-dir/--real-gt not both present on this machine";

  const knownPath = arg("known-failures", join(harness, "known-failures.json"))!;
  const knownFile = existsSync(knownPath) ? parseKnownFailures(JSON.parse(readFileSync(knownPath, "utf8"))) : { known: [], iou_tolerance: 0.01 };

  const results: any[] = [];
  for (const row of rows) {
    const src = readFileSync(row.path);
    const meta = await sharp(src).metadata();
    const bufs: Record<Column, Buffer> = { orig: src, app72: Buffer.alloc(0), app85_72: Buffer.alloc(0) };
    const sizes: Record<string, [number, number]> = { orig: [meta.width!, meta.height!] };
    for (const [col, opts] of [["app72", {}], ["app85_72", { captureQuality: 0.85 }]] as const) {
      const e = await appEncode(src, opts);
      bufs[col] = e.jpeg; sizes[col] = [e.width, e.height];
      mkdirSync(join(out, "encoded", col), { recursive: true });
      writeFileSync(join(out, "encoded", col, `${row.case_id.replace(/[^\w.-]/g, "_")}.jpg`), e.jpeg);
    }
    const cols: Record<string, Obs & { hard: any }> = {};
    for (const col of COLUMNS) {
      const r = vision.inspectCardImageSafe(bufs[col], "front");
      const pre = r.precheck ? shared.firstFailingReason(r.precheck, { cv_prechecks: shared.cvPrechecks() }) : null;
      const conf = r.precheck?.card_like?.outline_confident ?? null;
      const [w, h] = sizes[col]!;
      const quadNorm = toNorm(r.quad?.points, w, h);
      cols[col] = { decision: decisionOf(pre, !!r.ok), src: r.photo?.quad_source ?? r.quad?.source ?? null, conf, quadNorm, size: [w, h], bytes: bufs[col].length,
        hard: judgeOutline({ confident: conf === true, quadNorm }, row.gt) };
    }
    results.push({ set: row.set, case_id: row.case_id, expected: row.expected, gt_method: row.gtMethod, gt_source: row.gtSource, cols });
    process.stderr.write(`${row.set}/${row.case_id}\n`);
  }

  const flips: Record<string, any[]> = {};
  const totals: Record<string, any> = {};
  for (const enc of ENCODER_COLUMNS) {
    flips[enc] = results.flatMap((r) => {
      const a = r.cols.orig, b = r.cols[enc];
      return a.decision !== b.decision || a.src !== b.src || a.conf !== b.conf
        ? [{ set: r.set, case_id: r.case_id, from: `${a.decision}|${a.src}|${a.conf ? "conf" : "nonconf"}`, to: `${b.decision}|${b.src}|${b.conf ? "conf" : "nonconf"}`,
            decision_changed: a.decision !== b.decision }] : [];
    });
    const dec = flips[enc]!.filter((f) => f.decision_changed);
    totals[enc] = { n: results.length, rows_changed: flips[enc]!.length, decision_changed: dec.length,
      pass_to_retake: dec.filter((f) => f.from.startsWith("PASS")).length, retake_to_pass: dec.filter((f) => f.to.startsWith("PASS")).length };
  }
  const strict: Record<string, any> = {};
  for (const col of COLUMNS) {
    const by: Record<string, [number, number]> = {};
    for (const r of results) {
      const d = r.cols[col].decision;
      const match = r.expected === "pass" ? d === "PASS" : d === `retake:${String(r.expected).replace(/^precheck_/, "")}`;
      (by[r.set] ??= [0, 0])[1]++; if (match) by[r.set]![0]++;
    }
    strict[col] = by;
  }
  const hard = results.flatMap((r) => COLUMNS.flatMap((col) => {
    const h = r.cols[col].hard;
    if (h.status !== "fail") return [];
    return [{ set: r.set, case_id: r.case_id, column: col, iou: h.iou, why: h.why, src: r.cols[col].src }];
  }));
  const actualFails: ActualFail[] = hard.map((h) => ({ case_id: h.case_id, column: h.column as KnownColumn, iou: h.iou }));
  const reconciled = reconcileKnownFailures(actualFails, knownFile);
  const knownBy = new Map(knownFile.known.map((k) => [k.case_id, k]));
  for (const h of hard) {
    const k = knownBy.get(h.case_id);
    h.known = !!(k && h.column in k.cells);
    h.known_reason = k?.reason ?? null;
    h.locator_note = k?.locator_note ?? null;
  }
  const skipped = results.filter((r) => r.cols.orig.hard.status === "skip" && r.gt_source !== "none").map((r) => r.case_id);
  const report = { generated: new Date().toISOString(), root, hard_iou_min: HARD_IOU_MIN, iou_tolerance: knownFile.iou_tolerance ?? 0.01, n: results.length, totals, strict_match_vs_expected: strict, flips, hard_failures: hard,
    unknown_hard_failures: reconciled.issues.filter((i) => i.kind === "unknown" || i.kind === "new_cell").length,
    known_mismatches: reconciled.issues, known_ok: reconciled.ok, ambiguous_skipped: skipped, realSkipped,
    rows: results.map((r) => ({ set: r.set, case_id: r.case_id, expected: r.expected, gt_method: r.gt_method,
      cols: Object.fromEntries(COLUMNS.map((c) => [c, { decision: r.cols[c].decision, src: r.cols[c].src, conf: r.cols[c].conf, size: r.cols[c].size, bytes: r.cols[c].bytes, iou: r.cols[c].hard.iou, hard: r.cols[c].hard.status }])) })) };
  writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 1));
  const md: string[] = [`# App-encoded column report`, `root ${root}; n=${results.length}; hard rule: confident outline IoU >= ${HARD_IOU_MIN}`, ""];
  md.push(...realSkipNotice(realSkipped));
  for (const enc of ENCODER_COLUMNS) {
    md.push(`## ${enc} vs orig: ${totals[enc].rows_changed}/${totals[enc].n} rows changed (${totals[enc].decision_changed} decision changes; PASS->retake ${totals[enc].pass_to_retake}, retake->PASS ${totals[enc].retake_to_pass})`);
    for (const f of flips[enc]!) md.push(`- ${f.set}/${f.case_id}: ${f.from} -> ${f.to}`);
    md.push("");
  }
  md.push(`## Hard failures (${hard.length}; list ok=${reconciled.ok}; issues ${reconciled.issues.length})`);
  for (const h of hard) md.push(`- ${h.known ? "[known] " : ""}${h.set}/${h.case_id} [${h.column}] ${h.why} src=${h.src}${h.locator_note ? " NOTE: "+h.locator_note : ""}`);
  if (reconciled.issues.length) {
    md.push("", "## Known-list mismatches (exit 1)");
    for (const i of reconciled.issues) md.push(`- [${i.kind}] ${i.message}`);
  }
  writeFileSync(join(out, "report.md"), md.join("\n") + "\n");
  console.log(md.join("\n"));
  return reconciled.ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().then((c) => process.exit(c));
