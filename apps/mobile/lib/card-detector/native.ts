import { requireOptionalNativeModule } from "expo";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { availabilityFromEnv, type NativeAvailability } from "./availability";
import type { CardDetectorAvailability } from "./types";

type NativeModuleShape = {
  getAvailability?: () => NativeAvailability;
};

function nativeAvailability(): NativeAvailability | null {
  try {
    const native = requireOptionalNativeModule<NativeModuleShape>("LiveCardDetector");
    if (!native || typeof native.getAvailability !== "function") return null;
    const value = native.getAvailability();
    if (!value || typeof value !== "object") return null;
    return value;
  } catch {
    return null;
  }
}

function extraFromConstants(): { liveCardDetector?: unknown } | undefined {
  const extra = (Constants as { expoConfig?: { extra?: { liveCardDetector?: unknown } } }).expoConfig
    ?.extra;
  return extra;
}

/** JS entry used by the camera screen. Never throws if the native module is missing. */
export function getCardDetectorAvailability(
  env?: Record<string, string | undefined>,
): CardDetectorAvailability {
  return availabilityFromEnv({
    platform: Platform.OS,
    native: nativeAvailability(),
    env,
    extra: extraFromConstants(),
  });
}
