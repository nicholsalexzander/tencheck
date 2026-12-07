import { useCameraPermissions } from "expo-camera";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { LiveCardDetectorView } from "../modules/live-card-detector";
import type { LiveCardDetectorViewHandle } from "../modules/live-card-detector";
import { captureHintFromDetection } from "../lib/card-detector/capture-hint";
import { isLiveCardDetectorEnabled } from "../lib/card-detector/feature-flag";
import { guidanceFromAvailability } from "../lib/card-detector/guidance";
import { getCardDetectorAvailability } from "../lib/card-detector/native";
import { parseObservationEvent, processLiveFrame } from "../lib/card-detector/process";
import { QuadStabilityTracker, shouldAutoCapture } from "../lib/card-detector/stability";
import type { CaptureGuidance, CardCaptureResult, CardDetection } from "../lib/card-detector/types";
import { tapMedium, tapSuccess } from "../lib/haptics";
import { cameraPreviewSize, cameraPreviewTop } from "../lib/capture-frame";
import { color, fontFamily } from "../lib/theme";
import { CardQuadOverlay } from "./CardQuadOverlay";

/**
 * Live card-finder camera. Not wired into app/scan.tsx.
 *
 * Auto-captures when the outline is stable. Manual shutter always works when
 * the detector is available. The still is the original full-resolution JPEG;
 * detected corners are metadata only.
 */
export function LiveCardCapture({
  onCapture,
  autoCapture = true,
}: {
  onCapture: (result: CardCaptureResult) => void;
  autoCapture?: boolean;
}) {
  const { width, height } = useWindowDimensions();
  const preview = cameraPreviewSize(width);
  const previewTop = cameraPreviewTop(height, preview.height);
  const nativeRef = useRef<LiveCardDetectorViewHandle>(null);
  const trackerRef = useRef(new QuadStabilityTracker());
  const capturingRef = useRef(false);
  const detectionRef = useRef<CardDetection | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const availability = useMemo(() => getCardDetectorAvailability(), []);
  const [detection, setDetection] = useState<CardDetection | null>(null);
  const [readyToCapture, setReadyToCapture] = useState(false);
  const [guidance, setGuidance] = useState<CaptureGuidance>(
    () =>
      guidanceFromAvailability(availability) ?? {
        id: "searching",
        message: "Point the camera at the card",
      },
  );

  const flagOn = isLiveCardDetectorEnabled();
  const live = availability.available && flagOn && Platform.OS !== "web";
  const granted = Boolean(permission?.granted);

  useEffect(() => {
    if (live && permission && !permission.granted && permission.canAskAgain) {
      void requestPermission();
    }
  }, [live, permission, requestPermission]);

  const onObservations = useCallback((event: { nativeEvent: unknown }) => {
    if (capturingRef.current) return;
    const observations = parseObservationEvent(event.nativeEvent);
    const result = processLiveFrame({
      observations,
      tracker: trackerRef.current,
      now: Date.now(),
    });
    detectionRef.current = result.detection;
    setDetection(result.detection);
    setReadyToCapture(result.readyToCapture);
    setGuidance(result.guidance);
  }, []);

  const capture = useCallback(
    async (source: "auto" | "manual") => {
      if (capturingRef.current) return;
      capturingRef.current = true;
      await tapMedium();
      try {
        const photo = await nativeRef.current?.takePicture();
        if (!photo?.uri) {
          capturingRef.current = false;
          return;
        }
        await tapSuccess();
        const last = detectionRef.current;
        onCapture({
          uri: photo.uri,
          width: photo.width,
          height: photo.height,
          ...(last
            ? { detection: last, hint: captureHintFromDetection(last) }
            : {}),
        });
        // Parent should unmount or hide this camera after onCapture so auto-capture
        // cannot fire again. source is auto | manual for future analytics.
        void source;
      } catch {
        capturingRef.current = false;
      }
    },
    [onCapture],
  );

  useEffect(() => {
    if (
      shouldAutoCapture({
        enabled: autoCapture,
        detection,
        readyToCapture,
        alreadyCaptured: capturingRef.current,
      })
    ) {
      void capture("auto");
    }
  }, [autoCapture, capture, detection, readyToCapture]);

  const chipColor =
    guidance.id === "remove_holder"
      ? color.coral
      : guidance.id === "ready"
        ? color.mint
        : color.violetSoft;

  if (!live) {
    const blocked = guidanceFromAvailability(availability);
    return (
      <View style={styles.root}>
        <Text style={styles.blocked}>{blocked?.message ?? "Live detection isn't available"}</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View
        style={[
          styles.previewBox,
          { width: preview.width, height: preview.height, top: previewTop },
        ]}
      >
        {granted ? (
          <LiveCardDetectorView
            ref={nativeRef}
            enabled
            style={{ width: preview.width, height: preview.height }}
            onObservations={onObservations}
            onError={() => {
              setGuidance({
                id: "unavailable",
                message: "Live detection isn't available on this device",
              });
            }}
          />
        ) : (
          <Pressable
            onPress={() => void requestPermission()}
            style={styles.permission}
            accessibilityRole="button"
            accessibilityLabel="Allow camera"
          >
            <Text style={styles.permissionText}>Allow camera to find the card</Text>
          </Pressable>
        )}
        <CardQuadOverlay
          quad={detection?.corners ?? null}
          width={preview.width}
          height={preview.height}
          stable={Boolean(detection?.stable)}
          holderSuspected={Boolean(detection?.holderSuspected)}
        />
      </View>

      <View style={[styles.chipWrap, { top: previewTop + 16 }]}>
        <View style={[styles.chip, { borderColor: chipColor }]}>
          <View style={[styles.dot, { backgroundColor: chipColor }]} />
          <Text style={[styles.chipText, { color: chipColor }]}>{guidance.message}</Text>
        </View>
      </View>

      <View style={styles.bottom}>
        <View style={styles.side} />
        <Pressable
          onPress={() => void capture("manual")}
          disabled={!granted}
          accessibilityRole="button"
          accessibilityLabel="Capture photo"
          style={({ pressed }) => [styles.shutterOuter, pressed && { transform: [{ scale: 0.96 }] }]}
        >
          <View style={styles.shutterInner} />
        </Pressable>
        <View style={styles.side}>
          <Text style={styles.manualHint}>Manual</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  previewBox: {
    position: "absolute",
    left: 0,
    overflow: "hidden",
    backgroundColor: "#000",
    zIndex: 1,
  },
  permission: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#000",
  },
  permissionText: {
    color: color.text,
    fontFamily,
    fontSize: 16,
    fontWeight: "600",
  },
  blocked: {
    color: color.textSecondary,
    fontFamily,
    fontSize: 16,
    textAlign: "center",
    marginHorizontal: 32,
    marginTop: 120,
  },
  chipWrap: { position: "absolute", left: 0, right: 0, alignItems: "center", zIndex: 4 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 30,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: "rgba(3,20,13,0.75)",
    borderWidth: 1,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  chipText: { fontSize: 13, fontWeight: "600", fontFamily },
  bottom: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    zIndex: 5,
  },
  side: { width: 72, alignItems: "center" },
  manualHint: {
    color: color.muted,
    fontFamily,
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  shutterOuter: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 4,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  shutterInner: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: color.mint,
  },
});
