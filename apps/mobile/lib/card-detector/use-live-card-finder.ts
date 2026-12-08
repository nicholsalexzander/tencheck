import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import type { LiveCardDetectorViewHandle } from "../../modules/live-card-detector";
import {
  GUIDANCE_SEARCH_MS,
  isCaptureEligible,
  isShutterEnabled,
} from "./capture-policy";
import { GUIDANCE_COPY, guidanceFromAvailability } from "./guidance";
import { getCardDetectorAvailability } from "./native";
import { parseObservationEvent, processLiveFrame } from "./process";
import { QuadStabilityTracker } from "./stability";
import type { CaptureGuidance, CardDetection } from "./types";

const TICK_MS = 200;

/**
 * Live finder state for the scan screen (both faces) and the /live-capture preview.
 *
 * Does not crop, warp, or attach corner hints to an upload. `takePicture` returns
 * the native full-resolution still only.
 */
export function useLiveCardFinder(opts: { resetKey?: string; enabled?: boolean } = {}) {
  const nativeRef = useRef<LiveCardDetectorViewHandle>(null);
  const trackerRef = useRef(new QuadStabilityTracker());
  const detectionRef = useRef<CardDetection | null>(null);
  const startedAtRef = useRef(Date.now());
  const availability = useMemo(() => getCardDetectorAvailability(), []);
  const live = availability.available && Platform.OS !== "web" && opts.enabled !== false;
  const [detection, setDetection] = useState<CardDetection | null>(null);
  const [readyToCapture, setReadyToCapture] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [guidance, setGuidance] = useState<CaptureGuidance>(
    () =>
      guidanceFromAvailability(availability) ?? {
        id: "searching",
        message: GUIDANCE_COPY.searching,
      },
  );

  useEffect(() => {
    trackerRef.current.reset();
    detectionRef.current = null;
    startedAtRef.current = Date.now();
    setDetection(null);
    setReadyToCapture(false);
    setElapsedMs(0);
    if (live) {
      setGuidance({ id: "searching", message: GUIDANCE_COPY.searching });
    }
  }, [opts.resetKey, live]);

  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => {
      const elapsed = Date.now() - startedAtRef.current;
      setElapsedMs(elapsed);
      if (!detectionRef.current && elapsed >= GUIDANCE_SEARCH_MS) {
        setGuidance({ id: "cant_see_edges", message: GUIDANCE_COPY.cant_see_edges });
      }
    }, TICK_MS);
    return () => clearInterval(id);
  }, [live, opts.resetKey]);

  const onObservations = useCallback(
    (event: { nativeEvent: unknown }) => {
      if (!live) return;
      const observations = parseObservationEvent(event.nativeEvent);
      const elapsed = Date.now() - startedAtRef.current;
      const result = processLiveFrame({
        observations,
        tracker: trackerRef.current,
        now: Date.now(),
        searchingMs: elapsed,
      });
      detectionRef.current = result.detection;
      setDetection(result.detection);
      setReadyToCapture(result.readyToCapture);
      setGuidance(result.guidance);
    },
    [live],
  );

  const takePicture = useCallback(async () => {
    const photo = await nativeRef.current?.takePicture();
    if (!photo?.uri) return null;
    return photo;
  }, []);

  const eligible = isCaptureEligible(detection) && readyToCapture;
  const shutterEnabled = isShutterEnabled({
    finderLive: live,
    eligible,
    elapsedMs,
  });

  return {
    availability,
    live,
    nativeRef,
    detection,
    guidance,
    eligible,
    shutterEnabled,
    elapsedMs,
    onObservations,
    takePicture,
  };
}
