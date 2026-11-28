import { DISCLAIMER, PREVIEW_GRADE_LABEL } from "@tencheck/shared";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { GradeChip } from "../components/GradeChip";
import { Banner, Button, Screen } from "../components/ui";
import { artForCardName, demoRecentScans } from "../lib/fixtures";
import { tapMedium } from "../lib/haptics";
import { remainingLabel } from "../lib/ids";
import { getEntitlement, isPreviewMode } from "../lib/scan";
import { useShotMode } from "../lib/shot";
import { isOnboarded, loadScans } from "../lib/storage";
import type { ScanPayload } from "../lib/types";
import { color, fontFamily, radius, type } from "../lib/theme";

export default function Home() {
  const router = useRouter();
  const shot = useShotMode();
  const [scans, setScans] = useState<ScanPayload[]>(shot ? demoRecentScans() : []);
  const [remaining, setRemaining] = useState(shot ? 2 : 3);
  const [paid, setPaid] = useState(false);
  const preview = shot || isPreviewMode();

  useFocusEffect(
    useCallback(() => {
      if (shot) return;
      void (async () => {
        const onboarded = await isOnboarded();
        if (!onboarded) {
          router.replace("/onboarding");
          return;
        }
        const [list, entitlement] = await Promise.all([loadScans(), getEntitlement()]);
        setScans(list);
        setPaid(entitlement.paid);
        setRemaining(entitlement.paid ? Number.POSITIVE_INFINITY : entitlement.scansRemaining);
      })();
    }, [router, shot]),
  );

  return (
    <Screen padded={false}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.top}>
          <Text style={styles.wordmark}>TenCheck</Text>
          <View style={styles.topLinks}>
            <Pressable onPress={() => router.push("/vault")} hitSlop={10} accessibilityRole="button">
              <Text style={styles.settings}>Vault</Text>
            </Pressable>
            <Pressable onPress={() => router.push("/settings")} hitSlop={10} accessibilityRole="button">
              <Text style={styles.settings}>Settings</Text>
            </Pressable>
          </View>
        </View>

        <Animated.View entering={FadeIn.duration(400)} style={styles.hero}>
          <Text style={styles.kicker}>{remainingLabel(remaining, paid)}</Text>
          <Text style={styles.title}>Pre-grade{"\n"}before you ship.</Text>
          <Text style={styles.lede}>
            Front and back photos in, predicted range, sample values, and a submit call after PSA fees.
          </Text>
          {preview ? <Banner>{PREVIEW_GRADE_LABEL}</Banner> : null}
          <Button
            label="Scan a card"
            onPress={() => {
              void tapMedium();
              if (!paid && remaining <= 0) router.push("/paywall");
              else router.push("/scan");
            }}
          />
        </Animated.View>

        <View style={styles.sectionHead}>
          <Text style={styles.section}>Recent scans</Text>
        </View>
        {scans.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No scans yet</Text>
            <Text style={styles.lede}>Your last pre-grades will land here as thumbnails with the predicted range.</Text>
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {scans.map((scan) => (
              <Pressable
                key={scan.id}
                onPress={() => router.push(`/result/${scan.id}`)}
                style={styles.thumb}
                accessibilityRole="button"
              >
                <Image
                  source={scan.front_uri ? { uri: scan.front_uri } : artForCardName(scan.card.cardName)}
                  style={styles.thumbImg}
                  resizeMode="cover"
                />
                <View style={styles.thumbMeta}>
                  <GradeChip low={scan.grade.low} high={scan.grade.high} />
                  <Text numberOfLines={1} style={styles.thumbName}>
                    {scan.card.cardName}
                  </Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        )}

        <Text style={styles.disclaimer}>{DISCLAIMER}</Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 20, paddingBottom: 40, gap: 18 },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  topLinks: { flexDirection: "row", gap: 16 },
  wordmark: { ...type.headline, fontSize: 22, letterSpacing: -0.4 },
  settings: { color: color.accent, fontFamily, fontSize: 15, fontWeight: "600" },
  hero: { gap: 12, marginTop: 12 },
  kicker: { ...type.overline },
  title: { ...type.display, fontSize: 40, lineHeight: 44 },
  lede: { ...type.body, fontSize: 16, lineHeight: 23 },
  sectionHead: { marginTop: 8 },
  section: { ...type.headline, fontSize: 18 },
  row: { gap: 12, paddingRight: 8 },
  thumb: {
    width: 148,
    backgroundColor: color.bgCard,
    borderRadius: radius.lg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: color.border,
  },
  thumbImg: { width: "100%", height: 196, backgroundColor: color.bgMuted },
  thumbMeta: { padding: 10, gap: 8 },
  thumbName: { color: color.text, fontFamily, fontSize: 13, fontWeight: "600" },
  empty: {
    backgroundColor: color.bgCard,
    borderRadius: radius.lg,
    padding: 20,
    borderWidth: 1,
    borderColor: color.border,
    gap: 8,
  },
  emptyTitle: { ...type.headline, fontSize: 16 },
  disclaimer: { ...type.caption, color: color.textTertiary, marginTop: 12 },
});
