/** Polygon IoU for convex quads (Sutherland-Hodgman clip). Pure; no image dependencies. */
export type Pt = { x: number; y: number };
export type Quad = [Pt, Pt, Pt, Pt];

export function polygonArea(p: Pt[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!, b = p[(i + 1) % p.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

function ccw(p: Pt[]): Pt[] {
  return polygonArea(p) < 0 ? [...p].reverse() : p;
}

export function clipConvex(subject: Pt[], clip: Pt[]): Pt[] {
  let out = ccw(subject);
  const c = ccw(clip);
  for (let i = 0; i < c.length && out.length; i++) {
    const a = c[i]!, b = c[(i + 1) % c.length]!;
    const inside = (p: Pt) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= -1e-12;
    const cross = (p: Pt, q: Pt): Pt => {
      const dx = q.x - p.x, dy = q.y - p.y, ex = b.x - a.x, ey = b.y - a.y;
      const t = (ex * (a.y - p.y) - ey * (a.x - p.x)) / (ex * dy - ey * dx);
      return { x: p.x + t * dx, y: p.y + t * dy };
    };
    const inp = out;
    out = [];
    for (let j = 0; j < inp.length; j++) {
      const cur = inp[j]!, prev = inp[(j + inp.length - 1) % inp.length]!;
      if (inside(cur)) {
        if (!inside(prev)) out.push(cross(prev, cur));
        out.push(cur);
      } else if (inside(prev)) out.push(cross(prev, cur));
    }
  }
  return out;
}

/** IoU of two convex polygons in the same coordinate frame. 0 when either is degenerate. */
export function quadIoU(a: Pt[], b: Pt[]): number {
  const areaA = Math.abs(polygonArea(a)), areaB = Math.abs(polygonArea(b));
  if (areaA < 1e-12 || areaB < 1e-12) return 0;
  const inter = Math.abs(polygonArea(clipConvex(a, b)));
  return inter / (areaA + areaB - inter);
}

export const HARD_IOU_MIN = 0.97;

export type OutlineObservation = { confident: boolean | null; quadNorm: Pt[] | null };
export type GroundTruth = { kind: "card" | "no-card" | "ambiguous"; quadNorm: Pt[] | null };
export type HardVerdict = { status: "ok" | "skip" | "fail"; iou: number | null; why: string };

/**
 * The hard rule: a confident outline must match the true card (IoU >= 0.97); a confident outline on a
 * frame with no valid card is always wrong. Non-confident outlines are not judged here (the product
 * retakes them). Ambiguous ground truth is skipped and listed by the runner.
 */
export function judgeOutline(obs: OutlineObservation, gt: GroundTruth | undefined, min = HARD_IOU_MIN): HardVerdict {
  if (!obs.confident) return { status: "ok", iou: null, why: "outline not confident" };
  if (!gt) return { status: "skip", iou: null, why: "no ground truth" };
  if (gt.kind === "ambiguous") return { status: "skip", iou: null, why: "ambiguous ground truth" };
  if (gt.kind === "no-card") return { status: "fail", iou: 0, why: "confident outline on a frame with no valid card" };
  if (!obs.quadNorm || !gt.quadNorm) return { status: "fail", iou: null, why: "confident but no outline quad reported" };
  const iou = quadIoU(obs.quadNorm, gt.quadNorm);
  return iou >= min ? { status: "ok", iou, why: "matches ground truth" } : { status: "fail", iou, why: `confident outline IoU ${iou.toFixed(3)} < ${min}` };
}
