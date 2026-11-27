import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { CAPTURE_TIPS, SAMPLE_CARDS } from "@tencheck/shared";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { api } from "../lib/api";

type Side = "front" | "back";

export default function ScanScreen() {
  const router = useRouter();
  const camera = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [cardIndex, setCardIndex] = useState(0);
  const [side, setSide] = useState<Side>("front");
  const [frontUri, setFrontUri] = useState<string | null>(null);
  const [backUri, setBackUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const card = SAMPLE_CARDS[cardIndex]!;
  const tip = CAPTURE_TIPS[side === "front" ? 0 : 3];

  async function take() {
    const shot = await camera.current?.takePictureAsync({ quality: 0.8 });
    if (!shot?.uri) return;
    if (side === "front") {
      setFrontUri(shot.uri);
      setSide("back");
    } else {
      setBackUri(shot.uri);
    }
  }

  async function pick() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
    if (result.canceled || !result.assets[0]) return;
    const uri = result.assets[0].uri;
    if (side === "front") {
      setFrontUri(uri);
      setSide("back");
    } else {
      setBackUri(uri);
    }
  }

  async function submit() {
    if (!frontUri) {
      setError("Photograph the front first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const start = await api("/api/scans", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "start", cardId: card.id }),
      });
      const started = (await start.json()) as { scan_id?: string };
      const form = new FormData();
      form.append("cardId", card.id);
      if (started.scan_id) form.append("scanId", started.scan_id);
      form.append("front", { uri: frontUri, name: "front.jpg", type: "image/jpeg" } as unknown as Blob);
      if (backUri) {
        form.append("back", { uri: backUri, name: "back.jpg", type: "image/jpeg" } as unknown as Blob);
      }
      const res = await api("/api/scans", { method: "POST", body: form });
      const json = (await res.json()) as { id?: string; error?: string };
      if (res.status === 402) {
        router.push("/paywall");
        return;
      }
      if (!res.ok || !json.id) {
        setError(json.error ?? "Scan failed. Is the API running?");
        return;
      }
      router.push(`/result/${json.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scan failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={styles.wrap} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={styles.kicker}>{side === "front" ? "STEP 1 · FRONT" : "STEP 2 · BACK"}</Text>
      <Text style={styles.h1}>{card.name}</Text>
      <Pressable
        onPress={() => setCardIndex((i) => (i + 1) % SAMPLE_CARDS.length)}
        style={styles.chip}
      >
        <Text style={styles.chipText}>
          {card.year} {card.set} · tap to change sample card
        </Text>
      </Pressable>

      <View style={styles.stage}>
        {permission?.granted ? (
          <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.perm]}>
            <Text style={styles.lede}>Camera permission is needed, or pick from the library.</Text>
            <Pressable style={styles.btn} onPress={() => void requestPermission()}>
              <Text style={styles.btnText}>Allow camera</Text>
            </Pressable>
          </View>
        )}
        <View style={styles.guides} pointerEvents="none" />
      </View>

      <Text style={styles.tip}>
        {tip?.title}. {tip?.body}
      </Text>
      <Text style={styles.lede}>
        Corners in the frame. Square to the card. Out of sleeve. Even light, no glare.
      </Text>

      <View style={styles.thumbs}>
        <Thumb label="Front" uri={frontUri} active={side === "front"} onPress={() => setSide("front")} />
        <Thumb label="Back" uri={backUri} active={side === "back"} onPress={() => setSide("back")} />
      </View>

      {error ? <Text style={styles.banner}>{error}</Text> : null}

      <Pressable style={styles.btn} onPress={() => void take()}>
        <Text style={styles.btnText}>Capture {side}</Text>
      </Pressable>
      <Pressable style={[styles.btn, styles.ghost]} onPress={() => void pick()}>
        <Text style={styles.ghostText}>Pick from library</Text>
      </Pressable>
      <Pressable style={styles.btn} disabled={busy} onPress={() => void submit()}>
        <Text style={styles.btnText}>{busy ? "Grading…" : "Get range"}</Text>
      </Pressable>
    </ScrollView>
  );
}

function Thumb({
  label,
  uri,
  active,
  onPress,
}: {
  label: string;
  uri: string | null;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.thumb, active && styles.thumbActive]}>
      {uri ? <Image source={{ uri }} style={styles.thumbImg} /> : <Text style={styles.lede}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: "#0c0d10", padding: 20 },
  kicker: { color: "#d4b56a", letterSpacing: 2, fontSize: 12 },
  h1: { color: "#f3efe4", fontSize: 28, marginTop: 6, fontFamily: "Georgia" },
  chip: { marginTop: 8, marginBottom: 12 },
  chipText: { color: "#9a9486" },
  stage: {
    height: 420,
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "#171920",
  },
  guides: {
    position: "absolute",
    top: 24,
    left: 28,
    right: 28,
    bottom: 24,
    borderWidth: 1.5,
    borderColor: "rgba(212,181,106,0.85)",
    borderStyle: "dashed",
    borderRadius: 12,
  },
  perm: { alignItems: "center", justifyContent: "center", padding: 16, gap: 12 },
  tip: { color: "#f3efe4", marginTop: 16, fontSize: 16 },
  lede: { color: "#9a9486", marginTop: 6 },
  thumbs: { flexDirection: "row", gap: 12, marginVertical: 16 },
  thumb: {
    flex: 1,
    height: 88,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#2c303a",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  thumbActive: { borderColor: "#d4b56a" },
  thumbImg: { width: "100%", height: "100%" },
  banner: { color: "#d4b56a", marginBottom: 8 },
  btn: {
    backgroundColor: "#d4b56a",
    padding: 14,
    borderRadius: 999,
    alignItems: "center",
    marginTop: 8,
  },
  btnText: { color: "#1a1408", fontWeight: "700" },
  ghost: { backgroundColor: "transparent", borderWidth: 1, borderColor: "#2c303a" },
  ghostText: { color: "#f3efe4", fontWeight: "700" },
});
