import { LIVE_CAPTURE_TIPS, SAMPLE_CARDS } from "@tencheck/shared";
import { CameraView, useCameraPermissions } from "expo-camera";
import { LinearGradient } from "expo-linear-gradient";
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
import { color, fontFamily, WEB_SAFE_BOTTOM, WEB_SAFE_TOP } from "../lib/theme";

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

  const frameWidth = Math.min(width - 48, 320);
  const mockCamera = shot || Platform.OS === "web" || !permission?.granted;
  const mockSource = side === "front" ? SAMPLE_CARD : SAMPLE_CARD_BACK;
  const liveTip = LIVE_CAPTURE_TIPS[tipIndex] ?? LIVE_CAPTURE_TIPS[0];

  async function capture() {
    await tapMedium();
    if (mockCamera) {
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
  const showPhoto = displayUri ? { uri: displayUri } : mockSource;

  const topPad = Math.max(insets.top, Platform.OS === "web" ? WEB_SAFE_TOP : 0) + 8;
  const bottomPad = Math.max(insets.bottom, Platform.OS === "web" ? WEB_SAFE_BOTTOM : 0) + 16;

  return (
    <View style={styles.root}>
      {permission?.granted && Platform.OS !== "web" && !shot && !reviewUri ? (
        <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" />
      ) : (
        <Image source={showPhoto} style={StyleSheet.absoluteFill} resizeMode="cover" />
      )}
      <LinearGradient
        pointerEvents="none"
        colors={["rgba(0,0,0,0.78)", "transparent"]}
        style={[styles.scrimTop, { height: topPad + 72 }]}
      />
      <LinearGradient
        pointerEvents="none"
        colors={["transparent", "rgba(0,0,0,0.88)"]}
        style={[styles.scrimBottom, { height: 220 }]}
      />
      <View style={[styles.hud, { paddingTop: topPad, paddingBottom: bottomPad }]}>
        <View style={styles.top}>
          <Pressable onPress={() => router.back()} hitSlop={12}>
            <Text style={styles.link}>Close</Text>
          </Pressable>
          <View style={styles.steps}>
            <Step label="Front" active={side === "front"} done={!!frontUri && side === "back"} />
            <Text style={styles.dot}>·</Text>
            <Step label="Back" active={side === "back"} done={false} />
          </View>
          <Pressable onPress={() => void pick()} hitSlop={12}>
            <Text style={styles.link}>Library</Text>
          </Pressable>
        </View>

        <View style={[styles.stage, { minHeight: height * 0.48 }]} pointerEvents="none">
          <CardFrame width={frameWidth} />
        </View>

        <View style={styles.bottom}>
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
                  label={permission?.granted || mockCamera ? `Capture ${side}` : "Allow camera"}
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
    </View>
  );
}

function Step({ label, active, done }: { label: string; active: boolean; done: boolean }) {
  return (
    <Text style={[styles.step, active && styles.stepOn, done && styles.stepDone]}>{label}</Text>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  scrimTop: { position: "absolute", top: 0, left: 0, right: 0 },
  scrimBottom: { position: "absolute", bottom: 0, left: 0, right: 0 },
  hud: { flex: 1, justifyContent: "space-between" },
  top: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 18,
  },
  link: { color: color.accent, fontFamily, fontSize: 16, fontWeight: "600" },
  steps: { flexDirection: "row", alignItems: "center", gap: 8 },
  step: { color: color.textTertiary, fontFamily, fontSize: 15, fontWeight: "600" },
  stepOn: { color: color.text },
  stepDone: { color: color.success },
  dot: { color: color.textTertiary },
  stage: { alignItems: "center", justifyContent: "center" },
  bottom: { paddingHorizontal: 20, gap: 8 },
  tip: { color: color.text, fontFamily, fontSize: 22, fontWeight: "700", textAlign: "center" },
  sub: { color: "rgba(245,242,234,0.7)", fontFamily, fontSize: 13, textAlign: "center", marginBottom: 8 },
  row: { flexDirection: "row", gap: 10 },
});
