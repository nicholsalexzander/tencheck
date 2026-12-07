/**
 * One-shot or batch inspector used by --determinism.
 *
 *   --file <path> --id <job id>     inspect one image, print one JSON object, exit
 *   --batch                         read NDJSON {id,file,face?} from stdin, inspect in that
 *                                   order in this process, print one JSON object per line
 *
 * Production CV is not imported by the unit tests; this file is a CLI helper only.
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { createInterface } from "node:readline";
import sharp from "sharp";
import { type Observation } from "./determinism-compare.ts";
import { type Pt } from "./quad-iou.ts";

export const WORK_LONG_PX = 1600;

export type Engine = { vision: any; shared: any };

export type WorkerObs = Observation & { id: string; w: number; h: number; error?: string };

export function toNorm(points: any[] | null | undefined, w: number, h: number): Pt[] | null {
  if (!points || points.length !== 4) return null;
  const s = Math.min(1, WORK_LONG_PX / Math.max(w, h));
  const ww = Math.max(1, Math.round(w * s)), wh = Math.max(1, Math.round(h * s));
  return points.map((p: any) => (Array.isArray(p) ? { x: p[0] / ww, y: p[1] / wh } : { x: p.x / ww, y: p.y / wh }));
}

export async function loadEngine(root: string): Promise<Engine> {
  const vision: any = await import(pathToFileURL(join(root, "apps/web/src/server/grading/cv/card-vision.ts")).href);
  const gradingDir = join(root, "packages/shared/src/grading");
  const shared: any = {
    ...(await import(pathToFileURL(join(gradingDir, "cv-prechecks.ts")).href)),
    ...(await import(pathToFileURL(join(gradingDir, "grade-rules.ts")).href)),
  };
  return { vision, shared };
}

function decisionOf(pre: string | null, ok: boolean): string {
  if (pre) return `retake:${pre.replace(/^precheck_/, "")}`;
  return ok ? "PASS" : "retake:not_ok";
}

export function inspectBuf(engine: Engine, buf: Buffer, w: number, h: number, face = "front"): Observation {
  const r = engine.vision.inspectCardImageSafe(buf, face);
  const pre = r.precheck ? engine.shared.firstFailingReason(r.precheck, { cv_prechecks: engine.shared.cvPrechecks() }) : null;
  const conf = r.precheck?.card_like?.outline_confident ?? null;
  return {
    decision: decisionOf(pre, !!r.ok),
    src: r.photo?.quad_source ?? r.quad?.source ?? null,
    conf,
    quadNorm: toNorm(r.quad?.points, w, h),
  };
}

export async function inspectFile(engine: Engine, file: string, face = "front"): Promise<Observation & { w: number; h: number }> {
  const buf = readFileSync(file);
  const meta = await sharp(buf).metadata();
  const w = meta.width ?? 0, h = meta.height ?? 0;
  return { ...inspectBuf(engine, buf, w, h, face), w, h };
}

function arg(name: string, def?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

async function main(): Promise<void> {
  const root = arg("root");
  if (!root) { console.error("determinism-worker: --root required"); process.exit(2); }
  const engine = await loadEngine(root);
  const face = arg("face", "front")!;

  if (process.argv.includes("--batch")) {
    const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
    for await (const line of rl) {
      const t = line.trim();
      if (!t) continue;
      const job = JSON.parse(t) as { id: string; file: string; face?: string };
      try {
        const o = await inspectFile(engine, job.file, job.face ?? face);
        console.log(JSON.stringify({ id: job.id, ...o }));
      } catch (e) {
        console.log(JSON.stringify({ id: job.id, decision: "error", src: null, conf: null, quadNorm: null, w: 0, h: 0, error: String(e) }));
      }
    }
    return;
  }

  const file = arg("file");
  const id = arg("id", file ?? "row");
  if (!file) { console.error("determinism-worker: --file or --batch required"); process.exit(2); }
  try {
    const o = await inspectFile(engine, file, face);
    console.log(JSON.stringify({ id, ...o }));
  } catch (e) {
    console.log(JSON.stringify({ id, decision: "error", src: null, conf: null, quadNorm: null, w: 0, h: 0, error: String(e) }));
    process.exit(0);
  }
}

// tsx puts its own CLI in argv[1] and this file in argv[2]; also match import.meta.url.
const isMain = process.argv.some((a) => a.includes("determinism-worker"))
  || import.meta.url === (process.argv[1] ? pathToFileURL(process.argv[1]).href : "");
if (isMain) main().catch((e) => { console.error(e); process.exit(2); });
