import { PREVIEW_GRADE_LABEL, SAMPLE_PRICES_LABEL } from "@tencheck/shared";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { GradeChip } from "../components/GradeChip";
import { Aurora } from "../components/Aurora";
import { Icon } from "../components/icons";
import { ScanPips } from "../components/meters";
import { Sparkline } from "../components/Sparkline";
import { TabBar, TAB_SCROLL_PAD } from "../components/TabBar";
import { Button, CircleButton, PreviewChip, Screen } from "../components/ui";
import { artForCardName, demoRecentScans } from "../lib/fixtures";
import { tapMedium } from "../lib/haptics";
import { formatMoney, formatMoneyParts, freeScansCopy, greetingForHour } from "../lib/ids";
import { gradeTone } from "../lib/result-view";
import { getEntitlement, isPreviewMode } from "../lib/scan";
import { useShotMode } from "../lib/shot";
import { isOnboarded, loadScans } from "../lib/storage";
import type { ScanPayload } from "../lib/types";
import { demoVaultHistory, demoVaultTotal } from "../lib/vault-demo";
import { getVaultService } from "../lib/vault/client";
import { color, fontFamily, TABBAR_HEIGHT, type } from "../lib/theme";

function relativeTime(iso: string, shot: boolean): string {
  if (shot) {
    if (iso.startsWith("2026-11-28")) return "2h ago";
    if (iso.startsWith("2026-11-27")) return "Yesterday";
    return "Nov 24";
  }
  const then = new Date(iso).getTime();
  const hours = Math.max(0, Math.round((Date.now() - then) / 36e5));
  if (hours < 1) return "Just now";
  if (hours < 24) return `${hours}h ago`;
  if (hours < 48) return "Yesterday";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export default function Home() {
  const router = useRouter();
  const shot = useShotMode();
  const [scans, setScans] = useState<ScanPayload[]>(shot ? demoRecentScans() : []);
  const [remaining, setRemaining] = useState(shot ? 2 : 3);
  const [paid, setPaid] = useState(false);
  const [total, setTotal] = useState(shot ? demoVaultTotal() : 0);
  const [history, setHistory] = useState<number[]>(shot ? demoVaultHistory().map((p) => p.total) : []);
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
        const [list, entitlement, vault] = await Promise.all([
          loadScans(),
          getEntitlement(),
          getVaultService(),
        ]);
        setScans(list);
        setPaid(entitlement.paid);
        setRemaining(entitlement.paid ? Number.POSITIVE_INFINITY : entitlement.scansRemaining);
        const [sum, series] = await Promise.all([vault.totalValue(), vault.history("30d")]);
        setTotal(sum);
        setHistory(series.map((p) => p.total));
      })();
    }, [router, shot]),
  );

  const money = formatMoneyParts(total);
  const hour = shot ? 20 : new Date().getHours();
  const filled = paid ? 3 : Math.max(0, Math.min(3, Number.isFinite(remaining) ? remaining : 3));

  return (
    <Screen padded={false} style={{ paddingBottom: 0 }}>
      <Aurora variant="home" />
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.top}>
          <View style={styles.who}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>AN</Text>
            </View>
            <View>
              <Text style={styles.greet}>{greetingForHour(hour)}</Text>
              <Text style={styles.name}>Alex</Text>
            </View>
          </View>
          <View style={styles.topBtns}>
            <CircleButton icon="search" onPress={() => router.push("/vault")} />
            <CircleButton icon="bell" onPress={() => router.push("/settings")} />
          </View>
        </View>

        {preview ? (
          <View style={{ marginTop: 12 }}>
            <PreviewChip>{PREVIEW_GRADE_LABEL}</PreviewChip>
          </View>
        ) : null}

        <Text style={styles.kicker}>Scanned collection · raw value</Text>
        <Text style={styles.hero}>
          {money.whole}
          <Text style={styles.cents}>{money.cents}</Text>
        </Text>
        <View style={styles.upside}>
          <Icon name="trend" size={16} color={color.mint} strokeWidth={2.2} />
          <Text style={styles.upsideText}>Sample prices, not live market data</Text>
        </View>

        <Sparkline data={history.length ? history : [960, 1000, 1040, 1100, 1180, total || 1284]} width={353} />

        <Pressable
          onPress={() => router.push("/paywall")}
          style={styles.scans}
          accessibilityRole="button"
        >
          <View style={{ flex: 1 }}>
            <View style={styles.scansRow}>
              <Text style={styles.scansLabel}>{freeScansCopy(remaining, paid)}</Text>
              <Text style={styles.goPro}>Go Pro</Text>
            </View>
            <ScanPips filled={filled} />
          </View>
        </Pressable>

        <Button
          label="Scan a card"
          icon="camera"
          onPress={() => {
            void tapMedium();
            if (!paid && remaining <= 0) router.push("/paywall");
            else router.push("/scan");
          }}
        />

        <View style={styles.sectionHead}>
          <Text style={styles.section}>Recent scans</Text>
          <Pressable onPress={() => router.push("/vault")}>
            <Text style={styles.seeAll}>See all</Text>
          </Pressable>
        </View>

        {scans.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No scans yet</Text>
            <Text style={styles.lede}>Your last pre-grades land here with the predicted range.</Text>
          </View>
        ) : (
          scans.slice(0, 6).map((scan) => (
            <Pressable
              key={scan.id}
              onPress={() => router.push(`/result/${scan.id}`)}
              style={styles.rowitem}
              accessibilityRole="button"
            >
              <Image
                source={scan.front_uri ? { uri: scan.front_uri } : artForCardName(scan.card.cardName)}
                style={styles.thumb}
                resizeMode="cover"
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.cardName}>{scan.card.cardName}</Text>
                <Text style={styles.meta}>
                  {scan.card.set} · {relativeTime(scan.created_at, shot)}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <GradeChip
                  low={scan.grade.low}
                  high={scan.grade.high}
                  tone={gradeTone(scan.grade.low, scan.grade.high)}
                />
                <Text style={styles.raw}>{formatMoney(scan.card.raw)} raw</Text>
              </View>
            </Pressable>
          ))
        )}

        <Text style={styles.sample}>{SAMPLE_PRICES_LABEL}</Text>
      </ScrollView>
      <TabBar />
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 20, paddingBottom: TAB_SCROLL_PAD + 12, gap: 0 },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", height: 44 },
  who: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: color.violet,
    // mint-violet as in the Nightvault mockup
    borderWidth: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: color.bg, fontFamily, fontWeight: "700", fontSize: 13 },
  greet: { fontSize: 12, color: color.muted, fontFamily },
  name: { fontSize: 15, fontWeight: "600", color: color.text, fontFamily },
  topBtns: { flexDirection: "row", gap: 8 },
  kicker: { marginTop: 20, fontSize: 13, color: color.muted, fontFamily },
  hero: { ...type.display, marginTop: 4 },
  cents: { color: color.muted, fontSize: 30, letterSpacing: -1 },
  upside: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6, marginBottom: 8 },
  upsideText: { color: color.mint, fontSize: 14, fontWeight: "500", fontFamily },
  scans: {
    marginTop: 14,
    padding: 14,
    paddingHorizontal: 16,
    borderRadius: 18,
    backgroundColor: color.glassFill,
    borderWidth: 1,
    borderColor: color.stroke,
    marginBottom: 12,
  },
  scansRow: { flexDirection: "row", justifyContent: "space-between" },
  scansLabel: { fontSize: 14, fontWeight: "600", color: color.text, fontFamily },
  goPro: { fontSize: 13, color: color.mint, fontWeight: "600", fontFamily },
  sectionHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 22,
    marginBottom: 2,
  },
  section: { fontSize: 17, fontWeight: "600", letterSpacing: -0.3, color: color.text, fontFamily },
  seeAll: { fontSize: 13, color: color.muted, fontFamily },
  rowitem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    height: 66,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.06)",
  },
  thumb: { width: 36, height: 50, borderRadius: 6, backgroundColor: color.bg2 },
  cardName: { fontSize: 15, fontWeight: "600", color: color.text, fontFamily },
  meta: { fontSize: 12.5, color: color.muted, marginTop: 2, fontFamily },
  raw: { fontSize: 12.5, color: color.muted, marginTop: 4, fontFamily },
  empty: {
    backgroundColor: color.surface,
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
    borderColor: color.stroke,
    gap: 8,
    marginTop: 8,
  },
  emptyTitle: { ...type.headline, fontSize: 16 },
  lede: { ...type.body },
  sample: { ...type.caption, color: color.mint, marginTop: 16, textAlign: "center" },
  disclaimer: { ...type.caption, color: color.faint, textAlign: "center", marginTop: 6 },
});

void TABBAR_HEIGHT;
