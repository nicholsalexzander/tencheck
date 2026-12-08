/**
 * Live card detector feature flag. Defaults ON for this build via app config
 * `extra.liveCardDetector`.
 *
 * Easy off (rebuild required; Metro inlines EXPO_PUBLIC_*):
 *   EXPO_PUBLIC_LIVE_CARD_DETECTOR=0
 *
 * Accepted on: 1, true, yes, on (and unset / empty, which default on).
 * Accepted off: 0, false, no, off.
 */
export const LIVE_CARD_DETECTOR_ENV_KEY = "EXPO_PUBLIC_LIVE_CARD_DETECTOR";

const ON = new Set(["1", "true", "yes", "on"]);
const OFF = new Set(["0", "false", "no", "off"]);

export function isFlagValueOn(value: string | undefined | null): boolean {
  if (value == null) return false;
  return ON.has(value.trim().toLowerCase());
}

export function isFlagValueOff(value: string | undefined | null): boolean {
  if (value == null) return false;
  return OFF.has(value.trim().toLowerCase());
}

export function isLiveCardDetectorEnabled(
  env: Record<string, string | undefined> = typeof process !== "undefined" ? process.env : {},
  extra?: { liveCardDetector?: unknown },
): boolean {
  const raw = env[LIVE_CARD_DETECTOR_ENV_KEY];
  if (raw != null && String(raw).trim() !== "") {
    return !isFlagValueOff(raw);
  }
  if (typeof extra?.liveCardDetector === "boolean") {
    return extra.liveCardDetector;
  }
  return true;
}
