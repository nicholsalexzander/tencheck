import { describe, expect, it } from "vitest";
import { availabilityFromEnv, resolveCardDetectorAvailability } from "./availability";
import { isFlagValueOn, isLiveCardDetectorEnabled } from "./feature-flag";
import { GUIDANCE_COPY, guidanceForDetection, guidanceFromAvailability } from "./guidance";
import { captureHintFromDetection, serializeCaptureHint } from "./capture-hint";
import { parseObservationEvent, processLiveFrame } from "./process";
import { QuadStabilityTracker } from "./stability";
import { point, portraitCardNormalizedSize } from "./quad";
import type { CardQuad } from "./types";

function portraitCard(): CardQuad {
  const h = 0.8;
  const w = portraitCardNormalizedSize(h).width;
  return {
    topLeft: point(0.5 - w / 2, 0.5 - h / 2),
    topRight: point(0.5 + w / 2, 0.5 - h / 2),
    bottomRight: point(0.5 + w / 2, 0.5 + h / 2),
    bottomLeft: point(0.5 - w / 2, 0.5 + h / 2),
  };
}

describe("feature flag", () => {
  it("defaults on", () => {
    expect(isLiveCardDetectorEnabled({})).toBe(true);
    expect(isLiveCardDetectorEnabled({ EXPO_PUBLIC_LIVE_CARD_DETECTOR: undefined })).toBe(true);
    expect(isLiveCardDetectorEnabled({ EXPO_PUBLIC_LIVE_CARD_DETECTOR: "" })).toBe(true);
    expect(isFlagValueOn("")).toBe(false);
    expect(isFlagValueOn("0")).toBe(false);
    expect(isFlagValueOn("false")).toBe(false);
  });

  it("turns off for 0 / false / no / off", () => {
    expect(isLiveCardDetectorEnabled({ EXPO_PUBLIC_LIVE_CARD_DETECTOR: "0" })).toBe(false);
    expect(isLiveCardDetectorEnabled({ EXPO_PUBLIC_LIVE_CARD_DETECTOR: "false" })).toBe(false);
    expect(isLiveCardDetectorEnabled({ EXPO_PUBLIC_LIVE_CARD_DETECTOR: "NO" })).toBe(false);
    expect(isLiveCardDetectorEnabled({ EXPO_PUBLIC_LIVE_CARD_DETECTOR: "off" })).toBe(false);
    expect(isLiveCardDetectorEnabled({}, { liveCardDetector: false })).toBe(false);
  });

  it("turns on for 1 / true / yes / on", () => {
    expect(isLiveCardDetectorEnabled({ EXPO_PUBLIC_LIVE_CARD_DETECTOR: "1" })).toBe(true);
    expect(isLiveCardDetectorEnabled({ EXPO_PUBLIC_LIVE_CARD_DETECTOR: "true" })).toBe(true);
    expect(isLiveCardDetectorEnabled({ EXPO_PUBLIC_LIVE_CARD_DETECTOR: "YES" })).toBe(true);
    expect(isLiveCardDetectorEnabled({ EXPO_PUBLIC_LIVE_CARD_DETECTOR: "on" })).toBe(true);
  });
});

describe("availability", () => {
  it("reports feature_flag_off before native is consulted", () => {
    expect(
      resolveCardDetectorAvailability({
        flagEnabled: false,
        platform: "ios",
        native: { available: true, platform: "ios" },
      }),
    ).toEqual({ available: false, platform: "ios", reason: "feature_flag_off" });
  });

  it("reports unavailable when the native module is missing", () => {
    expect(
      resolveCardDetectorAvailability({
        flagEnabled: true,
        platform: "android",
        native: null,
      }),
    ).toEqual({ available: false, platform: "android", reason: "unavailable" });
  });

  it("reports Android available when the flag is on and native says so", () => {
    expect(
      resolveCardDetectorAvailability({
        flagEnabled: true,
        platform: "android",
        native: { available: true, platform: "android" },
      }),
    ).toEqual({ available: true, platform: "android" });
  });

  it("reports the Android module as unavailable when native says so", () => {
    expect(
      resolveCardDetectorAvailability({
        flagEnabled: true,
        platform: "android",
        native: { available: false, platform: "android", reason: "unavailable" },
      }),
    ).toEqual({ available: false, platform: "android", reason: "unavailable" });
  });

  it("reports iOS available when the flag is on and native says so", () => {
    expect(
      resolveCardDetectorAvailability({
        flagEnabled: true,
        platform: "ios",
        native: { available: true, platform: "ios" },
      }),
    ).toEqual({ available: true, platform: "ios" });
  });

  it("treats web as unsupported", () => {
    expect(
      availabilityFromEnv({
        platform: "web",
        native: null,
        env: { EXPO_PUBLIC_LIVE_CARD_DETECTOR: "1" },
      }),
    ).toEqual({ available: false, platform: "web", reason: "unsupported_platform" });
  });
});

