import { SAMPLE_PRICES_LABEL, VAULT_UNDO_WINDOW_MS, type GraderId, type VaultItem, type VaultSortField } from "@tencheck/shared";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { BackRow, Banner, Button, Screen } from "../components/ui";
import { formatMoney } from "../lib/ids";
import { getVaultService } from "../lib/vault/client";
import { shareVaultJson } from "../lib/vault/share";
import { color, fontFamily, radius, type } from "../lib/theme";

const SORTS: { field: VaultSortField; label: string }[] = [
  { field: "date", label: "Date" },
  { field: "value", label: "Value" },
  { field: "grade", label: "Grade" },
];

const GRADERS: Array<GraderId | "all"> = ["all", "PSA", "CGC", "SGC"];

export default function VaultScreen() {
  const [items, setItems] = useState<VaultItem[]>([]);
  const [total, setTotal] = useState(0);
  const [history, setHistory] = useState<string>("");
  const [sort, setSort] = useState<VaultSortField>("date");
  const [grader, setGrader] = useState<GraderId | "all">("all");
  const [undoId, setUndoId] = useState<string | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reload = useCallback(async () => {
    const vault = await getVaultService();
    await vault.refreshIfStale(new Date());
    const query = {
      grader: grader === "all" ? undefined : grader,
      sort: { field: sort, direction: "desc" as const },
    };
    const [list, sum, series] = await Promise.all([
      vault.list(query),
      vault.totalValue(query),
      vault.history("30d"),
    ]);
    setItems(list);
    setTotal(sum);
    setHistory(
      series.length === 0
        ? "No snapshots yet. Open the app tomorrow to start the chart."
        : series.map((p) => `${p.date}  ${formatMoney(p.total)}`).join("\n"),
    );
  }, [grader, sort]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  async function removeItem(id: string) {
    const vault = await getVaultService();
    await vault.remove(id);
    setUndoId(id);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setUndoId(null), VAULT_UNDO_WINDOW_MS);
    await reload();
  }

  async function undo() {
    if (!undoId) return;
    const vault = await getVaultService();
    await vault.restore(undoId);
    setUndoId(null);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    await reload();
  }

  async function exportJson() {
    const vault = await getVaultService();
    const result = await vault.exportVault({ includePhotos: false });
    await shareVaultJson(result.json);
  }

  return (
    <Screen padded={false}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <BackRow title="Vault" href="/" />
        <Banner>{SAMPLE_PRICES_LABEL}</Banner>
        <Text style={styles.totalLabel}>Collection</Text>
        <Text style={styles.total}>{formatMoney(total)}</Text>
        <Text style={styles.caption}>Live total. History is one snapshot per local day.</Text>

        <Text style={styles.h2}>History (30d)</Text>
        <Text style={styles.history}>{history}</Text>

        <View style={styles.row}>
          {SORTS.map((s) => (
            <Pressable key={s.field} onPress={() => setSort(s.field)} style={[styles.chip, sort === s.field && styles.chipOn]}>
              <Text style={[styles.chipText, sort === s.field && styles.chipTextOn]}>{s.label}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.row}>
          {GRADERS.map((g) => (
            <Pressable key={g} onPress={() => setGrader(g)} style={[styles.chip, grader === g && styles.chipOn]}>
              <Text style={[styles.chipText, grader === g && styles.chipTextOn]}>{g === "all" ? "All" : g}</Text>
            </Pressable>
          ))}
        </View>

        {undoId ? (
          <Pressable onPress={() => void undo()} accessibilityRole="button">
            <Banner tone="accent">Removed. Tap to undo</Banner>
          </Pressable>
        ) : null}

        {items.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>Vault is empty</Text>
            <Text style={styles.caption}>Save a scan from the result screen.</Text>
          </View>
        ) : (
          items.map((item) => (
            <View key={item.id} style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.name}>{item.card.name}</Text>
                <Text style={styles.value}>{formatMoney(item.value.amount)}</Text>
              </View>
              <Text style={styles.meta}>
                {item.card.year} · {item.card.set} · {item.grade.label}
              </Text>
              <Pressable onPress={() => void removeItem(item.id)} hitSlop={8} accessibilityRole="button">
                <Text style={styles.remove}>Remove</Text>
              </Pressable>
            </View>
          ))
        )}

        <Button label="Export JSON" variant="ghost" onPress={() => void exportJson()} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 20, paddingBottom: 40, gap: 10 },
  totalLabel: { ...type.overline, marginTop: 8 },
  total: { ...type.display, fontSize: 36, lineHeight: 40 },
  caption: { ...type.caption },
  h2: { ...type.headline, fontSize: 16, marginTop: 8 },
  history: { ...type.caption, fontFamily, color: color.textSecondary },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: color.border,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: color.bgCard,
  },
  chipOn: { borderColor: color.accent, backgroundColor: color.accentDim },
  chipText: { color: color.textSecondary, fontFamily, fontSize: 13, fontWeight: "600" },
  chipTextOn: { color: color.accent },
  empty: {
    backgroundColor: color.bgCard,
    borderRadius: radius.lg,
    padding: 20,
    borderWidth: 1,
    borderColor: color.border,
    gap: 6,
  },
  emptyTitle: { ...type.headline, fontSize: 16 },
  card: {
    backgroundColor: color.bgCard,
    borderRadius: radius.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: color.border,
    gap: 4,
  },
  cardTop: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  name: { ...type.callout, flex: 1 },
  value: { ...type.callout, color: color.accent },
  meta: { ...type.caption },
  remove: { color: color.danger, fontFamily, fontSize: 14, fontWeight: "600", marginTop: 4 },
});
