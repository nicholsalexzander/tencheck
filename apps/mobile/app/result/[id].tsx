import { DISCLAIMER, PREVIEW_GRADE_LABEL, SAMPLE_PRICES_LABEL, type GraderId } from "@tencheck/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Image, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { Aurora, Glass } from "../../components/Aurora";
import { LoadingScreen } from "../../components/EmptyState";
import { ConfidenceMeter, SubgradeBar } from "../../components/meters";
import { Reveal } from "../../components/motion";
import { GraderPicker } from "../../components/GraderPicker";
import { BackRow, Button, Disclaimer, ErrorCard, PreviewChip, Screen, TextLink } from "../../components/ui";
import { VerdictBanner } from "../../components/VerdictBanner";
import { DEMO_SCAN_ID, SAMPLE_CARD, SAMPLE_CARD_BACK, demoScan, demoScanById } from "../../lib/fixtures";
import { scanPhotoSources } from "../../lib/scan-photos";
import { errorPresentation } from "../../lib/api";
import { tapSuccess } from "../../lib/haptics";
import { formatMoney } from "../../lib/ids";
import { shareResultMessage, viewForScan } from "../../lib/result-view";
import { getScan, isPreviewMode, markShared } from "../../lib/scan";
import { findVaultItemForScan, saveScanToVault } from "../../lib/vault/client";
import { useShotGrader, useShotMode } from "../../lib/shot";
import type { ScanPayload } from "../../lib/types";
import { useNightvaultInsets } from "../../lib/insets";
import { color, fontFamily, fontMono, type } from "../../lib/theme";

const ATTRS = ["centering", "corners", "edges", "surface"] as const;

