import { afterEach, describe, expect, it, vi } from "vitest";
import { cameraCaptureOptions } from "./library-picker";
import {
  NATIVE_STILL_FAILED_EVENT,
  NATIVE_STILL_FALLBACK_MESSAGE,
  captureStillWithNativeFallback,
} from "./scan-native-still";

const EXPO_STILL = { uri: "file://expo.jpg", width: 3024, height: 4032 };
const NATIVE_STILL = { uri: "file://native.jpg", width: 3024, height: 4032 };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("captureStillWithNativeFallback", () => {
  it("logs, shows a short user message, and uses expo-camera options when native throws", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const expo = vi.fn(async () => EXPO_STILL);
    const result = await captureStillWithNativeFallback({
      nativeTakePicture: async () => {
        throw new Error("AVCapture session is not running");
      },
      expoTakePicture: expo,
    });

    expect(result).toEqual({
      still: EXPO_STILL,
      usedFallback: true,
      userMessage: NATIVE_STILL_FALLBACK_MESSAGE,
    });
    expect(expo).toHaveBeenCalledTimes(1);
    expect(expo).toHaveBeenCalledWith({ quality: 0.85, imageType: "jpg" });
    expect(expo).toHaveBeenCalledWith(cameraCaptureOptions());

    expect(warn).toHaveBeenCalledTimes(1);
    const logged = JSON.parse(String(warn.mock.calls[0]?.[0]));
    expect(logged.event).toBe(NATIVE_STILL_FAILED_EVENT);
    expect(logged.error).toBe("AVCapture session is not running");
  });

  it("does not call expo-camera when native returns no URI (only throws fall back)", async () => {
    const expo = vi.fn(async () => EXPO_STILL);
    const result = await captureStillWithNativeFallback({
      nativeTakePicture: async () => null,
      expoTakePicture: expo,
    });
    expect(result).toEqual({ still: null, usedFallback: false, userMessage: null });
    expect(expo).not.toHaveBeenCalled();
  });

  it("does not call expo-camera when the native still succeeds", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const expo = vi.fn(async () => EXPO_STILL);
    const result = await captureStillWithNativeFallback({
      nativeTakePicture: async () => NATIVE_STILL,
      expoTakePicture: expo,
    });
    expect(result).toEqual({ still: NATIVE_STILL, usedFallback: false, userMessage: null });
    expect(expo).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it("still logs and reports the user message when the expo fallback also throws", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = await captureStillWithNativeFallback({
      nativeTakePicture: async () => {
        throw new Error("native");
      },
      expoTakePicture: async () => {
        throw new Error("expo");
      },
    });
    expect(result.still).toBeNull();
    expect(result.usedFallback).toBe(true);
    expect(result.userMessage).toBe(NATIVE_STILL_FALLBACK_MESSAGE);
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