describe("guidance and capture hint", () => {
  it("asks to take the card out of a holder", () => {
    const g = guidanceForDetection({
      corners: portraitCard(),
      confidence: 0.8,
      stable: true,
      holderSuspected: true,
    });
    expect(g.id).toBe("remove_holder");
    expect(g.message).toBe(GUIDANCE_COPY.remove_holder);
  });

  it("surfaces flag-off from availability", () => {
    expect(
      guidanceFromAvailability({ available: false, platform: "ios", reason: "feature_flag_off" }),
    ).toEqual({ id: "flag_off", message: GUIDANCE_COPY.flag_off });
  });

  it("packs a hint that is JSON metadata only (no pixels)", () => {
    const detection = {
      corners: portraitCard(),
      confidence: 0.77,
      stable: true,
      holderSuspected: false,
    };
    const hint = captureHintFromDetection(detection);
    const json = serializeCaptureHint(hint);
    expect(json).not.toMatch(/data:image|base64|file:\/\//i);
    expect(JSON.parse(json)).toEqual(hint);
    expect(hint.version).toBe(1);
  });
});

describe("parseObservationEvent", () => {
  it("reads native payloads and drops junk rows", () => {
    const corners = portraitCard();
    const parsed = parseObservationEvent({
      observations: [
        { corners, confidence: 0.91 },
        { corners: { topLeft: { x: "nope" } }, confidence: 0.4 },
        null,
      ],
    });
    expect(parsed).toEqual([{ corners, confidence: 0.91 }]);
    expect(parseObservationEvent(undefined)).toEqual([]);
  });
});

describe("processLiveFrame move closer", () => {
  it("asks the user to move closer when the card is small but valid", () => {
    const h = 0.45;
    const w = portraitCardNormalizedSize(h).width;
    const small: CardQuad = {
      topLeft: point(0.5 - w / 2, 0.5 - h / 2),
      topRight: point(0.5 + w / 2, 0.5 - h / 2),
      bottomRight: point(0.5 + w / 2, 0.5 + h / 2),
      bottomLeft: point(0.5 - w / 2, 0.5 + h / 2),
    };
    const tracker = new QuadStabilityTracker();
    const result = processLiveFrame({
      observations: [{ corners: small, confidence: 0.8 }],
      tracker,
      now: 0,
    });
    expect(result.detection).not.toBeNull();
    expect(result.guidance.id).toBe("move_closer");
  });
});

describe("processLiveFrame holder path", () => {
  it("does not ready-to-capture a nested holder outline", () => {
    const inner = portraitCard();
    const h = 0.94;
    const w = portraitCardNormalizedSize(h).width;
    const outer: CardQuad = {
      topLeft: point(0.5 - w / 2, 0.5 - h / 2),
      topRight: point(0.5 + w / 2, 0.5 - h / 2),
      bottomRight: point(0.5 + w / 2, 0.5 + h / 2),
      bottomLeft: point(0.5 - w / 2, 0.5 + h / 2),
    };
    const tracker = new QuadStabilityTracker();
    const result = processLiveFrame({
      observations: [
        { corners: inner, confidence: 0.9 },
        { corners: outer, confidence: 0.7 },
      ],
      tracker,
      now: 800,
    });
    expect(result.detection?.holderSuspected).toBe(true);
    expect(result.guidance.id).toBe("remove_holder");
  });
});
