import { LIVE_CAPTURE_TIPS, SAMPLE_CARDS } from "@tencheck/shared";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CardFrame } from "../components/CardFrame";
import { Button } from "../components/ui";
import { SAMPLE_CARD, SAMPLE_CARD_BACK } from "../lib/fixtures";
import { tapMedium, tapSuccess } from "../lib/haptics";
import { setScanDraft } from "../lib/scan";
import { useShotMode } from "../lib/shot";
import { CARD_ASPECT, color, fontFamily, WEB_SAFE_BOTTOM, WEB_SAFE_TOP } from "../lib/theme";

type Side = "front" | "back";

export default function ScanScreen() {
  const router = useRouter();
  const shot = useShotMode();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const camera = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [side, setSide] = useState<Side>("front");
  const [frontUri, setFrontUri] = useState<string | null>(null);
  const [backUri, setBackUri] = useState<string | null>(null);
  const [reviewUri, setReviewUri] = useState<string | null>(null);
  const [tipIndex, setTipIndex] = useState(0);
  const card = SAMPLE_CARDS[0]!;

  useEffect(() => {
    const id = setInterval(() => setTipIndex((i) => (i + 1) % LIVE_CAPTURE_TIPS.length), 2600);
    return () => clearInterval(id);
  }, []);

  const liveCamera = permission?.granted && Platform.OS !== "web" && !shot && !reviewUri;
  const mockSource = side === "front" ? SAMPLE_CARD : SAMPLE_CARD_BACK;
  const liveTip = LIVE_CAPTURE_TIPS[tipIndex] ?? LIVE_CAPTURE_TIPS[0];

  async function capture() {
    await tapMedium();
    if (!liveCamera) {
      const src = Image.resolveAssetSource(side === "front" ? SAMPLE_CARD : SAMPLE_CARD_BACK);
      setReviewUri(src.uri);
      return;
    }
    const shotPic = await camera.current?.takePictureAsync({ quality: 0.85 });
    if (!shotPic?.uri) return;
    setReviewUri(shotPic.uri);
  }

  async function pick() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.85 });
    if (result.canceled || !result.assets[0]) return;
    setReviewUri(result.assets[0].uri);
  }

  function retake() {
    setReviewUri(null);
  }

  function confirm() {
    void tapSuccess();
    const uri = reviewUri;
    if (!uri) return;
    if (side === "front") {
      setFrontUri(uri);
      setSide("back");
      setReviewUri(null);
      return;
    }
    setBackUri(uri);
    const front = frontUri ?? uri;
    setScanDraft({
      cardId: card.id,
      frontUri: front,
      backUri: uri,
    });
    router.replace("/grading");
  }

  const displayUri = reviewUri ?? (side === "front" ? frontUri : backUri);
  const frameImage = displayUri ? { uri: displayUri } : mockSource;

  const topPad = Math.max(insets.top, Platform.OS === "web" ? WEB_SAFE_TOP : 0);
  const bottomPad = Math.max(insets.bottom, Platform.OS === "web" ? WEB_SAFE_BOTTOM : 0) + 14;
  const headerHeight = topPad + 52;
  const bottomHeight = 168 + bottomPad;
  const previewH = Math.max(220, height - headerHeight - bottomHeight);
  const maxFrameW = width - 48;
  const maxFrameH = previewH - 28;
  let frameWidth = Math.min(maxFrameW, 300);
  if (frameWidth / CARD_ASPECT > maxFrameH) {
    frameWidth = maxFrameH * CARD_ASPECT;
  }

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: topPad }]}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button">
          <Text style={styles.link}>Close</Text>
        </Pressable>
        <View style={styles.steps}>
          <Step label="Front" active={side === "front"} done={!!frontUri && side === "back"} />
          <Text style={styles.dot}>·</Text>
          <Step label="Back" active={side === "back"} done={false} />
        </View>
        <Pressable onPress={() => void pick()} hitSlop={12} accessibilityRole="button">
          <Text style={styles.link}>Library</Text>
        </Pressable>
      </View>

      <View style={styles.preview}>
        {liveCamera ? <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" /> : null}
        <View style={styles.stage} pointerEvents="none">
          <CardFrame width={frameWidth}>
            {liveCamera ? null : (
              <View style={styles.cardPad}>
                <Image source={frameImage} style={styles.cardImg} resizeMode="contain" />
              </View>
            )}
          </CardFrame>
        </View>
      </View>

      <View style={[styles.bottom, { paddingBottom: bottomPad }]}>
        <Text style={styles.tip}>{reviewUri ? "Looks square? Confirm or retake." : liveTip}</Text>
        <Text style={styles.sub}>
          {side === "front" ? "Step 1 of 2 — fill the 63:88 frame" : "Step 2 of 2 — same distance, reverse side"}
        </Text>
        {reviewUri ? (
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Button label="Retake" variant="ghost" onPress={retake} />
            </View>
            <View style={{ flex: 1 }}>
              <Button label="Use photo" onPress={confirm} />
            </View>
          </View>
        ) : (
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Button
                label={permission?.granted || !liveCamera ? `Capture ${side}` : "Allow camera"}
                onPress={() => {
                  if (!permission?.granted && Platform.OS !== "web" && !shot) {
                    void requestPermission();
                    return;
                  }
                  void capture();
                }}
              />
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

function Step({ label, active, done }: { label: string; active: boolean; done: boolean }) {
  return (
    <Text style={[styles.step, active && styles.stepOn, done && styles.stepDone]}>{label}</Text>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  header: {
    backgroundColor: color.bgElevated,
    borderBottomWidth: 1,
    borderBottomColor: color.border,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingBottom: 12,
    minHeight: 52,
  },
  link: { color: color.accent, fontFamily, fontSize: 16, fontWeight: "600" },
  steps: { flexDirection: "row", alignItems: "center", gap: 8 },
  // Inactive step on #101218: #A8A296 is ~7:1, WCAG AA. Do not use textTertiary here.
  step: { color: color.textSecondary, fontFamily, fontSize: 15, fontWeight: "600" },
  stepOn: { color: color.text },
  stepDone: { color: color.success },
  dot: { color: color.textSecondary, fontFamily, fontSize: 15, fontWeight: "700" },
  preview: {
    flex: 1,
    backgroundColor: "#05060A",
    alignItems: "center",
    justifyContent: "center",
  },
  stage: { alignItems: "center", justifyContent: "center" },
  cardPad: {
    ...StyleSheet.absoluteFillObject,
    margin: 10,
  },
  cardImg: { width: "100%", height: "100%" },
  bottom: {
    backgroundColor: color.bgElevated,
    borderTopWidth: 1,
    borderTopColor: color.border,
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 8,
  },
  tip: { color: color.text, fontFamily, fontSize: 20, fontWeight: "700", textAlign: "center" },
  sub: { color: color.textSecondary, fontFamily, fontSize: 13, textAlign: "center", marginBottom: 4 },
  row: { flexDirection: "row", gap: 10 },
});
