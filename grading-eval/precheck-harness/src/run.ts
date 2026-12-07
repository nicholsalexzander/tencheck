/**
 * Run the real TypeScript precheck (card-vision.ts + cv-prechecks.ts)
 * from a prepared repo snapshot on every must-pass manifest image.
 *
 *   npx tsx src/run.ts --ref d8926d820e44d2e80a1f4416233efa6eb43590ce
 *   npx tsx src/run.ts --diff SHA_A SHA_B
 *
 * Read-only: no git writes, no Gemini, no threshold changes.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

type PrecheckCardLike = {
  quad_detected: boolean;
  aspect_error_pct: number;
  print_energy: number;
  colorfulness: number;
};
type PrecheckScreenMoire = { grid_score: number };
type PrecheckHolderPlastic = {
  rigid_outer_edge: boolean;
  double_outline: boolean;
  edge_specular_bands: boolean;
  slab_label: boolean;
  signal_count: number;
};
type FindingsPrecheck = {
  card_like: PrecheckCardLike;
  screen_moire: PrecheckScreenMoire;
  holder_plastic: PrecheckHolderPlastic;
};

type CaseRow = {
  case_id: string;
  file: string;
  expected: string;
  source: string;
  license: string;
  sha256: string;
  notes?: string;
};

type ResultRow = {
  case_id: string;
  file: string;
  expected: string;
  ok: boolean;
  reason: string | null;
  verdict: "pass" | "fail" | "error";
  match: boolean;
  quad_detected: boolean | null;
  aspect_error_pct: number | null;
  print_energy: number | null;
  colorfulness: number | null;
  grid_score: number | null;
  holder_signals: string;
  signal_count: number | null;
  residual_px: number | null;
  frame_margin_pct: number | null;
  quad_source: string;
  photo_quad_source: string;
  inspect_ok: boolean | null;
  error?: string;
  elapsed_ms: number;
};

const HERE = dirname(fileURLToPath(import.meta.url));
const HARNESS = resolve(HERE, "..");
const DEFAULT_REF = "d8926d820e44d2e80a1f4416233efa6eb43590ce";
const DEFAULT_MANIFEST = resolve(
  HARNESS,
  "../precheck-mustpass/manifest.csv",
);

function arg(flag: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(flag);
  if (i >= 0 && process.argv[i + 1] && !process.argv[i + 1]!.startsWith("--")) {
    return process.argv[i + 1];
  }
  return fallback;
}

function has(flag: string): boolean {
  return process.argv.includes(flag);
}

function parseCsv(text: string): CaseRow[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
  if (!lines.length) return [];
  const header = splitCsv(lines[0]!);
  const rows: CaseRow[] = [];
  for (const line of lines.slice(1)) {
    const cols = splitCsv(line);
    const rec: Record<string, string> = {};
    header.forEach((h, i) => {
      rec[h] = cols[i] ?? "";
    });
    rows.push({
      case_id: rec.case_id,
      file: rec.file,
      expected: rec.expected,
      source: rec.source ?? rec["source URL or derivation"] ?? "",
      license: rec.license,
      sha256: rec.sha256,
      notes: rec.notes || undefined,
    });
  }
  return rows;
}

function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (q) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

function csvEscape(v: string): string {
  if (/[",\n]/.test(v)) return `"${v.replaceAll('"', '""')}"`;
  return v;
}

function holderSignals(h: PrecheckHolderPlastic | null): string {
  if (!h) return "";
  const tags: string[] = [];
  if (h.rigid_outer_edge) tags.push("rigid_outer_edge");
  if (h.double_outline) tags.push("double_outline");
  if (h.edge_specular_bands) tags.push("edge_specular_bands");
  if (h.slab_label) tags.push("slab_label");
  return tags.length ? tags.join("|") : "none";
}

function expectedPass(expected: string): boolean {
  return expected.trim().toLowerCase() === "pass";
}

async function loadEngine(ref: string) {
  const work = join(HARNESS, "work", ref);
  if (!existsSync(work)) {
    execFileSync("python3", [join(HERE, "prepare-ref.py"), ref], { stdio: "inherit" });
  }
  const cv = pathToFileURL(join(work, "apps/web/src/server/grading/cv/card-vision.ts")).href;
  const shared = pathToFileURL(join(work, "shared.ts")).href;
  const vision = (await import(cv)) as {
    inspectCardImageSafe: (
      buf: Buffer,
      face?: "front" | "back",
    ) => {
      ok: boolean;
      precheck?: FindingsPrecheck;
      photo?: { quad_detected: boolean; quad_fit_residual_px: number; frame_margin_pct: number; quad_source?: string };
      quad?: { source?: string };
      reason?: string;
      uncomputable?: boolean;
    };
  };
  const rules = (await import(shared)) as {
    firstFailingReason: (precheck: unknown, rules: { cv_prechecks: unknown }) => string | null;
    cvPrechecks: () => unknown;
    GRADE_RULES: { cv_prechecks: unknown };
    FAIL_CLOSED_PRECHECK: FindingsPrecheck;
  };
  return { vision, rules, work };
}

async function runManifest(ref: string, manifestPath: string): Promise<{ ref: string; rows: ResultRow[] }> {
  const { vision, rules } = await loadEngine(ref);
  const root = dirname(manifestPath);
  const cases = parseCsv(readFileSync(manifestPath, "utf8"));
  const rows: ResultRow[] = [];
  for (const c of cases) {
    const imgPath = isAbsolute(c.file) ? c.file : resolve(root, c.file);
    const t0 = Date.now();
    const row: ResultRow = {
      case_id: c.case_id,
      file: c.file,
      expected: c.expected,
      ok: false,
      reason: null,
      verdict: "error",
      match: false,
      quad_detected: null,
      aspect_error_pct: null,
      print_energy: null,
      colorfulness: null,
      grid_score: null,
      holder_signals: "",
      signal_count: null,
      residual_px: null,
      frame_margin_pct: null,
      quad_source: "",
      photo_quad_source: "",
      inspect_ok: null,
      elapsed_ms: 0,
    };
    try {
      if (!existsSync(imgPath)) throw new Error(`missing image: ${imgPath}`);
      const buf = readFileSync(imgPath);
      const digest = createHash("sha256").update(buf).digest("hex");
      if (c.sha256 && c.sha256 !== digest) {
        throw new Error(`sha256 mismatch: manifest ${c.sha256} file ${digest}`);
      }
      const face = /back/i.test(c.case_id) || /back/i.test(c.file) ? "back" : "front";
      const result = vision.inspectCardImageSafe(buf, face as "front" | "back");
      const precheck = result.precheck ?? rules.FAIL_CLOSED_PRECHECK;
      const reason = rules.firstFailingReason(precheck, { cv_prechecks: rules.cvPrechecks() });
      const cl = precheck.card_like;
      const sm = precheck.screen_moire;
      const hp = precheck.holder_plastic;
      row.inspect_ok = result.ok;
      row.reason = reason;
      row.quad_detected = cl.quad_detected;
      row.aspect_error_pct = cl.aspect_error_pct;
      row.print_energy = cl.print_energy;
      row.colorfulness = cl.colorfulness;
      row.grid_score = sm.grid_score;
      row.holder_signals = holderSignals(hp);
      row.signal_count = hp.signal_count;
      row.residual_px = result.photo?.quad_fit_residual_px ?? null;
      row.frame_margin_pct = result.photo?.frame_margin_pct ?? null;
      row.quad_source = (cl as { quad_source?: string }).quad_source ?? result.quad?.source ?? "";
      row.photo_quad_source = result.photo?.quad_source ?? "";
      row.verdict = reason == null ? "pass" : "fail";
      row.ok = row.verdict === "pass";
      row.match = expectedPass(c.expected) ? row.verdict === "pass" : reason === c.expected;
    } catch (err) {
      row.error = err instanceof Error ? err.message : String(err);
      row.verdict = "error";
      row.match = false;
    }
    row.elapsed_ms = Date.now() - t0;
    rows.push(row);
    const mark = row.match ? "OK" : row.verdict === "error" ? "ERROR" : "MISMATCH";
    console.log(
      `${mark.padEnd(9)} ${c.case_id.padEnd(36)} reason=${row.reason ?? "none"} ` +
        `aspect=${row.aspect_error_pct ?? "n/a"} energy=${row.print_energy ?? "n/a"} ` +
        `color=${row.colorfulness ?? "n/a"} grid=${row.grid_score ?? "n/a"} ` +
        `holder=${row.holder_signals || "n/a"} src=${row.quad_source || "n/a"} margin=${row.frame_margin_pct ?? "n/a"} (${row.elapsed_ms}ms)` +
        (row.error ? ` ERROR=${row.error}` : ""),
    );
  }
  return { ref, rows };
}

function toCsv(rows: ResultRow[]): string {
  const cols: (keyof ResultRow)[] = [
    "case_id",
    "file",
    "expected",
    "verdict",
    "reason",
    "match",
    "quad_detected",
    "aspect_error_pct",
    "print_energy",
    "colorfulness",
    "grid_score",
    "holder_signals",
    "signal_count",
    "residual_px",
    "frame_margin_pct",
    "quad_source",
    "photo_quad_source",
    "inspect_ok",
    "elapsed_ms",
    "error",
  ];
  const lines = [cols.join(",")];
  for (const r of rows) {
    lines.push(cols.map((k) => csvEscape(String(r[k] ?? ""))).join(","));
  }
  return lines.join("\n") + "\n";
}

function toMd(title: string, ref: string, rows: ResultRow[]): string {
  const n = rows.length;
  const ok = rows.filter((r) => r.match).length;
  const fail = rows.filter((r) => !r.match).length;
  const lines = [
    `# ${title}`,
    "",
    `- Ref: \`${ref}\``,
    `- Cases: ${n}. Manifest match: ${ok}. Mismatch: ${fail}.`,
    `- Runner: real TypeScript \`inspectCardImageSafe\` + \`firstFailingReason\` (card-vision.ts, cv-prechecks.ts). No Gemini. No threshold changes.`,
    "",
    "| case_id | expected | verdict | reason | match | quad | aspect_error_pct | print_energy | colorfulness | grid_score | holder | residual_px | frame_margin_pct | quad_source |",
    "|---|---|---|---|---|---|---:|---:|---:|---:|---|---:|---:|---|",
  ];
  const num = (v: number | null, d = 4) => (v == null ? "" : Number(v).toFixed(d));
  for (const r of rows) {
    lines.push(
      `| ${r.case_id} | ${r.expected} | ${r.verdict} | ${r.reason ?? "none"} | ${r.match ? "yes" : "NO"} | ${r.quad_detected} | ${num(r.aspect_error_pct)} | ${num(r.print_energy, 6)} | ${num(r.colorfulness, 6)} | ${num(r.grid_score, 4)} | ${r.holder_signals} | ${num(r.residual_px, 2)} | ${num(r.frame_margin_pct, 2)} | ${r.quad_source || ""} |`,
    );
  }
  return lines.join("\n") + "\n";
}

function writeOut(base: string, ref: string, rows: ResultRow[], title: string) {
  mkdirSync(dirname(base), { recursive: true });
  writeFileSync(base + ".json", JSON.stringify({ ref, generated: new Date().toISOString(), rows }, null, 2));
  writeFileSync(base + ".csv", toCsv(rows));
  writeFileSync(base + ".md", toMd(title, ref, rows));
  console.log("wrote", base + ".{json,csv,md}");
}

function diffRows(a: ResultRow[], b: ResultRow[]): string {
  const mapB = new Map(b.map((r) => [r.case_id, r]));
  const lines = [
    "# Precheck diff",
    "",
    "| case_id | A reason | B reason | A aspect | B aspect | A energy | B energy | A grid | B grid | A holder | B holder | A src | B src | A margin | B margin | changed |",
    "|---|---|---|---:|---:|---:|---:|---:|---:|---|---|---|---|---:|---:|---|",
  ];
  const ids = [...new Set([...a.map((r) => r.case_id), ...b.map((r) => r.case_id)])];
  const num = (v: number | null, d = 4) => (v == null ? "" : Number(v).toFixed(d));
  let changed = 0;
  for (const id of ids) {
    const ra = a.find((r) => r.case_id === id);
    const rb = mapB.get(id);
    const ch =
      (ra?.reason ?? "") !== (rb?.reason ?? "") ||
      (ra?.verdict ?? "") !== (rb?.verdict ?? "") ||
      (ra?.quad_source ?? "") !== (rb?.quad_source ?? "") ||
      Math.abs((ra?.aspect_error_pct ?? 0) - (rb?.aspect_error_pct ?? 0)) > 1e-4;
    if (ch) changed++;
    lines.push(
      `| ${id} | ${ra?.reason ?? "—"} | ${rb?.reason ?? "—"} | ${num(ra?.aspect_error_pct ?? null)} | ${num(rb?.aspect_error_pct ?? null)} | ${num(ra?.print_energy ?? null, 6)} | ${num(rb?.print_energy ?? null, 6)} | ${num(ra?.grid_score ?? null)} | ${num(rb?.grid_score ?? null)} | ${ra?.holder_signals ?? ""} | ${rb?.holder_signals ?? ""} | ${ra?.quad_source ?? ""} | ${rb?.quad_source ?? ""} | ${num(ra?.frame_margin_pct ?? null, 2)} | ${num(rb?.frame_margin_pct ?? null, 2)} | ${ch ? "YES" : ""} |`,
    );
  }
  lines.splice(2, 0, `Changed cases: ${changed} of ${ids.length}.`);
  lines.splice(3, 0, "");
  return lines.join("\n") + "\n";
}

async function main() {
  const manifest = resolve(arg("--manifest", DEFAULT_MANIFEST)!);
  const diffIdx = process.argv.indexOf("--diff");
  if (diffIdx >= 0) {
    const a = process.argv[diffIdx + 1];
    const b = process.argv[diffIdx + 2];
    if (!a || !b) throw new Error("usage: --diff REF_A REF_B");
    const out = arg("--out", resolve(HARNESS, `../precheck-mustpass/results/diff-${a.slice(0, 8)}-${b.slice(0, 8)}`))!;
    console.log("A", a);
    const ra = await runManifest(a, manifest);
    console.log("B", b);
    const rb = await runManifest(b, manifest);
    writeOut(out + "-A", a, ra.rows, `Precheck A ${a}`);
    writeOut(out + "-B", b, rb.rows, `Precheck B ${b}`);
    writeFileSync(out + ".md", `# Diff ${a} vs ${b}\n\n` + diffRows(ra.rows, rb.rows));
    console.log("wrote", out + ".md");
    return;
  }
  const ref = arg("--ref", DEFAULT_REF)!;
  const out = arg(
    "--out",
    resolve(HARNESS, `../precheck-mustpass/results/baseline-main-${ref.slice(0, 8)}`),
  )!;
  const { rows } = await runManifest(ref, manifest);
  writeOut(out, ref, rows, `Precheck baseline ${ref}`);
  const mismatch = rows.filter((r) => !r.match);
  console.log(`done. ${rows.length - mismatch.length}/${rows.length} matched expected. mismatches=${mismatch.length}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
