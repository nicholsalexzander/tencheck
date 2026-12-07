/**
 * Determinism check for the precheck harness.
 *
 *   npx tsx src/determinism.ts --root <repo root | work/<sha>> [--mustpass-root ../precheck-mustpass]
 *       [--out out-determinism] [--seed 20261207] [--columns orig,app72] [--no-phone]
 *       [--real-dir <private dir> --real-gt <private json>]
 *       [--extra-list break=/path/list.json] ...
 *       [--reuse-encoded <dir with app72/*.jpg>]
 *       [--report-only]          # still prints diffs, exits 0 (or set TENCHECK_DETERMINISM_REPORT_ONLY=1)
 *       [--concurrency 4]
 *
 * In one process, every job is inspected in manifest order, then in a seeded shuffle, then
 * a repeat of manifest order. The same three orders also run as three cold child processes
 * (a fresh process per order) because inspectCache in card-vision.ts will otherwise make the
 * in-process shuffle and repeat hit the first pass. Each job is also inspected standalone
 * in a fresh process. Exit 1 (default) if any job differs in decision, outline source,
 * confident flag, or quad IoU < 0.999 across those passes. Default is failing; CI may pass
 * --report-only if Chief prefers a report-only gate. This does not change the must-pass or
 * 0.97 hard-outline rules.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";
import sharp from "sharp";
import { appEncode } from "./app-encode.ts";
import { generatePhoneFixtures } from "./gen-phone-fixtures.ts";
import {
  DEFAULT_DETERMINISM_SEED,
  DETERMINISM_IOU_MIN,
  allPassDiffs,
  isConfidentOrPassing,
  seededShuffle,
  type Observation,
  type ObservationDiff,
} from "./determinism-compare.ts";
import { inspectFile, loadEngine } from "./determinism-worker.ts";
import { realSkipNotice } from "./real-skip.ts";

export type Job = { key: string; set: string; case_id: string; column: string; file: string };

type ExtraRow = { set: string; card: string; enc: string; path: string };

function arg(name: string, def?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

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

export function determinismExitCode(diffCount: number, reportOnly: boolean): number {
  if (diffCount === 0) return 0;
  return reportOnly ? 0 : 1;
}

export function reportOnlyRequested(argv = process.argv, env = process.env): boolean {
  return argv.includes("--report-only") || env.TENCHECK_DETERMINISM_REPORT_ONLY === "1";
}

function tsxCli(here: string): string {
  return resolve(here, "../node_modules/tsx/dist/cli.mjs");
}

function workerPath(here: string): string {
  return join(here, "determinism-worker.ts");
}

function safeName(id: string): string {
  return id.replace(/[^\w.-]/g, "_");
}

async function runColdBatch(here: string, root: string, jobs: Job[], tag: string): Promise<Record<string, Observation>> {
  const child = spawn(process.execPath, [tsxCli(here), workerPath(here), "--root", root, "--batch"], {
    stdio: ["pipe", "pipe", "inherit"],
    env: process.env,
  });
  const out: Record<string, Observation> = {};
  const rl = createInterface({ input: child.stdout!, crlfDelay: Infinity });
  const collected = new Promise<void>((resolveDone, reject) => {
    let exitCode: number | null = null;
    let ended = false;
    const maybe = () => {
      if (!ended || exitCode == null) return;
      if (exitCode !== 0) reject(new Error(`cold batch ${tag} exited ${exitCode}`));
      else resolveDone();
    };
    rl.on("line", (line) => {
      const t = line.trim();
      if (!t) return;
      const o = JSON.parse(t) as Observation & { id: string };
      out[o.id] = { decision: o.decision, src: o.src, conf: o.conf, quadNorm: o.quadNorm };
    });
    child.stdout!.on("end", () => { ended = true; maybe(); });
    child.on("error", reject);
    child.on("close", (code) => { exitCode = code ?? 0; maybe(); });
  });
  for (const j of jobs) child.stdin!.write(JSON.stringify({ id: j.key, file: j.file }) + "\n");
  child.stdin!.end();
  await collected;
  process.stderr.write(`[determinism] cold:${tag} done (${Object.keys(out).length})\n`);
  return out;
}

async function runStandalone(here: string, root: string, jobs: Job[], concurrency: number): Promise<Record<string, Observation>> {
  const out: Record<string, Observation> = {};
  let i = 0;
  async function worker() {
    while (true) {
      const j = jobs[i++];
      if (!j) return;
      const obs = await new Promise<Observation>((resolveObs, reject) => {
        const child = spawn(process.execPath, [tsxCli(here), workerPath(here), "--root", root, "--file", j.file, "--id", j.key], {
          stdio: ["ignore", "pipe", "inherit"],
          env: process.env,
        });
        let buf = "";
        child.stdout!.on("data", (d) => { buf += d; });
        child.on("error", reject);
        child.on("close", (code) => {
          if (code !== 0) { reject(new Error(`standalone ${j.key} exited ${code}: ${buf}`)); return; }
          const line = buf.trim().split("\n").pop()!;
          const o = JSON.parse(line) as Observation;
          resolveObs({ decision: o.decision, src: o.src, conf: o.conf, quadNorm: o.quadNorm });
        });
      });
      out[j.key] = obs;
      if (Object.keys(out).length % 10 === 0) process.stderr.write(`[determinism] standalone ${Object.keys(out).length}/${jobs.length}\n`);
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, () => worker()));
  process.stderr.write(`[determinism] standalone done (${Object.keys(out).length})\n`);
  return out;
}

export async function main(): Promise<number> {
  const here = dirname(fileURLToPath(import.meta.url));
  const harness = resolve(here, "..");
  const root = resolve(arg("root", process.env.TENCHECK_REPO_ROOT ?? resolve(harness, "../.."))!);
  const mp = resolve(arg("mustpass-root", join(harness, "../precheck-mustpass"))!);
  const out = resolve(arg("out", join(harness, "out-determinism"))!);
  mkdirSync(join(out, "encoded", "app72"), { recursive: true });
  const seed = Number(arg("seed", String(DEFAULT_DETERMINISM_SEED)));
  const columns = (arg("columns", "orig,app72") ?? "orig,app72").split(",").map((s) => s.trim()).filter(Boolean);
  const concurrency = Number(arg("concurrency", "4"));
  const reuseEncoded = arg("reuse-encoded");
  const reportOnly = reportOnlyRequested();

  type Row = { set: string; case_id: string; path: string };
  const rows: Row[] = [];
  const addManifest = (set: string, mf: string) => {
    if (!existsSync(mf)) throw new Error(`missing manifest ${mf}`);
    for (const r of parseCsv(readFileSync(mf, "utf8"))) {
      rows.push({ set, case_id: r.case_id, path: join(dirname(mf), r.file) });
    }
  };
  addManifest("mustpass", join(mp, "manifest.csv"));
  addManifest("adversarial", join(mp, "adversarial/manifest.csv"));
  addManifest("gates", join(mp, "adversarial/gates/manifest.csv"));

  if (!process.argv.includes("--no-phone")) {
    for (const p of await generatePhoneFixtures(mp, join(harness, "images/phone"))) {
      rows.push({ set: "phone", case_id: p.case_id, path: p.file });
    }
  }
  const realDir = arg("real-dir"), realGt = arg("real-gt");
  let realSkipped: string | null = null;
  if (realDir && realGt && existsSync(realDir) && existsSync(realGt)) {
    const g = JSON.parse(readFileSync(realGt, "utf8"));
    for (const file of Object.keys(g)) {
      const p = join(realDir, file);
      if (!existsSync(p)) continue;
      rows.push({ set: "real", case_id: `real:${basename(file)}`, path: p });
    }
  } else if (realDir || realGt) realSkipped = "real rows skipped: --real-dir/--real-gt not both present on this machine";

  for (const raw of process.argv) {
    // --extra-list is parsed via index; skip bare tokens
  }
  const extras: string[] = [];
  for (let i = 0; i < process.argv.length; i++) {
    if (process.argv[i] === "--extra-list") extras.push(process.argv[i + 1] ?? "");
  }
  for (const spec of extras) {
    const eq = spec.indexOf("=");
    if (eq < 0) throw new Error(`--extra-list expects name=/path, got ${spec}`);
    const listPath = resolve(spec.slice(eq + 1));
    const list = JSON.parse(readFileSync(listPath, "utf8")) as ExtraRow[];
    for (const r of list) {
      if (!existsSync(r.path)) throw new Error(`extra-list image missing: ${r.path}`);
      rows.push({ set: r.set, case_id: `${r.set}:${r.card}__${r.enc}`, path: r.path });
    }
  }

  const jobs: Job[] = [];
  for (const row of rows) {
    const src = readFileSync(row.path);
    for (const col of columns) {
      let file = row.path;
      if (col !== "orig") {
        const name = `${safeName(row.case_id)}.jpg`;
        const cached = reuseEncoded ? join(reuseEncoded, col, name) : null;
        const dest = join(out, "encoded", col, name);
        if (cached && existsSync(cached)) {
          file = cached;
        } else if (existsSync(dest) && dest !== file) {
          file = dest;
        } else {
          const e = await appEncode(src, col === "app85_72" ? { captureQuality: 0.85 } : {});
          mkdirSync(dirname(dest), { recursive: true });
          writeFileSync(dest, e.jpeg);
          file = dest;
        }
      }
      jobs.push({ key: `${row.case_id}|${col}`, set: row.set, case_id: row.case_id, column: col, file });
    }
  }
  process.stderr.write(`[determinism] ${rows.length} rows, ${jobs.length} jobs, seed=${seed}, columns=${columns.join(",")}\n`);

  const passes: Record<string, Record<string, Observation>> = {};

  process.stderr.write("[determinism] in-process manifest / shuffle / repeat (shared inspectCache)\n");
  const engine = await loadEngine(root);
  async function inProcess(order: Job[], tag: string): Promise<Record<string, Observation>> {
    const acc: Record<string, Observation> = {};
    let n = 0;
    for (const j of order) {
      const o = await inspectFile(engine, j.file);
      acc[j.key] = { decision: o.decision, src: o.src, conf: o.conf, quadNorm: o.quadNorm };
      n++;
      if (n % 10 === 0) process.stderr.write(`[determinism] in-process ${tag} ${n}/${order.length}\n`);
    }
    process.stderr.write(`[determinism] in-process ${tag} done\n`);
    return acc;
  }
  passes["inprocess:manifest"] = await inProcess(jobs, "manifest");
  passes["inprocess:shuffle"] = await inProcess(seededShuffle(jobs, seed), "shuffle");
  passes["inprocess:repeat"] = await inProcess(jobs, "repeat");

  process.stderr.write("[determinism] cold child-process passes (fresh process per order)\n");
  passes["cold:manifest"] = await runColdBatch(here, root, jobs, "manifest");
  passes["cold:shuffle"] = await runColdBatch(here, root, seededShuffle(jobs, seed), "shuffle");
  passes["cold:repeat"] = await runColdBatch(here, root, jobs, "repeat");

  process.stderr.write("[determinism] standalone fresh process per job\n");
  passes["standalone"] = await runStandalone(here, root, jobs, concurrency);

  const passNames = Object.keys(passes);
  const differing: {
    key: string; set: string; case_id: string; column: string;
    diffs: ObservationDiff[];
    results: Record<string, { decision: string; src: string | null; conf: boolean | null }>;
    affects_confident_or_passing: boolean;
  }[] = [];
  for (const j of jobs) {
    const runs: Record<string, Observation> = {};
    for (const p of passNames) {
      const o = passes[p]![j.key];
      if (!o) throw new Error(`missing observation for ${j.key} in ${p}`);
      runs[p] = o;
    }
    const diffs = allPassDiffs(runs);
    if (!diffs.length) continue;
    const results = Object.fromEntries(passNames.map((p) => [p, { decision: runs[p]!.decision, src: runs[p]!.src, conf: runs[p]!.conf }]));
    differing.push({
      key: j.key, set: j.set, case_id: j.case_id, column: j.column, diffs, results,
      affects_confident_or_passing: Object.values(runs).some(isConfidentOrPassing),
    });
  }

  const nConf = differing.filter((d) => d.affects_confident_or_passing).length;
  const report = {
    generated: new Date().toISOString(),
    root,
    seed,
    columns,
    iou_min: DETERMINISM_IOU_MIN,
    report_only: reportOnly,
    n_rows: rows.length,
    n_jobs: jobs.length,
    n_non_deterministic: differing.length,
    n_affects_confident_or_passing: nConf,
    realSkipped,
    caveat: "in-process shuffle and repeat share inspectCache (card-vision.ts, max 32) with the first pass, so they often match even when order-dependent computation would not. The cold:* passes are a fresh process per order and are the order-effect test. standalone is a fresh process per job.",
    leak_leads: [
      "apps/web/src/server/grading/cv/card-vision.ts inspectCache = Map, INSPECT_CACHE_MAX=32, key face:glareOpening:sleeveBand:sha256(buf). Cache hits hide later in-process passes; eviction + mutation of a cached CardVisionResult would be order-dependent.",
      "apps/web/src/server/grading/cv/card-locator.ts candidateCache = WeakMap<EdgeMap, Candidate[]>. Safe if every EdgeMap is per-call; unsafe if an EdgeMap or its typed arrays are reused across images.",
      "apps/web/src/server/grading/cv/precheck-reference.ts BLUESTEIN_KERNELS = Map<n, kernel> is filled once and then only read (chirp / bHat are not mutated in fftBluestein).",
    ],
    differing,
  };
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 1));

  const md: string[] = [
    `# Determinism report`,
    "",
    `- jobs: ${jobs.length} (${rows.length} rows × ${columns.join(",")})`,
    `- seed: ${seed}`,
    `- non-deterministic jobs: ${differing.length}`,
    `- of those, affects confident or passing outline: ${nConf}`,
    `- report-only: ${reportOnly}`,
    `- default exit is 1 on any difference; pass --report-only or TENCHECK_DETERMINISM_REPORT_ONLY=1 for a report-only CI gate`,
    "",
    ...realSkipNotice(realSkipped),
    report.caveat,
    "",
  ];
  if (!differing.length) md.push("All jobs were identical across in-process, cold-order, and standalone passes.");
  for (const d of differing) {
    md.push(`## ${d.key}${d.affects_confident_or_passing ? " (affects confident or passing)" : ""}`);
    for (const [p, r] of Object.entries(d.results)) md.push(`- ${p}: ${r.decision}|${r.src}|${r.conf ? "conf" : "nonconf"}`);
    for (const x of d.diffs) md.push(`  - ${x.field} ${x.passes[0]} vs ${x.passes[1]}: ${x.a} → ${x.b}${x.iou != null ? ` iou=${x.iou}` : ""}`);
    md.push("");
  }
  writeFileSync(join(out, "report.md"), md.join("\n") + "\n");
  console.log(md.join("\n"));
  const code = determinismExitCode(differing.length, reportOnly);
  process.stderr.write(`[determinism] exit ${code} (${differing.length} differing jobs)\n`);
  return code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then((c) => process.exit(c));
}
