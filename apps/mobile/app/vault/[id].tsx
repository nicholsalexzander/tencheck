import { DISCLAIMER, SAMPLE_PRICES_LABEL, VAULT_UNDO_WINDOW_MS, type VaultItem } from "@tencheck/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Image, ScrollView, StyleSheet, Text, View } from "react-native";
import { Aurora, Glass } from "../../components/Aurora";
import { GradeChip } from "../../components/GradeChip";
import { BackRow, Button, Disclaimer, PreviewChip, Screen } from "../../components/ui";
import { artForCardName } from "../../lib/fixtures";
import { formatMoney } from "../../lib/ids";
import { gradeTone } from "../../lib/result-view";
import { useShotMode } from "../../lib/shot";
import { color, fontFamily, fontMono, type } from "../../lib/theme";
import { demoVaultItems } from "../../lib/vault-demo";
import { getVaultService } from "../../lib/vault/client";

export default function VaultDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const shot = useShotMode();
  const [item, setItem] = useState<VaultItem | null>(
    shot ? demoVaultItems().find((i) => i.id === id) ?? demoVaultItems()[0]! : null,
  );
  const [confirm, setConfirm] = useState(false);
  const [removed, setRemoved] = useState(false);

  useEffect(() => {
    if (shot) return;
    let cancelled = false;
    void (async () => {
      const vault = await getVaultService();
      const found = await vault.get(String(id));
      if (!cancelled) setItem(found && !found.deletedAt ? found : null);
    })();
    return () => {
      cancelled = true;
    };
  }, [id, shot]);

  async function remove() {
    if (!item) return;
    if (shot) {
      setRemoved(true);
      setTimeout(() => router.replace("/vault"), 400);
      return;
    }
    const vault = await getVaultService();
    await vault.remove(item.id);
    setRemoved(true);
    setTimeout(() => router.replace("/vault"), VAULT_UNDO_WINDOW_MS / 4);
  }

  if (!item) {
    return (
      <Screen>
        <BackRow href="/vault" />
        <Text style={type.body}>Card not found.</Text>
      </Screen>
    );
  }

  const date = new Date(item.scanDate).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return (
    <Screen padded={false}>
      <Aurora variant="result" />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <BackRow title="Vault card" href="/vault" />
        <PreviewChip>{SAMPLE_PRICES_LABEL}</PreviewChip>
        <View style={styles.photos}>
          <Image source={artForCardName(item.card.name)} style={styles.photo} />
          <Image source={artForCardName(item.card.name)} style={[styles.photo, styles.photoBack]} />
        </View>
        <Text style={styles.name}>{item.card.name}</Text>
        <Text style={styles.meta}>
          {item.card.set}
          {item.card.number ? ` · ${item.card.number}` : ""}
          {item.card.year ? ` · ${item.card.year}` : ""}
        </Text>
        <View style={styles.row}>
          <GradeChip
            low={item.grade.low}
            high={item.grade.high}
            tone={gradeTone(item.grade.low, item.grade.high)}
            label={item.grade.label}
          />
          <Text style={styles.grader}>{item.grader}</Text>
        </View>
        <Glass style={styles.stats} padded={false}>
          <Stat label="Value" value={formatMoney(item.value.amount)} mint />
          <View style={styles.div} />
          <Stat label="Grader" value={item.grader} />
          <View style={styles.div} />
          <Stat label="Date" value={date} />
        </Glass>
        <Text style={styles.sample}>{item.value.isSample ? SAMPLE_PRICES_LABEL : item.value.source}</Text>
        {item.grade.confidence ? (
          <Text style={styles.caption}>Confidence {Math.round(item.grade.confidence * 100)}%</Text>
        ) : null}

        {confirm ? (
          <Glass style={{ padding: 16, gap: 10, marginTop: 16 }}>
            <Text style={styles.name}>Remove from Vault?</Text>
            <Text style={styles.caption}>You can undo from the list for 10 seconds.</Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Button label="Keep" variant="secondary" flex={1} onPress={() => setConfirm(false)} />
              <Button label="Remove" variant="danger" flex={1} onPress={() => void remove()} />
            </View>
          </Glass>
        ) : (
          <View style={{ marginTop: 20 }}>
            <Button
              label={removed ? "Removed" : "Remove"}
              variant="secondary"
              onPress={() => setConfirm(true)}
            />
          </View>
        )}
        <View style={{ marginTop: 16 }}>
          <Disclaimer>{DISCLAIMER}</Disclaimer>
        </View>
      </ScrollView>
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
  scroll: { paddingHorizontal: 20, paddingBottom: 40, gap: 8 },
  photos: { flexDirection: "row", justifyContent: "center", gap: 16, marginTop: 12 },
  photo: { width: 140, height: 196, borderRadius: 14, backgroundColor: color.bg2 },
  photoBack: { opacity: 0.7, transform: [{ rotate: "6deg" }] },
  name: { ...type.title, fontSize: 24, textAlign: "center", marginTop: 8 },
  meta: { ...type.caption, textAlign: "center" },
  row: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 10, marginTop: 8 },
  grader: {
    fontFamily: fontMono,
    fontSize: 12,
    letterSpacing: 0.6,
    color: color.muted,
  },
  stats: { flexDirection: "row", marginTop: 14, paddingVertical: 14, borderRadius: 18 },
  stat: { flex: 1, alignItems: "center", gap: 4 },
  div: { width: 1, height: 34, backgroundColor: color.stroke },
  statLabel: { fontFamily: fontMono, fontSize: 10, letterSpacing: 0.8, textTransform: "uppercase", color: color.muted },
  statValue: { fontSize: 16, fontWeight: "600", color: color.text, fontFamily },
  sample: { ...type.caption, color: color.mint, textAlign: "center" },
  caption: { ...type.caption, textAlign: "center" },
});
