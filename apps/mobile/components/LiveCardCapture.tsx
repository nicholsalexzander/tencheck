import { useCameraPermissions } from "expo-camera";
import { useCallback, useEffect, useRef } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { LiveCardDetectorView } from "../modules/live-card-detector";
import { shouldAutoCapture } from "../lib/card-detector/stability";
import type { CardCaptureResult } from "../lib/card-detector/types";
import { useLiveCardFinder } from "../lib/card-detector/use-live-card-finder";
import { tapMedium, tapSuccess } from "../lib/haptics";
import { cameraPreviewSize, cameraPreviewTop, logLiveCardDetectorFocus } from "../lib/capture-frame";
import { color, fontFamily } from "../lib/theme";
import { CardQuadOverlay } from "./CardQuadOverlay";

/**
 * Live card-finder camera. Scan (`app/scan.tsx`) is the production wiring;
 * this component remains the /live-capture preview.
 *
 * Auto-captures when the outline is a confident eligible quad. Manual shutter
 * unlocks after ~5s so the user is never stuck. The still is the original
 * full-resolution JPEG; detected corners are not uploaded.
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
  const finder = useLiveCardFinder();
  const capturingRef = useRef(false);
  const [permission, requestPermission] = useCameraPermissions();
  const granted = Boolean(permission?.granted);

  useEffect(() => {
    if (finder.live && permission && !permission.granted && permission.canAskAgain) {
      void requestPermission();
    }
  }, [finder.live, permission, requestPermission]);

  const takePicture = finder.takePicture;
  const shutterEnabled = finder.shutterEnabled;

  const capture = useCallback(
    async (source: "auto" | "manual") => {
      if (capturingRef.current) return;
      if (source === "manual" && !shutterEnabled) return;
      capturingRef.current = true;
      await tapMedium();
      try {
        const photo = await takePicture();
        if (!photo?.uri) {
          capturingRef.current = false;
          return;
        }
        await tapSuccess();
        onCapture({
          uri: photo.uri,
          width: photo.width,
          height: photo.height,
        });
        void source;
      } catch {
        capturingRef.current = false;
      }
    },
    [onCapture, shutterEnabled, takePicture],
  );

  useEffect(() => {
    if (
      shouldAutoCapture({
        enabled: autoCapture,
        detection: finder.detection,
        readyToCapture: finder.eligible,
        alreadyCaptured: capturingRef.current,
      })
    ) {
      void capture("auto");
    }
  }, [autoCapture, capture, finder.detection, finder.eligible]);

  const chipColor =
    finder.guidance.id === "remove_holder" || finder.guidance.id === "cant_see_edges"
      ? color.coral
      : finder.guidance.id === "ready"
        ? color.mint
        : color.violetSoft;

  if (!finder.live) {
    return (
      <View style={styles.root}>
        <Text style={styles.blocked}>{finder.guidance.message}</Text>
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
            ref={finder.nativeRef}
            enabled
            style={{ width: preview.width, height: preview.height }}
            onObservations={finder.onObservations}
            onLog={(event) => {
              logLiveCardDetectorFocus(event.nativeEvent);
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
          quad={finder.detection?.corners ?? null}
          width={preview.width}
          height={preview.height}
          stable={Boolean(finder.detection?.stable)}
          holderSuspected={Boolean(finder.detection?.holderSuspected)}
        />
      </View>

      <View style={[styles.chipWrap, { top: previewTop + 16 }]}>
        <View style={[styles.chip, { borderColor: chipColor }]}>
          <View style={[styles.dot, { backgroundColor: chipColor }]} />
          <Text style={[styles.chipText, { color: chipColor }]}>{finder.guidance.message}</Text>
        </View>
      </View>

      <View style={styles.bottom}>
        <View style={styles.side} />
        <Pressable
          onPress={() => void capture("manual")}
          disabled={!granted || !finder.shutterEnabled}
          accessibilityRole="button"
          accessibilityLabel="Capture photo"
          style={({ pressed }) => [
            styles.shutterOuter,
            (!granted || !finder.shutterEnabled) && styles.shutterDisabled,
            pressed && finder.shutterEnabled && { transform: [{ scale: 0.96 }] },
          ]}
        >
          <View style={styles.shutterInner} />
        </Pressable>
        <View style={styles.side}>
          <Text style={styles.manualHint}>{Platform.OS === "web" ? "" : "Manual"}</Text>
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
    minHeight: 30,
    maxWidth: "92%",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(3,20,13,0.75)",
    borderWidth: 1,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  chipText: { fontSize: 13, fontWeight: "600", fontFamily, flexShrink: 1 },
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
  shutterDisabled: { opacity: 0.35 },
  shutterInner: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: color.mint,
  },
});
