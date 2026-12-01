import {
  DISCLAIMER,
  SAMPLE_PRICES_LABEL,
  VAULT_UNDO_WINDOW_MS,
  type VaultItem,
  type VaultSortField,
} from "@tencheck/shared";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Aurora, Glass } from "../../components/Aurora";
import { EmptyState } from "../../components/EmptyState";
import { GradeChip } from "../../components/GradeChip";
import { Entering, MoneyHero, ToastEnter } from "../../components/motion";
import { Sparkline } from "../../components/Sparkline";
import { TabBar } from "../../components/TabBar";
import { useTabBarMetrics } from "../../lib/insets";
import { Button, Disclaimer, PreviewChip, Screen } from "../../components/ui";
import { artForCardName } from "../../lib/fixtures";
import { tapLight } from "../../lib/haptics";
import { formatMoney } from "../../lib/ids";
import { gradeTone } from "../../lib/result-view";
import { useShotEmpty, useShotFocus, useShotMode } from "../../lib/shot";
import { color, fontFamily, radius, space, type } from "../../lib/theme";
import {
  VAULT_GRADER_FILTERS,
  VAULT_SORTS,
  beginUndo,
  canExportVault,
  filterVault,
  hasVaultItems,
  formatHistoryDay,
  groupHistoryByWeek,
  hasSparklineSeries,
  historyDayChanges,
  isUndoActive,
  vaultTotal,
  type HistoryChange,
  type UndoState,
  type VaultGraderFilter,
} from "../../lib/vault-view";
import { demoVaultHistory, demoVaultItems } from "../../lib/vault-demo";
import { getVaultService } from "../../lib/vault/client";
import { shareVaultJson } from "../../lib/vault/share";

