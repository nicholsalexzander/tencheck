import { DISCLAIMER, PREVIEW_GRADE_LABEL, SAMPLE_PRICES_LABEL, displayValuesFor } from "@tencheck/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ConfidenceMeter, SubgradeBar } from "../../components/meters";
import { BackRow, Banner, Button, ErrorCard, Screen, TextLink } from "../../components/ui";
import { VerdictBanner } from "../../components/VerdictBanner";
import { DEMO_SCAN_ID, demoScan } from "../../lib/fixtures";
import { errorMessage } from "../../lib/api";
import { tapSuccess } from "../../lib/haptics";
import { formatGradeRange, formatMoney } from "../../lib/ids";
import { getScan, isPreviewMode, markShared } from "../../lib/scan";
import { findVaultItemForScan, saveScanToVault } from "../../lib/vault/client";
import { useShotMode } from "../../lib/shot";
import type { ScanPayload } from "../../lib/types";
import { color, fontFamily, radius, type, WEB_SAFE_BOTTOM } from "../../lib/theme";

const ATTRS = ["centering", "corners", "edges", "surface"] as const;

export default function ResultScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const shot = useShotMode();
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<ScanPayload | null>(shot || id === DEMO_SCAN_ID ? demoScan() : null);
  const [error, setError] = useState<string | null>(null);
  const [vaultState, setVaultState] = useState<"idle" | "saving" | "saved">("idle");
  const stickyPad = Math.max(insets.bottom, Platform.OS === "web" ? WEB_SAFE_BOTTOM : 0) + 10;

  useEffect(() => {
    if (shot || id === DEMO_SCAN_ID) return;
    let cancelled = false;
    void (async () => {
      try {
        const loaded = await getScan(String(id));
        if (!cancelled) {
          setData(loaded);
          void tapSuccess();
          const existing = await findVaultItemForScan(loaded.id);
          if (existing) setVaultState("saved");
        }
      } catch (err) {
        if (!cancelled) setError(errorMessage(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, shot]);

  if (error) {
    return (
      <Screen>
        <BackRow />
        <ErrorCard message={error} onRetry={() => router.replace(`/result/${id}`)} />
      </Screen>
    );
  }

  if (!data) {
    return (
      <Screen>
        <Text style={type.body}>Loading result…</Text>
      </Screen>
    );
  }

  const scan = data;
  const preview = scan.preview || isPreviewMode() || shot;
  const range = formatGradeRange(scan.grade.low, scan.grade.high);
  const display = displayValuesFor(scan.card, scan.grader ?? "PSA");

  async function share() {
    await markShared(scan.id);
    const message = `TenCheck predicted ${range} for ${scan.card.cardName}. ${DISCLAIMER}`;
    await Share.share({ message });
  }

  async function saveToVault() {
    if (vaultState === "saving" || vaultState === "saved") return;
    setVaultState("saving");
    try {
      await saveScanToVault(scan);
      setVaultState("saved");
    } catch {
      setVaultState("idle");
    }
  }

  return (
    <Screen padded={false} style={{ paddingBottom: 0 }}>
      <View style={styles.flex}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        contentOffset={shot ? { x: 0, y: 0 } : undefined}
      >
        <BackRow href="/" />
        <Text style={styles.kicker}>
          {scan.card.year} · {scan.card.set}
        </Text>
        <Text style={styles.cardName}>{scan.card.cardName}</Text>
        {preview ? <Banner>{PREVIEW_GRADE_LABEL}</Banner> : null}

        <Animated.View entering={FadeInDown.duration(450)} style={styles.hero}>
          <Text style={styles.range}>{range}</Text>
          <Text style={styles.limit}>Limiting factor: {scan.limiting_factor.replace(/_/g, " ")}</Text>
        </Animated.View>

        <ConfidenceMeter value={scan.grade.confidence} />

        <Text style={styles.h2}>Subgrades</Text>
        <View style={styles.subGrid}>
          {ATTRS.map((name) => (
            <View key={name} style={styles.subCell}>
              <SubgradeBar name={name} score={scan.estimate.subgrades[name].score} />
            </View>
          ))}
        </View>

        <Text style={styles.h2}>Sample values</Text>
        <Text style={styles.sample}>{SAMPLE_PRICES_LABEL}</Text>
        <View style={styles.stats}>
          <Stat label="Raw" value={formatMoney(display.raw)} />
          <Stat label={display.nineLabel} value={formatMoney(display.nine)} />
          <Stat label={display.tenLabel} value={formatMoney(display.ten)} />
        </View>

        <VerdictBanner verdict={scan.verdict} />
        <TextLink href={`/feedback?scan_id=${scan.id}`} label="Send feedback on this scan" />
      </ScrollView>

      <View style={[styles.sticky, { paddingBottom: stickyPad }]}>
        <Button
          label={vaultState === "saved" ? "Saved to Vault" : "Save to Vault"}
          variant="ghost"
          disabled={vaultState !== "idle"}
          loading={vaultState === "saving"}
          onPress={() => void saveToVault()}
        />
        <View style={styles.actions}>
          <View style={{ flex: 1 }}>
            <Button label="Share" onPress={() => void share()} />
          </View>
          <View style={{ flex: 1 }}>
            <Button label="Rescan" variant="ghost" onPress={() => router.push("/scan")} />
          </View>
        </View>
        <Text style={styles.disclaimer}>{scan.disclaimer || DISCLAIMER}</Text>
      </View>
      </View>
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minHeight: 0 },
  scroll: { paddingHorizontal: 20, paddingBottom: 10, gap: 5 },
  kicker: { ...type.overline, marginTop: 2 },
  cardName: { ...type.title, fontSize: 24, lineHeight: 28 },
  hero: { gap: 2, marginTop: 0 },
  range: { ...type.display, fontSize: 40, lineHeight: 44, letterSpacing: -1.6 },
  limit: { ...type.caption, textTransform: "capitalize" },
  h2: { ...type.headline, fontSize: 16, marginTop: 2 },
  subGrid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -6 },
  subCell: { width: "50%", paddingHorizontal: 6 },
  sample: { ...type.caption, color: color.accent, marginTop: -4 },
  stats: {
    flexDirection: "row",
    backgroundColor: color.bgCard,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: color.border,
    overflow: "hidden",
  },
  stat: { flex: 1, paddingVertical: 10, paddingHorizontal: 8, alignItems: "center", gap: 2 },
  statLabel: { color: color.textTertiary, fontFamily, fontSize: 11, fontWeight: "600" },
  statValue: { color: color.text, fontFamily, fontSize: 15, fontWeight: "700" },
  sticky: {
    paddingHorizontal: 20,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: color.border,
    backgroundColor: color.bgElevated,
    gap: 6,
  },
  actions: { flexDirection: "row", gap: 10 },
  disclaimer: { ...type.caption, color: color.textSecondary, textAlign: "center" },
});
