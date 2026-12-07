import { describe, expect, it } from "vitest";
import { CARD_ASPECT, point } from "./quad";
import { processLiveFrame } from "./process";
import { DEFAULT_STABILITY, QuadStabilityTracker, shouldAutoCapture } from "./stability";
import type { CardDetection, CardQuad, RawDetectorObservation } from "./types";

function portraitCard(nudge = 0): CardQuad {
  const w = 0.42;
  const h = w / CARD_ASPECT;
  const cx = 0.5 + nudge;
  const cy = 0.5;
  return {
    topLeft: point(cx - w / 2, cy - h / 2),
    topRight: point(cx + w / 2, cy - h / 2),
    bottomRight: point(cx + w / 2, cy + h / 2),
    bottomLeft: point(cx - w / 2, cy + h / 2),
  };
}

function detection(partial?: Partial<CardDetection>): CardDetection {
  return {
    corners: portraitCard(),
    confidence: 0.9,
    stable: true,
    holderSuspected: false,
    ...partial,
  };
}

describe("QuadStabilityTracker", () => {
  it("is not stable on the first frame", () => {
    const tracker = new QuadStabilityTracker();
    const state = tracker.push(portraitCard(), 0);
    expect(state.stable).toBe(false);
    expect(state.readyToCapture).toBe(false);
  });

  it("becomes stable after the outline holds still", () => {
    const tracker = new QuadStabilityTracker();
    tracker.push(portraitCard(), 0);
    tracker.push(portraitCard(0.004), 200);
    const stable = tracker.push(portraitCard(0.006), DEFAULT_STABILITY.stableMs);
    expect(stable.stable).toBe(true);
    expect(stable.readyToCapture).toBe(false);
    const ready = tracker.push(
      portraitCard(0.005),
      DEFAULT_STABILITY.stableMs + DEFAULT_STABILITY.autoCaptureMs,
    );
    expect(ready.readyToCapture).toBe(true);
  });

  it("resets when the outline jumps", () => {
    const tracker = new QuadStabilityTracker();
    tracker.push(portraitCard(), 0);
    tracker.push(portraitCard(), DEFAULT_STABILITY.stableMs);
    expect(tracker.push(portraitCard(), DEFAULT_STABILITY.stableMs).stable).toBe(true);
    const jumped = tracker.push(portraitCard(0.12), DEFAULT_STABILITY.stableMs + 16);
    expect(jumped.stable).toBe(false);
    expect(jumped.readyToCapture).toBe(false);
  });

  it("resets after the card is lost for lostMs", () => {
    const tracker = new QuadStabilityTracker();
    tracker.push(portraitCard(), 0);
    tracker.push(portraitCard(), DEFAULT_STABILITY.stableMs);
    tracker.push(null, DEFAULT_STABILITY.stableMs + 10);
    const lost = tracker.push(null, DEFAULT_STABILITY.stableMs + DEFAULT_STABILITY.lostMs + 20);
    expect(lost.corners).toBeNull();
    expect(lost.stable).toBe(false);
  });
});

describe("shouldAutoCapture", () => {
  it("fires only when stable, ready, and not a holder", () => {
    expect(
      shouldAutoCapture({
        enabled: true,
        detection: detection(),
        readyToCapture: true,
        alreadyCaptured: false,
      }),
    ).toBe(true);
    expect(
      shouldAutoCapture({
        enabled: true,
        detection: detection({ holderSuspected: true }),
        readyToCapture: true,
        alreadyCaptured: false,
      }),
    ).toBe(false);
    expect(
      shouldAutoCapture({
        enabled: true,
        detection: detection({ stable: false }),
        readyToCapture: true,
        alreadyCaptured: false,
      }),
    ).toBe(false);
    expect(
      shouldAutoCapture({
        enabled: false,
        detection: detection(),
        readyToCapture: true,
        alreadyCaptured: false,
      }),
    ).toBe(false);
    expect(
      shouldAutoCapture({
        enabled: true,
        detection: detection(),
        readyToCapture: true,
        alreadyCaptured: true,
      }),
    ).toBe(false);
  });
});

describe("processLiveFrame stability", () => {
  it("marks the detection stable only after the hold window", () => {
    const tracker = new QuadStabilityTracker();
    const corners = portraitCard();
    const observations: RawDetectorObservation[] = [{ corners, confidence: 0.88 }];
    const first = processLiveFrame({ observations, tracker, now: 0 });
    expect(first.detection?.stable).toBe(false);
    expect(first.guidance.id).toBe("hold_steady");
    const later = processLiveFrame({
      observations,
      tracker,
      now: DEFAULT_STABILITY.stableMs,
    });
    expect(later.detection?.stable).toBe(true);
    expect(later.guidance.id).toBe("ready");
    expect(later.detection?.corners).toEqual(corners);
  });
});