export default function ResultScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const shot = useShotMode();
  const shotGrader = useShotGrader();
  const insets = useNightvaultInsets();
  const seeded = demoScanById(String(id)) ?? (shot || id === DEMO_SCAN_ID ? demoScan(shotGrader ?? "PSA") : null);
  const [data, setData] = useState<ScanPayload | null>(seeded);
  const [error, setError] = useState<{ message: string; debug: string } | null>(null);
  const [vaultState, setVaultState] = useState<"idle" | "saving" | "saved">("idle");
  const [override, setOverride] = useState<GraderId | null>(shotGrader);
  const stickyPad = insets.bottom + 10;

  useEffect(() => {
    if (shot || demoScanById(String(id))) return;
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
        if (!cancelled) setError(errorPresentation(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, shot]);

  const viewState = useMemo(() => {
    if (!data) return { kind: "empty" as const };
    try {
      return { kind: "ok" as const, view: viewForScan(data, override ?? undefined) };
    } catch (err) {
      return { kind: "error" as const, error: errorPresentation(err) };
    }
  }, [data, override]);

  const shownError = error ?? (viewState.kind === "error" ? viewState.error : null);
  if (shownError) {
    return (
      <Screen>
        <BackRow />
        <ErrorCard message={shownError.message} debug={shownError.debug} onRetry={() => router.replace(`/result/${id}`)} />
      </Screen>
    );
  }

  if (!data || viewState.kind !== "ok") {
    return <LoadingScreen label="Loading result…" />;
  }
  const view = viewState.view;

  const scan = data;
  const shown = view;
  const preview = scan.preview || isPreviewMode() || shot;
  const sub = scan.estimate?.subgrades;
  const subOk = Boolean(
    sub && ATTRS.every((name) => typeof sub[name]?.score === "number"),
  );
  const photos = scanPhotoSources(
    {
      frontUri: scan.front_uri,
      backUri: scan.back_uri,
      shot,
      demo: Boolean(demoScanById(String(id))),
    },
    { front: SAMPLE_CARD, back: SAMPLE_CARD_BACK },
  );

  async function share() {
    await markShared(scan.id);
    const message = shareResultMessage(shown, shown.cardName);
    await Share.share({ message });
  }

  async function saveToVault() {
    if (vaultState === "saving" || vaultState === "saved") return;
    setVaultState("saving");
    try {
      await saveScanToVault({ ...scan, grader: shown.grader, verdict: shown.verdict });
      setVaultState("saved");
    } catch {
      setVaultState("idle");
    }
  }

  return (
    <Screen padded={false} style={{ paddingBottom: 0 }}>
      <Aurora variant="result" />
      <View style={styles.flex}>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          <BackRow
            href="/"
            center={
              <View style={styles.head}>
                <Text style={styles.cardName}>{shown.cardName}</Text>
                {shown.hasSamplePrices ? (
                  <Text style={styles.subhead}>
                    {scan.card?.set ?? ""} · {scan.card?.year ?? ""}
                  </Text>
                ) : null}
              </View>
            }
            trailing={
              <Text style={styles.more} onPress={() => router.push(`/compare/${scan.id}`)}>
                ···
              </Text>
            }
          />
          {preview ? (
            <View style={{ alignItems: "center", marginTop: 10 }}>
              <PreviewChip>{PREVIEW_GRADE_LABEL}</PreviewChip>
            </View>
          ) : null}

          <View style={{ marginTop: 12 }}>
            <GraderPicker
              value={shown.grader}
              onChange={(g) => setOverride(g)}
            />
          </View>

          <Glass style={styles.heroCard} padded={false}>
            <View style={styles.heroInner}>
              {photos.front ? (
                <Image source={photos.front} style={styles.heroArt} resizeMode="cover" />
              ) : (
                <View style={styles.heroArt} />
              )}
              {photos.back ? (
                <Image source={photos.back} style={styles.heroArtBack} resizeMode="cover" />
              ) : null}
              <View style={{ flex: 1 }}>
                <Text style={styles.predicted}>Predicted grade</Text>
                <Reveal freeze={shot}>
                  <Text style={styles.range}>{shown.range}</Text>
                </Reveal>
                <Text style={styles.rangeCaption}>{shown.rangeCaption}</Text>
                {shown.gradingModel ? (
                  <Text style={styles.modelNote}>
                    {shown.gradingModel}
                    {shown.backupModelNote ? ` · ${shown.backupModelNote}` : ""}
                  </Text>
                ) : null}
                {shown.confidence != null ? <ConfidenceMeter value={shown.confidence} /> : null}
              </View>
            </View>
          </Glass>

          {shown.unvalidated ? (
            <View style={styles.unvalidated}>
              <Text style={styles.unvalidatedText}>unvalidated</Text>
              <Text style={styles.unvalidatedSub}>No official {shown.grader} labeled set yet</Text>
            </View>
          ) : null}

          {shown.showAttributeTiles && subOk && sub ? (
            <View style={styles.subGrid}>
              {ATTRS.map((name) => (
                <Glass key={name} style={styles.tile} padded={false}>
                  <SubgradeBar name={name} score={sub[name].score} />
                </Glass>
              ))}
            </View>
          ) : shown.showAttributeTiles ? (
            <Glass padded={false} style={styles.scaleBox}>
              <View style={styles.scaleNotes}>
                <Text style={styles.scaleNote}>
                  {shown.verdict.kind === "cannot_grade"
                    ? "Cannot grade — no subgrades."
                    : "Retake — no subgrades."}
                </Text>
              </View>
            </Glass>
          ) : (
            <Glass padded={false} style={styles.scaleBox}>
              <View style={styles.scaleNotes}>
                {shown.scaleNotes.map((note) => (
                  <Text key={note} style={styles.scaleNote}>
                    {note}
                  </Text>
                ))}
              </View>
            </Glass>
          )}

          {shown.hasSamplePrices ? (
            <>
              <Glass padded={false} style={styles.stats}>
                <Stat label="Raw" value={formatMoney(shown.displayValues.raw)} />
                <View style={styles.statDiv} />
                <Stat label={shown.displayValues.nineLabel} value={formatMoney(shown.displayValues.nine)} mint />
                <View style={styles.statDiv} />
                <Stat label={shown.displayValues.tenLabel} value={formatMoney(shown.displayValues.ten)} />
              </Glass>
              <Text style={styles.sample}>
                {shown.feeLine ? `${SAMPLE_PRICES_LABEL} · ${shown.feeLine}` : SAMPLE_PRICES_LABEL}
              </Text>
            </>
          ) : (
            <Text style={styles.sample}>{shown.samplePricesLabel}</Text>
          )}

          <View style={{ marginTop: 8 }}>
            <VerdictBanner verdict={shown.verdict} compact />
          </View>

          <View style={styles.inlineLinks}>
            <TextLink href={`/compare/${scan.id}`} label="Compare all three" />
            <Text
              style={styles.saveLink}
              onPress={() => void saveToVault()}
            >
              {vaultState === "saved" ? "Saved to Vault" : "Save to Vault"}
            </Text>
          </View>
        </ScrollView>

        <View style={[styles.sticky, { paddingBottom: stickyPad }]}>
          <View style={styles.actions}>
            <Button label="Rescan" variant="secondary" icon="rescan" flex={1} onPress={() => router.push("/scan")} />
            <Button label="Share result" icon="share" flex={1.3} onPress={() => void share()} />
          </View>
          <Disclaimer>{scan.disclaimer || DISCLAIMER}</Disclaimer>
        </View>
      </View>
    </Screen>
  );
}

function Stat({ label, value, mint }: { label: string; value: string; mint?: boolean }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, mint && { color: color.mint }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minHeight: 0 },
  scroll: { paddingHorizontal: 20, paddingBottom: 10 },
  head: { alignItems: "center", flex: 1 },
  cardName: { fontSize: 16, fontWeight: "600", color: color.text, fontFamily },
  subhead: { fontSize: 12, color: color.muted, fontFamily, marginTop: 2 },
  more: { color: color.text, fontSize: 18, width: 40, textAlign: "center", fontFamily },
  heroCard: { marginTop: 12, borderRadius: 22, overflow: "hidden" },
  heroInner: { flexDirection: "row", alignItems: "center", gap: 18, padding: 16 },
  heroArt: {
    width: 88,
    height: 123,
    borderRadius: 10,
    transform: [{ rotate: "-3deg" }],
    backgroundColor: color.bg2,
  },
  heroArtBack: {
    width: 52,
    height: 73,
    borderRadius: 8,
    marginLeft: -18,
    backgroundColor: color.bg2,
    borderWidth: 1,
    borderColor: color.stroke,
  },
  predicted: { ...type.overline, fontSize: 10.5 },
  range: {
    fontFamily,
    fontSize: 52,
    fontWeight: "600",
    letterSpacing: -2.5,
    lineHeight: 56,
    color: color.mint,
    marginTop: 2,
  },
  rangeCaption: { ...type.caption, marginBottom: 6 },
  modelNote: { ...type.caption, color: color.faint, marginBottom: 4, fontSize: 11 },
  unvalidated: {
    marginTop: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: "rgba(143,124,255,0.12)",
    borderWidth: 1,
    borderColor: "rgba(143,124,255,0.3)",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  unvalidatedText: {
    fontFamily: fontMono,
    fontSize: 11,
    letterSpacing: 0.8,
    fontWeight: "600",
    color: color.violetSoft,
    textTransform: "uppercase",
  },
  unvalidatedSub: { fontSize: 12, color: color.muted, fontFamily, flex: 1 },
  subGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 10 },
  tile: { width: "48%", flexGrow: 1, padding: 10, borderRadius: 16 },
  scaleBox: { marginTop: 10, paddingHorizontal: 14, paddingVertical: 12 },
  scaleNotes: { gap: 4 },
  scaleNote: { fontSize: 13, color: color.muted, lineHeight: 18, fontFamily },
  stats: { flexDirection: "row", marginTop: 10, paddingVertical: 14, borderRadius: 18 },
  stat: { flex: 1, alignItems: "center", gap: 4 },
  statDiv: { width: 1, height: 34, backgroundColor: color.stroke },
  statLabel: { ...type.overline, fontSize: 10 },
  statValue: { fontSize: 20, fontWeight: "600", color: color.text, fontFamily },
  sample: { ...type.caption, color: color.mint, marginTop: 6, textAlign: "center" },
  inlineLinks: {
    marginTop: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  saveLink: { color: color.mint, fontFamily, fontSize: 13, fontWeight: "600" },
  sticky: {
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 8,
    backgroundColor: color.bg,
    borderTopWidth: 1,
    borderTopColor: color.stroke,
  },
  actions: { flexDirection: "row", gap: 10 },
});
