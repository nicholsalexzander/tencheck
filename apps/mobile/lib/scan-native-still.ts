import { cameraCaptureOptions } from "./library-picker";

/** Device-console event when native `takePicture` throws. Grep this name. */
export const NATIVE_STILL_FAILED_EVENT = "live_card_detector_still_failed";

/** Short copy on the scan chip when the finder still fails and expo-camera takes over. */
export const NATIVE_STILL_FALLBACK_MESSAGE = "Couldn't snap with the finder. Using the camera.";

/**
 * After a finder still failure, switch to expo-camera and wait for a tap
 * (or a later remount). Never fire takePicture from onCameraReady.
 */
export const AUTO_SNAP_AFTER_FINDER_FALLBACK = false;

export type CapturedStill = { uri: string; width?: number; height?: number };

export type ExpoStillOptions = ReturnType<typeof cameraCaptureOptions>;

export type NativeThenExpoCaptureResult = {
  still: CapturedStill | null;
  /** True when native `takePicture` threw or returned empty and expo-camera should take over. */
  usedFallback: boolean;
  userMessage: string | null;
};

export type NativeStillFailedEvent = "scan_start" | "remount" | "finder_failed";

/** `nativeStillFailed` is screen state: false on a new scan / remount, true after a finder still failure. */
export function nativeStillFailedState(event: NativeStillFailedEvent): boolean {
  return event === "finder_failed";
}

export function finderFallbackUi(): {
  userMessage: typeof NATIVE_STILL_FALLBACK_MESSAGE;
  switchToExpoCamera: true;
  autoSnap: typeof AUTO_SNAP_AFTER_FINDER_FALLBACK;
} {
  return {
    userMessage: NATIVE_STILL_FALLBACK_MESSAGE,
    switchToExpoCamera: true,
    autoSnap: AUTO_SNAP_AFTER_FINDER_FALLBACK,
  };
}

export type FinderRuntimeAvailability = {
  available: boolean;
  reason?: string;
};

/**
 * Native `onError` / unavailable at startup: switch to expo-camera immediately
 * with the fallback message. Do not auto-snap. Feature-flag-off is not an error.
 */
export function nativeFinderRuntimeFallback(
  source: "onError" | FinderRuntimeAvailability,
): {
  switchToExpoCamera: boolean;
  userMessage: string | null;
  autoSnap: false;
} {
  if (source === "onError") return { ...finderFallbackUi(), autoSnap: false };
  if (source.available || source.reason === "feature_flag_off") {
    return { switchToExpoCamera: false, userMessage: null, autoSnap: false };
  }
  return { ...finderFallbackUi(), autoSnap: false };
}

function stillFrom(photo: CapturedStill | null | undefined): CapturedStill | null {
  if (!photo?.uri) return null;
  return photo;
}

function errorText(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return String(error);
}

export function nativeStillFailedLogLine(error: unknown): string {
  return JSON.stringify({
    event: NATIVE_STILL_FAILED_EVENT,
    error: errorText(error),
  });
}

export function logNativeStillFailure(error: unknown): void {
  console.warn(nativeStillFailedLogLine(error));
}

function fallbackResult(): NativeThenExpoCaptureResult {
  const ui = finderFallbackUi();
  return {
    still: null,
    usedFallback: ui.switchToExpoCamera,
    userMessage: ui.userMessage,
  };
}

/**
 * Prefer the live-detector still. If that throws or returns empty, log, surface
 * a short user message, and tell the scan screen to switch to expo-camera.
 * Does not take the expo still here — that would auto-snap before the user
 * can reframe. The next shutter tap uses {@link cameraCaptureOptions}.
 *
 * Does not crop, warp, or attach corner hints.
 */
export async function captureStillWithNativeFallback(input: {
  nativeTakePicture?: () => Promise<CapturedStill | null | undefined>;
  expoTakePicture: (options: ExpoStillOptions) => Promise<CapturedStill | null | undefined>;
}): Promise<NativeThenExpoCaptureResult> {
  const options = cameraCaptureOptions();
  if (input.nativeTakePicture) {
    try {
      const photo = stillFrom(await input.nativeTakePicture());
      if (photo) return { still: photo, usedFallback: false, userMessage: null };
      logNativeStillFailure(new Error("Native still returned no URI"));
      return fallbackResult();
    } catch (error) {
      logNativeStillFailure(error);
      return fallbackResult();
    }
  }
  const still = await takeExpoStill(input.expoTakePicture, options);
  return { still, usedFallback: false, userMessage: null };
}

async function takeExpoStill(
  expoTakePicture: (options: ExpoStillOptions) => Promise<CapturedStill | null | undefined>,
  options: ExpoStillOptions,
): Promise<CapturedStill | null> {
  try {
    return stillFrom(await expoTakePicture(options));
  } catch (error) {
    logNativeStillFailure(error);
    return null;
  }
}
