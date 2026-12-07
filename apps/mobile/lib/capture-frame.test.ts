import { describe, expect, it } from "vitest";
import { captureFrameWidth } from "./capture-frame";

const ASPECT = 63.5 / 88.9;

describe("captureFrameWidth", () => {
  it("is no longer capped at 261 pt on a tall phone", () => {
    // 393 x 852 pt phone: preview area ~ 852 - header - bottom controls.
    const w = captureFrameWidth({ screenWidth: 393, previewHeight: 560, cardAspect: ASPECT });
    expect(w).toBeGreaterThan(261);
  });

  it("is limited by preview height so the whole guide stays on screen", () => {
    const w = captureFrameWidth({ screenWidth: 430, previewHeight: 400, cardAspect: ASPECT });
    expect(w / ASPECT).toBeLessThanOrEqual(400 - 80 + 1e-6);
  });

  it("is limited by screen width minus 24 pt margins", () => {
    const w = captureFrameWidth({ screenWidth: 320, previewHeight: 900, cardAspect: ASPECT });
    expect(w).toBe(320 - 48);
  });

  it("never goes negative on a tiny preview", () => {
    expect(captureFrameWidth({ screenWidth: 100, previewHeight: 50, cardAspect: ASPECT })).toBeGreaterThanOrEqual(0);
  });
});
