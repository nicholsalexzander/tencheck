/**
 * Comparison helpers for --determinism. Pure; no CV imports.
 *
 * Two observations of the same image differ when decision, outline source, or the confident
 * flag disagree, or when both have a quad and their IoU is below DETERMINISM_IOU_MIN (0.999).
 * A null quad vs a present quad is also a difference.
 */
import { quadIoU, type Pt } from "./quad-iou.ts";

export const DETERMINISM_IOU_MIN = 0.999;
export const DEFAULT_DETERMINISM_SEED = 20261207;

export type Observation = {
  decision: string;
  src: string | null;
  conf: boolean | null;
  quadNorm: Pt[] | null;
};

export type ObservationDiff = {
  field: "decision" | "src" | "conf" | "quad";
  passes: [string, string];
  a: string;
  b: string;
  iou?: number | null;
};

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates shuffle of a copy, seeded (default seed 20261207). */
export function seededShuffle<T>(items: readonly T[], seed = DEFAULT_DETERMINISM_SEED): T[] {
  const out = items.slice();
  const rnd = mulberry32(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

function fmt(o: Observation): string {
  return `${o.decision}|${o.src ?? "none"}|${o.conf ? "conf" : "nonconf"}`;
}

export function pairDiff(a: Observation, b: Observation, passA: string, passB: string, minIou = DETERMINISM_IOU_MIN): ObservationDiff[] {
  const out: ObservationDiff[] = [];
  if (a.decision !== b.decision) out.push({ field: "decision", passes: [passA, passB], a: a.decision, b: b.decision });
  if (a.src !== b.src) out.push({ field: "src", passes: [passA, passB], a: String(a.src), b: String(b.src) });
  if (a.conf !== b.conf) out.push({ field: "conf", passes: [passA, passB], a: String(a.conf), b: String(b.conf) });
  if (!a.quadNorm && !b.quadNorm) return out;
  if (!a.quadNorm || !b.quadNorm) {
    out.push({ field: "quad", passes: [passA, passB], a: a.quadNorm ? "quad" : "none", b: b.quadNorm ? "quad" : "none", iou: 0 });
    return out;
  }
  const iou = quadIoU(a.quadNorm, b.quadNorm);
  if (iou < minIou) out.push({ field: "quad", passes: [passA, passB], a: fmt(a), b: fmt(b), iou });
  return out;
}

/** All pairwise diffs across named passes. */
export function allPassDiffs(runs: Record<string, Observation>, minIou = DETERMINISM_IOU_MIN): ObservationDiff[] {
  const names = Object.keys(runs);
  const diffs: ObservationDiff[] = [];
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      diffs.push(...pairDiff(runs[names[i]!]!, runs[names[j]!]!, names[i]!, names[j]!, minIou));
    }
  }
  return diffs;
}

export function isConfidentOrPassing(o: Observation): boolean {
  return o.conf === true || o.decision === "PASS";
}
