import type { CardDetectorAvailability } from "./types";
import { isLiveCardDetectorEnabled } from "./feature-flag";

export type NativeAvailability = {
  available: boolean;
  platform: string;
  reason?: string;
};

function asDetectorPlatform(value: string): "ios" | "android" | null {
  if (value === "ios" || value === "android") return value;
  return null;
}

/**
 * Pure availability resolver. Native getAvailability() is applied after the
 * feature flag. A missing Android module is `"unavailable"`, never a throw.
 */
export function resolveCardDetectorAvailability(input: {
  flagEnabled: boolean;
  platform: string;
  native: NativeAvailability | null;
}): CardDetectorAvailability {
  const platform = input.platform || "unknown";
  if (!input.flagEnabled) {
    return { available: false, platform, reason: "feature_flag_off" };
  }
  if (platform === "web") {
    return { available: false, platform: "web", reason: "unsupported_platform" };
  }
  if (!input.native) {
    return { available: false, platform, reason: "unavailable" };
  }
  if (input.native.available) {
    const nativePlatform = asDetectorPlatform(input.native.platform) ?? asDetectorPlatform(platform);
    if (nativePlatform) return { available: true, platform: nativePlatform };
    return { available: false, platform, reason: "unavailable" };
  }
  if (input.native.reason === "feature_flag_off" || input.native.reason === "unsupported_platform") {
    return { available: false, platform: input.native.platform || platform, reason: input.native.reason };
  }
  return { available: false, platform: input.native.platform || platform, reason: "unavailable" };
}

export function availabilityFromEnv(input: {
  platform: string;
  native: NativeAvailability | null;
  env?: Record<string, string | undefined>;
  extra?: { liveCardDetector?: unknown };
}): CardDetectorAvailability {
  return resolveCardDetectorAvailability({
    flagEnabled: isLiveCardDetectorEnabled(input.env, input.extra),
    platform: input.platform,
    native: input.native,
  });
}
