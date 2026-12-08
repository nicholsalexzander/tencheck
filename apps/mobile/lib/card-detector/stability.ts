import { CAPTURE_AUTO_EXTRA_MS, CAPTURE_STABLE_MS, isCaptureEligible } from "./capture-policy";
import { maxCornerDelta } from "./quad";
import type { CardDetection, CardQuad } from "./types";

export type StabilityConfig = {
  /** Max per-corner movement (normalized) to count as the same outline. */
  maxCornerDelta: number;
  /** Outline must stay within the delta for this long. */
  stableMs: number;
  /** Extra dwell after stable before auto-capture. */
  autoCaptureMs: number;
  /** Reset if no card is seen for this long. */
  lostMs: number;
};

export const DEFAULT_STABILITY: StabilityConfig = {
  maxCornerDelta: 0.018,
  stableMs: CAPTURE_STABLE_MS,
  autoCaptureMs: CAPTURE_AUTO_EXTRA_MS,
  lostMs: 220,
};

export type StabilityState = {
  stable: boolean;
  readyToCapture: boolean;
  corners: CardQuad | null;
  heldMs: number;
};

export class QuadStabilityTracker {
  private firstHeldAt: number | null = null;
  private lastCorners: CardQuad | null = null;
  private lastSeenAt = 0;

  constructor(private readonly config: StabilityConfig = DEFAULT_STABILITY) {}

  reset(): void {
    this.firstHeldAt = null;
    this.lastCorners = null;
    this.lastSeenAt = 0;
  }

  push(corners: CardQuad | null, now: number): StabilityState {
    if (!corners) {
      if (this.lastSeenAt > 0 && now - this.lastSeenAt > this.config.lostMs) this.reset();
      return this.snapshot(now);
    }
    this.lastSeenAt = now;
    if (this.lastCorners && maxCornerDelta(this.lastCorners, corners) <= this.config.maxCornerDelta) {
      if (this.firstHeldAt == null) this.firstHeldAt = now;
    } else {
      this.firstHeldAt = now;
    }
    this.lastCorners = corners;
    return this.snapshot(now);
  }

  private snapshot(now: number): StabilityState {
    const heldMs = this.firstHeldAt == null ? 0 : Math.max(0, now - this.firstHeldAt);
    const stable = this.lastCorners != null && heldMs >= this.config.stableMs;
    const readyToCapture = stable && heldMs >= this.config.stableMs + this.config.autoCaptureMs;
    return { stable, readyToCapture, corners: this.lastCorners, heldMs };
  }
}

export function shouldAutoCapture(input: {
  enabled: boolean;
  detection: CardDetection | null;
  readyToCapture: boolean;
  alreadyCaptured: boolean;
}): boolean {
  if (!input.enabled || input.alreadyCaptured) return false;
  if (!input.readyToCapture) return false;
  return isCaptureEligible(input.detection);
}
