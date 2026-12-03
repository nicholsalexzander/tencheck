import { DISCLAIMER, PREVIEW_GRADE_LABEL, SAMPLE_PRICES_LABEL } from "@tencheck/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Aurora, Glass } from "../../components/Aurora";
import { LoadingScreen } from "../../components/EmptyState";
import { BackRow, Disclaimer, ErrorCard, PreviewChip, Screen } from "../../components/ui";
import { DEMO_SCAN_ID, demoScan, demoScanById } from "../../lib/fixtures";
import { errorPresentation } from "../../lib/api";
import { formatMoney } from "../../lib/ids";
import { compareView, verdictTone, viewForScan } from "../../lib/result-view";
import { getScan } from "../../lib/scan";
import { useShotMode } from "../../lib/shot";
import type { ScanPayload } from "../../lib/types";
import { color, fontFamily, fontMono, type } from "../../lib/theme";

export default function CompareScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const shot = useShotMode();
  const seeded = demoScanById(String(id)) ?? (shot || id === DEMO_SCAN_ID ? demoScan("PSA") : null);
  const [data, setData] = useState<ScanPayload | null>(seeded);
  const [error, setError] = useState<{ message: string; debug: string } | null>(null);

  useEffect(() => {
    if (shot || demoScanById(String(id)) || seeded) return;
    let cancelled = false;
    void (async () => {
      try {
        const loaded = await getScan(String(id));
        if (!cancelled) setData(loaded);
      } catch (err) {
        if (!cancelled) setError(errorPresentation(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, shot, seeded]);

  const rowsState = useMemo(() => {
    if (!data) return { kind: "empty" as const };
    try {
      return { kind: "ok" as const, rows: compareView(data) };
    } catch (err) {
      return { kind: "error" as const, error: errorPresentation(err) };
    }
  }, [data]);

  const shownError = error ?? (rowsState.kind === "error" ? rowsState.error : null);
  if (shownError) {
    return (
      <Screen>
        <BackRow />
        <ErrorCard message={shownError.message} debug={shownError.debug} onRetry={() => router.replace(`/compare/${id}`)} />
      </Screen>
    );
  }
  if (!data || rowsState.kind !== "ok") {
    return <LoadingScreen label="Loading compare…" />;
  }
  const rows = rowsState.rows;
  const identity = viewForScan(data);

  return (
    <Screen padded={false}>
      <Aurora variant="result" />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <BackRow title="Compare graders" />
        <Text style={styles.lede}>
          {identity.cardName}
          {identity.hasSamplePrices && data.card?.set ? ` · ${data.card.set}` : ""}
        </Text>
        <View style={{ marginTop: 10 }}>
          <PreviewChip>{PREVIEW_GRADE_LABEL}</PreviewChip>
        </View>
        {identity.hasSamplePrices ? <Text style={styles.sample}>{SAMPLE_PRICES_LABEL}</Text> : null}

        {rows.map((row) => {
          let view;
          try {
            view = viewForScan(data, row.grader);
          } catch {
            return null;
          }
          const tone = verdictTone(row.kind);
          const fg = tone === "mint" ? color.mint : tone === "coral" ? color.coralSoft : color.violetSoft;
          return (
            <Glass key={row.grader} padded={false} style={styles.card}>
              <View style={styles.cardBody}>
                <View style={styles.cardTop}>
                  <Text style={styles.grader}>{row.displayName}</Text>
                  <View style={[styles.chip, { backgroundColor: `${fg}22` }]}>
                    <Text style={[styles.chipText, { color: fg }]}>{row.verdict.label.toUpperCase()}</Text>
                  </View>
                </View>
                <Text style={styles.range}>{view.range}</Text>
                {view.unvalidated ? <Text style={styles.unval}>unvalidated</Text> : null}
                {view.hasSamplePrices ? (
                  <View style={styles.vals}>
                    <Mini label="Raw" value={formatMoney(view.displayValues.raw)} />
                    <Mini label={view.displayValues.nineLabel} value={formatMoney(view.displayValues.nine)} />
                    <Mini label={view.displayValues.tenLabel} value={formatMoney(view.displayValues.ten)} />
                  </View>
                ) : null}
                {view.feeLine ? <Text style={styles.fee}>{view.feeLine}</Text> : null}
                <Text style={styles.net}>
                  Expected net {row.expectedNetUsd == null ? "—" : formatMoney(row.expectedNetUsd)}
                </Text>
                <Text style={styles.headline}>{row.headline}</Text>
              </View>
            </Glass>
          );
        })}
        <Disclaimer>{DISCLAIMER}</Disclaimer>
      </ScrollView>
    </Screen>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, alignItems: "center" }}>
      <Text style={styles.miniLabel}>{label}</Text>
      <Text style={styles.miniValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 20, paddingBottom: 40, gap: 10 },
  lede: { ...type.caption, textAlign: "center", marginTop: -4 },
  sample: { ...type.caption, color: color.mint },
  card: { padding: 14 },
  cardBody: { gap: 4 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  grader: { fontSize: 18, fontWeight: "600", color: color.text, fontFamily },
  chip: { height: 24, paddingHorizontal: 10, borderRadius: 8, justifyContent: "center" },
  chipText: { fontFamily: fontMono, fontSize: 11, fontWeight: "600", letterSpacing: 0.6 },
  range: { fontSize: 30, fontWeight: "600", letterSpacing: -1.2, color: color.mint, fontFamily },
  unval: {
    fontFamily: fontMono,
    fontSize: 10.5,
    letterSpacing: 0.8,
    color: color.violetSoft,
    textTransform: "uppercase",
  },
  vals: { flexDirection: "row", marginTop: 6 },
  miniLabel: { ...type.overline, fontSize: 9 },
  miniValue: { fontSize: 15, fontWeight: "600", color: color.text, fontFamily, marginTop: 2 },
  fee: { ...type.caption, marginTop: 6 },
  net: { fontSize: 14, fontWeight: "600", color: color.mint, fontFamily },
  headline: { fontSize: 13.5, lineHeight: 19, color: "#E6E9F8", fontFamily },
});
