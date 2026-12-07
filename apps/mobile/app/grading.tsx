import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { Aurora } from "../components/Aurora";
import { Button, ErrorCard, PreviewChip, Screen } from "../components/ui";
import { SAMPLE_CARD, SAMPLE_CARD_BACK } from "../lib/fixtures";
import { GRADING_CANCEL_HREF, shouldDropInFlightScan } from "../lib/scan-abort";
import { PaywallNeededError, clearScanDraft, errorPresentation, getScanDraft, isPreviewMode, runScan } from "../lib/scan";
import { requestFailedScanRetry, submitScanDraft } from "../lib/scan-submit";
import { scanPhotoSources } from "../lib/scan-photos";
import { useShotMode } from "../lib/shot";
import { tapSuccess } from "../lib/haptics";
import { color, fontFamily, radius } from "../lib/theme";

const STEPS = ["Centering", "Corners", "Edges", "Surface"] as const;

export default function GradingScreen() {
  const router = useRouter();
  const shot = useShotMode();
  const draft = getScanDraft();
  const photos = scanPhotoSources(
    { frontUri: draft?.frontUri, backUri: draft?.backUri, shot },
    { front: SAMPLE_CARD, back: SAMPLE_CARD_BACK },
  );
  const [step, setStep] = useState(shot ? 2 : 0);
  const [error, setError] = useState<{ message: string; debug: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scanY = useSharedValue(0);

  function goBack() {
    abortRef.current?.abort();
    setError(null);
    router.replace(GRADING_CANCEL_HREF);
  }

  useEffect(() => {
    scanY.value = withRepeat(
      withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.quad) }),
      -1,
      true,
    );
  }, [scanY]);

  const lineStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: scanY.value * 210 }],
  }));

  useEffect(() => {
    if (shot) return;
    const timers = STEPS.map((_, i) =>
      setTimeout(() => setStep(i), i * 700),
    );
    return () => timers.forEach(clearTimeout);
  }, [shot]);

  useEffect(() => {
    if (shot) return;
    let cancelled = false;
    const controller = new AbortController();
    abortRef.current = controller;
    const draft = getScanDraft();
    const started = Date.now();
    void (async () => {
      try {
        if (!draft?.frontUri) {
          router.replace("/scan");
          return;
        }
        const result = await submitScanDraft(draft, { run: runScan });
        const wait = Math.max(0, 2800 - (Date.now() - started));
        await new Promise((r) => setTimeout(r, wait));
        if (cancelled || shouldDropInFlightScan(controller.signal)) return;
        try {
          await tapSuccess();
        } catch {
          /* haptic is optional */
        }
        if (!result?.id) {
          throw new Error("missing scan id after success");
        }
        try {
          router.replace(`/result/${result.id}`);
          clearScanDraft();
        } catch (navErr) {
          throw navErr instanceof Error ? navErr : new Error("navigation failed after success");
        }
      } catch (err) {
        if (cancelled || shouldDropInFlightScan(controller.signal)) return;
        if (err instanceof PaywallNeededError) {
          router.replace("/paywall");
          return;
        }
        setError(errorPresentation(err));
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [router, shot]);

  return (
    <Screen>
      <Aurora variant="result" />
      <View style={styles.wrap}>
        <Text style={styles.kicker}>{isPreviewMode() || shot ? "Preview mode" : "Grading"}</Text>
        <Text style={styles.title}>Reading the card</Text>
        <View style={styles.stage}>
          {photos.front ? (
            <Image source={photos.front} style={styles.card} resizeMode="cover" />
          ) : (
            <View style={styles.card} />
          )}
          {photos.back ? (
            <Image source={photos.back} style={styles.backThumb} resizeMode="cover" />
          ) : null}
          <Animated.View style={[styles.line, lineStyle]} />
        </View>
        <View style={styles.steps}>
          {STEPS.map((name, i) => {
            const active = i === step;
            const done = i < step;
            return (
              <View key={name} style={[styles.step, active && styles.stepOn]}>
                <View style={[styles.pip, done && styles.pipDone, active && styles.pipOn]} />
                <Text style={[styles.stepText, (active || done) && styles.stepTextOn]}>{name}</Text>
              </View>
            );
          })}
        </View>
        {isPreviewMode() || shot ? (
          <PreviewChip>Preview mode: sample grade, not a real AI grade</PreviewChip>
        ) : null}
        {error ? (
          <ErrorCard
            message={error.message}
            debug={error.debug}
            onRetry={() => {
              setError(null);
              requestFailedScanRetry();
              router.replace("/grading");
            }}
            onBack={goBack}
          />
        ) : (
          <Button label="Back" variant="ghost" onPress={goBack} />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, gap: 16, justifyContent: "center" },
  kicker: {
    color: color.accent,
    fontFamily,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.5,
    textTransform: "uppercase",
  },
  title: { color: color.text, fontFamily, fontSize: 28, fontWeight: "700", letterSpacing: -0.6 },
  stage: {
    height: 240,
    borderRadius: radius.xl,
    overflow: "hidden",
    backgroundColor: color.bgCard,
    borderWidth: 1,
    borderColor: color.border,
  },
  card: { width: "100%", height: "100%", opacity: 0.85 },
  backThumb: {
    position: "absolute",
    right: 12,
    bottom: 12,
    width: 64,
    height: 90,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
  },
  line: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: color.accent,
    shadowColor: color.accent,
    shadowOpacity: 0.9,
    shadowRadius: 8,
  },
  steps: { gap: 10, marginTop: 8 },
  step: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4 },
  stepOn: {},
  pip: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.borderStrong },
  pipOn: { backgroundColor: color.accent, transform: [{ scale: 1.3 }] },
  pipDone: { backgroundColor: color.success },
  stepText: { color: color.textTertiary, fontFamily, fontSize: 18, fontWeight: "600" },
  stepTextOn: { color: color.text },
});
