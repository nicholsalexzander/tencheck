import { cameraCaptureOptions } from "./library-picker";

/** Device-console event when native `takePicture` throws. Grep this name. */
export const NATIVE_STILL_FAILED_EVENT = "live_card_detector_still_failed";

/** Short copy on the scan chip when the finder still fails and expo-camera takes over. */
export const NATIVE_STILL_FALLBACK_MESSAGE = "Couldn't snap with the finder. Using the camera.";

export type CapturedStill = { uri: string; width?: number; height?: number };

export type ExpoStillOptions = ReturnType<typeof cameraCaptureOptions>;

export type NativeThenExpoCaptureResult = {
  still: CapturedStill | null;
  /** True when native `takePicture` threw and expo-camera was attempted. */
  usedFallback: boolean;
  userMessage: string | null;
};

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

/**
 * Prefer the live-detector still. If that throws, log, surface a short user
 * message, and take the photo with expo-camera at {@link cameraCaptureOptions}
 * (same JPEG quality / imageType as the non-finder shutter).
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
      return { still: photo, usedFallback: false, userMessage: null };
    } catch (error) {
      logNativeStillFailure(error);
      const still = await takeExpoStill(input.expoTakePicture, options);
      return {
        still,
        usedFallback: true,
        userMessage: NATIVE_STILL_FALLBACK_MESSAGE,
      };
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