export default function VaultScreen() {
  const router = useRouter();
  const shot = useShotMode();
  const empty = useShotEmpty();
  const seeded = shot && !empty;
  const focus = useShotFocus();
  const { width } = useWindowDimensions();
  const sparkW = Math.max(280, width - space[20] * 2);
  const { scrollPad } = useTabBarMetrics();
  const [items, setItems] = useState<VaultItem[]>(seeded ? demoVaultItems() : []);
  const [history, setHistory] = useState(seeded ? demoVaultHistory() : []);
  const [sort, setSort] = useState<VaultSortField>("date");
  const [grader, setGrader] = useState<VaultGraderFilter>("all");
  const [undo, setUndo] = useState<UndoState | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reload = useCallback(async () => {
    if (shot && empty) {
      setItems([]);
      setHistory([]);
      return;
    }
    if (shot) {
      setItems(demoVaultItems());
      setHistory(demoVaultHistory());
      return;
    }
    const vault = await getVaultService();
    await vault.refreshIfStale(new Date());
    const [list, series] = await Promise.all([vault.list(), vault.history("30d")]);
    setItems(list);
    setHistory(series);
  }, [shot, empty]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const visible = filterVault(items, { grader, sort });
  const total = vaultTotal(items, { grader, sort });
  const chartFocus = focus === "history";
  const historyGroups = groupHistoryByWeek(historyDayChanges(history));

  async function removeItem(id: string) {
    if (shot) {
      setItems((prev) => prev.filter((i) => i.id !== id));
      const state = beginUndo(id, Date.now());
      setUndo(state);
      setConfirmId(null);
      if (undoTimer.current) clearTimeout(undoTimer.current);
      undoTimer.current = setTimeout(() => setUndo(null), VAULT_UNDO_WINDOW_MS);
      return;
    }
    const vault = await getVaultService();
    await vault.remove(id);
    const state = beginUndo(id, Date.now());
    setUndo(state);
    setConfirmId(null);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setUndo(null), VAULT_UNDO_WINDOW_MS);
    await reload();
  }

  async function undoRemove() {
    if (!undo || !isUndoActive(undo, Date.now())) return;
    if (shot) {
      setItems(demoVaultItems());
      setUndo(null);
      return;
    }
    const vault = await getVaultService();
    await vault.restore(undo.id);
    setUndo(null);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    await reload();
  }

  async function exportJson() {
    const vault = await getVaultService();
    const result = await vault.exportVault({ includePhotos: false });
    await shareVaultJson(result.json);
  }

  return (
    <Screen padded={false} style={{ paddingBottom: 0 }}>
      <Aurora variant="home" />
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: scrollPad }]} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Vault</Text>
        </View>
        <PreviewChip>{SAMPLE_PRICES_LABEL}</PreviewChip>
        <Text style={styles.totalLabel}>Collection</Text>
        <MoneyHero value={total} freeze={shot} />
        <Text style={styles.caption}>Live total. History is one snapshot per local day. Sample prices.</Text>

        {hasSparklineSeries(history) ? (
          <View style={{ marginTop: 8 }}>
            <Sparkline
              data={history.map((p) => p.total)}
              width={sparkW}
              height={chartFocus ? 148 : 78}
            />
          </View>
        ) : null}
        {chartFocus ? (
          historyGroups.length === 0 ? (
            <View style={styles.emptyBlock}>
              <EmptyState
                icon="trend"
                title="No history yet"
                body="A daily snapshot appears after you save your first card. Totals use sample prices."
                cta="Scan a card"
                onPress={() => router.push("/scan")}
              />
            </View>
          ) : (
          <View style={{ gap: 12 }}>
            {historyGroups.map((group) => (
              <View key={group.key} style={{ gap: 8 }}>
                <Text style={styles.weekLabel}>{group.label}</Text>
                <Glass padded={false} style={styles.historyCard}>
                  {group.rows.map((row, index) => (
                    <HistoryRow key={row.date} row={row} last={index === group.rows.length - 1} />
                  ))}
                </Glass>
              </View>
            ))}
            <Text style={styles.sample}>{SAMPLE_PRICES_LABEL}</Text>
            <Disclaimer>{DISCLAIMER}</Disclaimer>
          </View>
          )
        ) : (
          <>
            {hasVaultItems(items) ? (
              <>
                <View style={styles.row}>
                  {VAULT_SORTS.map((s) => (
                    <Pressable
                      key={s.field}
                      onPress={() => {
                        void tapLight();
                        setSort(s.field);
                      }}
                      style={({ pressed }) => [styles.chip, sort === s.field && styles.chipOn, pressed && { opacity: 0.75 }]}
                    >
                      <Text style={[styles.chipText, sort === s.field && styles.chipTextOn]}>{s.label}</Text>
                    </Pressable>
                  ))}
                </View>
                <View style={styles.row}>
                  {VAULT_GRADER_FILTERS.map((g) => (
                    <Pressable
                      key={g}
                      onPress={() => {
                        void tapLight();
                        setGrader(g);
                      }}
                      style={({ pressed }) => [styles.chip, grader === g && styles.chipOn, pressed && { opacity: 0.75 }]}
                    >
                      <Text style={[styles.chipText, grader === g && styles.chipTextOn]}>{g === "all" ? "All" : g}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : null}

            {undo && isUndoActive(undo, Date.now()) ? (
              <ToastEnter freeze={shot}>
                <Pressable onPress={() => void undoRemove()} accessibilityRole="button" style={styles.undo}>
                  <Text style={styles.undoText}>Removed. Tap to undo</Text>
                </Pressable>
              </ToastEnter>
            ) : null}

            {visible.length === 0 ? (
              <View style={styles.emptyBlock}>
                <EmptyState
                  icon="layers"
                  title="Nothing in the vault yet"
                  body="Save a result and it lives here with sample prices and a daily snapshot."
                  cta="Scan a card"
                  onPress={() => router.push("/scan")}
                />
              </View>
            ) : (
              visible.map((item, i) => (
                <Entering key={item.id} index={i} freeze={shot}>
                  <Pressable
                    onPress={() => router.push(`/vault/${item.id}`)}
                    onLongPress={() => setConfirmId(item.id)}
                    style={({ pressed }) => [pressed && { opacity: 0.78 }]}
                    accessibilityRole="button"
                  >
                    <Glass padded={false} style={styles.card}>
                    <Image source={artForCardName(item.card.name)} style={styles.thumb} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.name} numberOfLines={1}>{item.card.name}</Text>
                      <Text style={styles.meta} numberOfLines={1}>
                        {item.card.set} · {item.grader} · {item.grade.label}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={styles.value}>{formatMoney(item.value.amount)}</Text>
                      <GradeChip
                        low={item.grade.low}
                        high={item.grade.high}
                        tone={gradeTone(item.grade.low, item.grade.high)}
                        label={item.grade.label.replace(/^[A-Z]+ /, "")}
                      />
                    </View>
                    </Glass>
                  </Pressable>
                </Entering>
              ))
            )}

            {confirmId ? (
              <Glass style={{ padding: 16, gap: 10 }}>
                <Text style={styles.emptyTitle}>Remove this card?</Text>
                <Text style={styles.caption}>You can undo for 10 seconds.</Text>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <Button label="Cancel" variant="secondary" flex={1} onPress={() => setConfirmId(null)} />
                  <Button label="Remove" variant="danger" flex={1} onPress={() => void removeItem(confirmId)} />
                </View>
              </Glass>
            ) : null}

            {canExportVault(items) ? (
              <Button label="Export JSON" variant="secondary" onPress={() => void exportJson()} />
            ) : null}
          </>
        )}
      </ScrollView>
      <TabBar />
    </Screen>
  );
}

function HistoryRow({ row, last }: { row: HistoryChange; last: boolean }) {
  const up = (row.delta ?? 0) > 0;
  const down = (row.delta ?? 0) < 0;
  const tone = up ? color.mint : down ? color.coralSoft : color.muted;
  const money =
    row.delta === null ? "—" : row.delta > 0 ? `+${formatMoney(row.delta)}` : formatMoney(row.delta);
  const percent =
    row.pct === null ? "" : row.pct > 0 ? `+${row.pct.toFixed(1)}%` : `${row.pct.toFixed(1)}%`;
  return (
    <View style={[styles.historyRow, last && { borderBottomWidth: 0 }]}>
      <Text style={styles.historyDay}>{formatHistoryDay(row.date)}</Text>
      <Text style={styles.historyTotal}>{formatMoney(row.total)}</Text>
      <View style={styles.historyChange}>
        <Text style={[styles.historyDelta, { color: tone }]}>{money}</Text>
        {percent ? <Text style={[styles.historyPct, { color: tone }]}>{percent}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 20, gap: 10 },
  header: { minHeight: 44, justifyContent: "center", marginBottom: 8 },
  headerTitle: { color: color.text, fontFamily, fontSize: 16, fontWeight: "600", textAlign: "center" },
  totalLabel: { ...type.overline, marginTop: 8 },
  caption: { ...type.caption },
  emptyBlock: { marginTop: 10 },
  weekLabel: { ...type.overline },
  historyCard: { overflow: "hidden" },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.06)",
  },
  historyDay: { width: 72, ...type.callout },
  historyTotal: { flex: 1, ...type.callout, color: color.mint },
  historyChange: { alignItems: "flex-end", minWidth: 78 },
  historyDelta: { fontFamily, fontSize: 14, fontWeight: "600" },
  historyPct: { fontFamily, fontSize: 12, marginTop: 1 },
  sample: { ...type.caption, color: color.mint, textAlign: "center" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: color.stroke,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: color.surface,
  },
  chipOn: { borderColor: color.mint, backgroundColor: color.accentDim },
  chipText: { color: color.muted, fontFamily, fontSize: 13, fontWeight: "600" },
  chipTextOn: { color: color.mint },
  undo: {
    backgroundColor: "rgba(143,124,255,0.14)",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "rgba(143,124,255,0.3)",
  },
  undoText: { color: color.violetSoft, fontFamily, fontWeight: "600", textAlign: "center" },
  emptyTitle: { ...type.headline, fontSize: 16 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: radius.lg,
    padding: 12,
  },
  thumb: { width: 40, height: 56, borderRadius: 6, backgroundColor: color.bg2 },
  name: { ...type.callout },
  meta: { ...type.caption, marginTop: 2 },
  value: { ...type.callout, color: color.mint, marginBottom: 6 },
});
