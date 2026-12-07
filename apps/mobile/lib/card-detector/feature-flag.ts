/**
 * Live card detector feature flag. Defaults OFF.
 *
 * Turn on for a native build:
 *   EXPO_PUBLIC_LIVE_CARD_DETECTOR=1
 * Metro inlines EXPO_PUBLIC_* at bundle time, so a rebuild is required.
 *
 * This flag only gates the new live-capture component. Production scan.tsx
 * is unchanged until a later integration PR.
 */
export const LIVE_CARD_DETECTOR_ENV_KEY = "EXPO_PUBLIC_LIVE_CARD_DETECTOR";

const ON = new Set(["1", "true", "yes", "on"]);

export function isFlagValueOn(value: string | undefined | null): boolean {
  if (value == null) return false;
  return ON.has(value.trim().toLowerCase());
}

export function isLiveCardDetectorEnabled(
  env: Record<string, string | undefined> = typeof process !== "undefined" ? process.env : {},
): boolean {
  return isFlagValueOn(env[LIVE_CARD_DETECTOR_ENV_KEY]);
}
