import { LIVE_CAPTURE_TIPS, FREE_SCAN_LIMIT } from "@tencheck/shared";
import { CameraView, useCameraPermissions } from "expo-camera";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import {
  Dimensions,
  Image,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
} from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { Aurora } from "../components/Aurora";
import { Wordmark } from "../components/brand";
import { GradeChip } from "../components/GradeChip";
import { Button } from "../components/ui";
import { SAMPLE_CARD } from "../lib/fixtures";
import { tapMedium, tapSuccess } from "../lib/haptics";
import { useNightvaultInsets } from "../lib/insets";
import { setOnboarded } from "../lib/storage";
import { useShotMode } from "../lib/shot";
import { color, fontFamily, radius, type } from "../lib/theme";

const { width } = Dimensions.get("window");

const PAGES = [
  {
    kicker: "TenCheck",
    title: "Know the range before you submit.",
    body: "Photograph the front and back. Get a predicted PSA grade range, confidence, sample values, and a submit-or-don’t call after fees.",
  },
  {
    kicker: "How to shoot",
    title: "Square, filled, no glare.",
    body: "A clean photo is the whole product. Corners in the frame, camera above the card, diffuse light.",
  },
  {
    kicker: `${FREE_SCAN_LIMIT} free scans`,
    title: "Then the rest is on you.",
    body: "Three pre-grades on this device. After that, $9.99/month or $79/year — preview checkout, no real charge.",
  },
] as const;

export default function Onboarding() {
  const router = useRouter();
  const insets = useNightvaultInsets();
  const shot = useShotMode();
  const pager = useRef<ScrollViewInstance>(null);
  const [page, setPage] = useState(0);
  const [permission, requestPermission] = useCameraPermissions();

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const next = Math.round(e.nativeEvent.contentOffset.x / width);
    if (next !== page) setPage(next);
  }

  async function finish() {
    await tapSuccess();
    if (!permission?.granted) {
      await requestPermission();
    }
    await setOnboarded();
    router.replace("/");
  }

  const last = page === PAGES.length - 1;

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top + 12,
          paddingBottom: insets.bottom + 16,
        },
      ]}
    >
      <Aurora variant="home" />
      <Text style={styles.skip} onPress={() => void finish()}>
        Skip
      </Text>
      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        scrollEnabled={!shot}
      >
        {PAGES.map((p, i) => (
          <View key={p.kicker} style={[styles.page, { width }]}>
            {i === 0 ? <HeroCard /> : i === 1 ? <TipsVisual /> : <PermissionVisual granted={!!permission?.granted} />}
            <Animated.View entering={FadeInDown.duration(500)} style={styles.copy}>
              {i === 0 ? (
                <Wordmark markSize={44} titleSize={26} tagline />
              ) : (
                <Text style={styles.kicker}>{p.kicker}</Text>
              )}
              <Text style={styles.title}>{p.title}</Text>
              <Text style={styles.body}>{p.body}</Text>
            </Animated.View>
          </View>
        ))}
      </ScrollView>
      <View style={styles.dots}>
        {PAGES.map((p, i) => (
          <View key={p.kicker} style={[styles.dot, i === page && styles.dotOn]} />
        ))}
      </View>
      <View style={{ paddingHorizontal: 24 }}>
        <Button
          label={last ? (permission?.granted ? "Start scanning" : "Allow camera & continue") : "Next"}
          onPress={() => {
            void tapMedium();
            if (last) {
              void finish();
              return;
            }
            pager.current?.scrollTo({ x: width * (page + 1), animated: true });
          }}
        />
      </View>
    </View>
  );
}

function HeroCard() {
  return (
    <View style={styles.heroWrap}>
      <Image source={SAMPLE_CARD} style={styles.heroImg} resizeMode="cover" />
      <LinearGradient colors={["transparent", "rgba(7,11,24,0.92)"]} style={StyleSheet.absoluteFill} />
      <View style={styles.heroChip}>
        <GradeChip low={8} high={9} large />
      </View>
    </View>
  );
}

function TipsVisual() {
  return (
    <View style={styles.tips}>
      {LIVE_CAPTURE_TIPS.map((tip) => (
        <View key={tip} style={styles.tipRow}>
          <View style={styles.bullet} />
          <Text style={styles.tipText}>{tip}</Text>
        </View>
      ))}
    </View>
  );
}

function PermissionVisual({ granted }: { granted: boolean }) {
  return (
    <View style={styles.perm}>
      <View style={styles.permInner}>
        {granted && Platform.OS !== "web" ? (
          <CameraView style={StyleSheet.absoluteFill} facing="back" />
        ) : (
          <Image source={SAMPLE_CARD} style={StyleSheet.absoluteFill} resizeMode="cover" />
        )}
        <View style={styles.permMask} />
      </View>
      <Text style={styles.permLabel}>{granted ? "Camera ready" : "We’ll ask for the camera next"}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  skip: {
    alignSelf: "flex-end",
    color: color.textSecondary,
    fontFamily,
    fontSize: 15,
    fontWeight: "600",
    paddingHorizontal: 24,
    marginBottom: 8,
  },
  page: { paddingHorizontal: 24, gap: 20 },
  copy: { gap: 10 },
  kicker: { ...type.overline },
  title: { ...type.title, fontSize: 32, lineHeight: 38 },
  body: { ...type.body, fontSize: 17, lineHeight: 24 },
  dots: { flexDirection: "row", justifyContent: "center", gap: 8, marginVertical: 16 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.borderStrong },
  dotOn: { backgroundColor: color.accent, width: 22 },
  heroWrap: {
    height: 360,
    borderRadius: radius.xl,
    overflow: "hidden",
    backgroundColor: color.bgCard,
  },
  heroImg: { width: "100%", height: "100%" },
  heroChip: { position: "absolute", left: 16, bottom: 16 },
  tips: { height: 360, justifyContent: "center", gap: 16 },
  tipRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: color.bgCard,
    borderRadius: radius.lg,
    padding: 18,
    borderWidth: 1,
    borderColor: color.border,
  },
  bullet: { width: 10, height: 10, borderRadius: 5, backgroundColor: color.accent },
  tipText: { color: color.text, fontFamily, fontSize: 20, fontWeight: "600" },
  perm: { height: 360, alignItems: "center", justifyContent: "center", gap: 12 },
  permInner: {
    width: 220,
    height: 300,
    borderRadius: 18,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: color.accent,
  },
  permMask: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.15)" },
  permLabel: { color: color.textSecondary, fontFamily, fontSize: 14 },
});
