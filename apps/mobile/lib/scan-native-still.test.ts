import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cameraCaptureOptions } from "./library-picker";
import {
  AUTO_SNAP_AFTER_FINDER_FALLBACK,
  NATIVE_STILL_FAILED_EVENT,
  NATIVE_STILL_FALLBACK_MESSAGE,
  captureStillWithNativeFallback,
  finderFallbackUi,
  nativeFinderRuntimeFallback,
  nativeStillFailedState,
} from "./scan-native-still";

const EXPO_STILL = { uri: "file://expo.jpg", width: 3024, height: 4032 };
const NATIVE_STILL = { uri: "file://native.jpg", width: 3024, height: 4032 };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("captureStillWithNativeFallback", () => {
  it("logs, shows a short user message, and switches to expo-camera when native throws", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const expo = vi.fn(async () => EXPO_STILL);
    const result = await captureStillWithNativeFallback({
      nativeTakePicture: async () => {
        throw new Error("AVCapture session is not running");
      },
      expoTakePicture: expo,
    });

    expect(result).toEqual({
      still: null,
      usedFallback: true,
      userMessage: NATIVE_STILL_FALLBACK_MESSAGE,
    });
    expect(expo).not.toHaveBeenCalled();

    expect(warn).toHaveBeenCalledTimes(1);
    const logged = JSON.parse(String(warn.mock.calls[0]?.[0]));
    expect(logged.event).toBe(NATIVE_STILL_FAILED_EVENT);
    expect(logged.error).toBe("AVCapture session is not running");
  });

  it("falls back with the same message when native returns no URI", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const expo = vi.fn(async () => EXPO_STILL);
    const result = await captureStillWithNativeFallback({
      nativeTakePicture: async () => null,
      expoTakePicture: expo,
    });
    expect(result).toEqual({
      still: null,
      usedFallback: true,
      userMessage: NATIVE_STILL_FALLBACK_MESSAGE,
    });
    expect(expo).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    const logged = JSON.parse(String(warn.mock.calls[0]?.[0]));
    expect(logged.error).toBe("Native still returned no URI");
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

  it("takes the expo still only when the finder is already off (user tap)", async () => {
    const expo = vi.fn(async () => EXPO_STILL);
    const result = await captureStillWithNativeFallback({
      expoTakePicture: expo,
    });
    expect(result).toEqual({ still: EXPO_STILL, usedFallback: false, userMessage: null });
    expect(expo).toHaveBeenCalledTimes(1);
    expect(expo).toHaveBeenCalledWith({ quality: 0.85, imageType: "jpg" });
    expect(expo).toHaveBeenCalledWith(cameraCaptureOptions());
  });
});

describe("finder fallback UX", () => {
  it("does not auto-snap right after fallback", () => {
    expect(AUTO_SNAP_AFTER_FINDER_FALLBACK).toBe(false);
    expect(finderFallbackUi()).toEqual({
      userMessage: NATIVE_STILL_FALLBACK_MESSAGE,
      switchToExpoCamera: true,
      autoSnap: false,
    });
  });

  it("resets nativeStillFailed on remount / a new scan", () => {
    expect(nativeStillFailedState("scan_start")).toBe(false);
    expect(nativeStillFailedState("remount")).toBe(false);
    expect(nativeStillFailedState("finder_failed")).toBe(true);
  });

  it("switches to expo-camera immediately on native onError / unavailable, without auto-snap", () => {
    expect(nativeFinderRuntimeFallback("onError")).toEqual({
      userMessage: NATIVE_STILL_FALLBACK_MESSAGE,
      switchToExpoCamera: true,
      autoSnap: false,
    });
    expect(nativeFinderRuntimeFallback({ available: false, reason: "unavailable" })).toEqual({
      userMessage: NATIVE_STILL_FALLBACK_MESSAGE,
      switchToExpoCamera: true,
      autoSnap: false,
    });
    expect(nativeFinderRuntimeFallback({ available: true })).toEqual({
      switchToExpoCamera: false,
      userMessage: null,
      autoSnap: false,
    });
    expect(nativeFinderRuntimeFallback({ available: false, reason: "feature_flag_off" })).toEqual({
      switchToExpoCamera: false,
      userMessage: null,
      autoSnap: false,
    });

    const screenSrc = readFileSync(fileURLToPath(new URL("../app/scan.tsx", import.meta.url)), "utf8");
    expect(screenSrc).toContain('nativeFinderRuntimeFallback("onError")');
    expect(screenSrc).toContain("nativeFinderRuntimeFallback(finder.availability)");
    expect(screenSrc).toContain("NATIVE_STILL_FALLBACK_MESSAGE");
    expect(screenSrc).toContain("onLog");
    expect(screenSrc).toContain("logLiveCardDetectorFocus");
    expect(screenSrc).not.toMatch(/onError[\s\S]{0,400}Live detection isn't available on this device/);
  });

  it("scan screen switches to expo-camera with the message and does not auto-snap from onCameraReady", () => {
    const screenSrc = readFileSync(fileURLToPath(new URL("../app/scan.tsx", import.meta.url)), "utf8");
    expect(screenSrc).toContain("nativeStillFailedState(\"finder_failed\")");
    expect(screenSrc).toContain("nativeStillFailedState(\"scan_start\")");
    expect(screenSrc).toContain("AUTO_SNAP_AFTER_FINDER_FALLBACK");
    expect(screenSrc).not.toContain("pendingExpoFallbackRef");
    expect(screenSrc).not.toMatch(/onCameraReady[\s\S]*pendingExpoFallback/);
    const onReady = screenSrc.slice(screenSrc.indexOf("async function onCameraReady"));
    const body = onReady.slice(0, onReady.indexOf("useEffect"));
    expect(body).toContain("AUTO_SNAP_AFTER_FINDER_FALLBACK");
    expect(body).not.toMatch(/pendingExpoFallbackRef\.current\s*=\s*true/);
  });
});
