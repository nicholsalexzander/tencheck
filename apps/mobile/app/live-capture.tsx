import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { LiveCardCapture } from "../components/LiveCardCapture";
import { Icon } from "../components/icons";
import { isLiveCardDetectorEnabled } from "../lib/card-detector/feature-flag";
import { meetsMinPhotoSize } from "../lib/card-detector/quad";
import type { CardCaptureResult } from "../lib/card-detector/types";
import { color, fontFamily } from "../lib/theme";

/**
 * Preview route for the live card detector. Not linked from tabs or scan.tsx.
 * Open with EXPO_PUBLIC_LIVE_CARD_DETECTOR=1 and navigate to /live-capture.
 */
export default function LiveCapturePreviewScreen() {
  const router = useRouter();
  const [result, setResult] = useState<CardCaptureResult | null>(null);
  const flagOn = isLiveCardDetectorEnabled();

  return (
    <View style={styles.root}>
      <Pressable
        onPress={() => router.back()}
        style={styles.close}
        accessibilityRole="button"
        accessibilityLabel="Close"
      >
        <Icon name="x" size={20} color={color.text} strokeWidth={2.2} />
      </Pressable>
      {result ? (
        <View style={styles.review}>
          <Text style={styles.title}>Captured original</Text>
          <Text style={styles.meta}>
            {result.width}×{result.height}
            {meetsMinPhotoSize(result.width, result.height) ? " · meets 1800×2400" : " · below 1800×2400"}
          </Text>
          <Text style={styles.meta}>
            {result.detection
              ? `Hint attached (confidence ${result.detection.confidence.toFixed(2)}, stable ${String(result.detection.stable)})`
              : "No detection hint — photo is still the uncropped original"}
          </Text>
          <Pressable onPress={() => setResult(null)} style={styles.retake} accessibilityRole="button">
            <Text style={styles.retakeText}>Retake</Text>
          </Pressable>
        </View>
      ) : flagOn ? (
        <LiveCardCapture onCapture={setResult} />
      ) : (
        <Text style={styles.body}>
          Live card detector is off. Rebuild with EXPO_PUBLIC_LIVE_CARD_DETECTOR=1.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  close: {
    position: "absolute",
    top: 54,
    left: 16,
    zIndex: 8,
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  review: { flex: 1, justifyContent: "center", paddingHorizontal: 28, gap: 12 },
  title: { color: color.text, fontFamily, fontSize: 22, fontWeight: "600" },
  meta: { color: color.textSecondary, fontFamily, fontSize: 15, lineHeight: 22 },
  body: { color: color.textSecondary, fontFamily, fontSize: 15, lineHeight: 22, marginTop: 80, marginHorizontal: 28 },
  retake: {
    marginTop: 12,
    alignSelf: "flex-start",
    backgroundColor: color.mint,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 14,
  },
  retakeText: { color: color.mintInk, fontFamily, fontSize: 15, fontWeight: "700" },
});
