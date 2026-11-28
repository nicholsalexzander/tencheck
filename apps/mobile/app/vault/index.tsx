import {
  DISCLAIMER,
  SAMPLE_PRICES_LABEL,
  VAULT_UNDO_WINDOW_MS,
  type VaultItem,
  type VaultSortField,
} from "@tencheck/shared";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Aurora, Glass } from "../../components/Aurora";
import { GradeChip } from "../../components/GradeChip";
import { Sparkline } from "../../components/Sparkline";
import { TabBar, TAB_SCROLL_PAD } from "../../components/TabBar";
import { BackRow, Button, Disclaimer, PreviewChip, Screen } from "../../components/ui";
import { artForCardName } from "../../lib/fixtures";
import { formatMoney, formatMoneyParts } from "../../lib/ids";
import { gradeTone } from "../../lib/result-view";
import { useShotFocus, useShotMode } from "../../lib/shot";
import { color, fontFamily, radius, type } from "../../lib/theme";
import {
  VAULT_GRADER_FILTERS,
  VAULT_SORTS,
  beginUndo,
  filterVault,
  formatHistoryDay,
  groupHistoryByWeek,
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
  const focus = useShotFocus();
  const [items, setItems] = useState<VaultItem[]>(shot ? demoVaultItems() : []);
  const [history, setHistory] = useState(shot ? demoVaultHistory() : []);
  const [sort, setSort] = useState<VaultSortField>("date");
  const [grader, setGrader] = useState<VaultGraderFilter>("all");
  const [undo, setUndo] = useState<UndoState | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reload = useCallback(async () => {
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
  }, [shot]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const visible = filterVault(items, { grader, sort });
  const total = shot ? vaultTotal(demoVaultItems(), { grader, sort }) : vaultTotal(items, { grader, sort });
  const money = formatMoneyParts(total);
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
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <BackRow title="Vault" href="/" />
        <PreviewChip>{SAMPLE_PRICES_LABEL}</PreviewChip>
        <Text style={styles.totalLabel}>Collection</Text>
        <Text style={styles.total}>
          {money.whole}
          <Text style={styles.cents}>{money.cents}</Text>
        </Text>
        <Text style={styles.caption}>Live total. History is one snapshot per local day. Sample prices.</Text>

        <View style={{ marginTop: 8 }}>
          <Sparkline
            data={history.map((p) => p.total)}
            width={353}
            height={chartFocus ? 148 : 78}
          />
        </View>
        {chartFocus ? (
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
        ) : (
          <>
            <View style={styles.row}>
              {VAULT_SORTS.map((s) => (
                <Pressable key={s.field} onPress={() => setSort(s.field)} style={[styles.chip, sort === s.field && styles.chipOn]}>
                  <Text style={[styles.chipText, sort === s.field && styles.chipTextOn]}>{s.label}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.row}>
              {VAULT_GRADER_FILTERS.map((g) => (
                <Pressable key={g} onPress={() => setGrader(g)} style={[styles.chip, grader === g && styles.chipOn]}>
                  <Text style={[styles.chipText, grader === g && styles.chipTextOn]}>{g === "all" ? "All" : g}</Text>
                </Pressable>
              ))}
            </View>

            {undo && isUndoActive(undo, Date.now()) ? (
              <Pressable onPress={() => void undoRemove()} accessibilityRole="button" style={styles.undo}>
                <Text style={styles.undoText}>Removed. Tap to undo</Text>
              </Pressable>
            ) : null}

            {visible.length === 0 ? (
              <Glass style={styles.empty}>
                <Text style={styles.emptyTitle}>Vault is empty</Text>
                <Text style={styles.caption}>Save a scan from the result screen.</Text>
              </Glass>
            ) : (
              visible.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => router.push(`/vault/${item.id}`)}
                  onLongPress={() => setConfirmId(item.id)}
                  style={styles.card}
                  accessibilityRole="button"
                >
                  <Image source={artForCardName(item.card.name)} style={styles.thumb} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{item.card.name}</Text>
                    <Text style={styles.meta}>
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
                </Pressable>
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

            <Button label="Export JSON" variant="secondary" onPress={() => void exportJson()} />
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
  scroll: { paddingHorizontal: 20, paddingBottom: TAB_SCROLL_PAD + 24, gap: 10 },
  totalLabel: { ...type.overline, marginTop: 8 },
  total: { ...type.display },
  cents: { color: color.muted, fontSize: 30, letterSpacing: -1 },
  caption: { ...type.caption },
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
  empty: { padding: 20, gap: 6 },
  emptyTitle: { ...type.headline, fontSize: 16 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: color.surface,
    borderRadius: radius.lg,
    padding: 12,
    borderWidth: 1,
    borderColor: color.stroke,
  },
  thumb: { width: 40, height: 56, borderRadius: 6, backgroundColor: color.bg2 },
  name: { ...type.callout },
  meta: { ...type.caption, marginTop: 2 },
  value: { ...type.callout, color: color.mint, marginBottom: 6 },
});
