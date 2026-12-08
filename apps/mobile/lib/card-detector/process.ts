import { isCaptureEligible } from "./capture-policy";
import { guidanceForDetection } from "./guidance";
import { allQuads, bestCardObservation, holderSuspected, maxCornerDelta } from "./quad";
import type { QuadStabilityTracker } from "./stability";
import type { CaptureGuidance, CardDetection, RawDetectorObservation } from "./types";

export type LiveFrameResult = {
  detection: CardDetection | null;
  guidance: CaptureGuidance;
  readyToCapture: boolean;
};

/**
 * JS pipeline on top of native rectangles: aspect-filter, holder hint, stability.
 * Native code should send raw observations only — keep this logic shared so
 * Android can reuse it unchanged.
 */
export function processLiveFrame(input: {
  observations: readonly RawDetectorObservation[];
  tracker: QuadStabilityTracker;
  now: number;
  searchingMs?: number;
}): LiveFrameResult {
  const best = bestCardObservation(input.observations);
  if (!best) {
    input.tracker.push(null, input.now);
    return {
      detection: null,
      guidance: guidanceForDetection(null, { searchingMs: input.searchingMs }),
      readyToCapture: false,
    };
  }
  const others = allQuads(input.observations).filter(
    (q) => maxCornerDelta(q, best.observation.corners) > 1e-6,
  );
  const holder = holderSuspected(best.observation.corners, others);
  const stability = input.tracker.push(best.observation.corners, input.now);
  const detection: CardDetection = {
    corners: best.observation.corners,
    confidence: clamp01(best.observation.confidence),
    stable: stability.stable,
    holderSuspected: holder,
  };
  return {
    detection,
    guidance: guidanceForDetection(detection, { searchingMs: input.searchingMs }),
    readyToCapture: stability.readyToCapture && isCaptureEligible(detection),
  };
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asPoint(value: unknown): { x: number; y: number } | null {
  const rec = asRecord(value);
  if (!rec) return null;
  const x = typeof rec.x === "number" ? rec.x : Number(rec.x);
  const y = typeof rec.y === "number" ? rec.y : Number(rec.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

function asQuad(value: unknown): RawDetectorObservation["corners"] | null {
  const rec = asRecord(value);
  if (!rec) return null;
  const topLeft = asPoint(rec.topLeft);
  const topRight = asPoint(rec.topRight);
  const bottomRight = asPoint(rec.bottomRight);
  const bottomLeft = asPoint(rec.bottomLeft);
  if (!topLeft || !topRight || !bottomRight || !bottomLeft) return null;
  return { topLeft, topRight, bottomRight, bottomLeft };
}

/** Parse a native `onObservations` payload. Drops malformed rows instead of throwing. */
export function parseObservationEvent(nativeEvent: unknown): RawDetectorObservation[] {
  const rec = asRecord(nativeEvent);
  const list = rec?.observations;
  if (!Array.isArray(list)) return [];
  const out: RawDetectorObservation[] = [];
  for (const row of list) {
    const item = asRecord(row);
    if (!item) continue;
    const corners = asQuad(item.corners);
    if (!corners) continue;
    const confidence = typeof item.confidence === "number" ? item.confidence : Number(item.confidence);
    if (!Number.isFinite(confidence)) continue;
    out.push({ corners, confidence });
  }
  return out;
}
