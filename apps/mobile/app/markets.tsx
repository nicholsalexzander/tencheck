import { SAMPLE_CARDS, SAMPLE_PRICES_LABEL } from "@tencheck/shared";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Aurora, Glass } from "../components/Aurora";
import { Entering } from "../components/motion";
import { TabBar } from "../components/TabBar";
import { PreviewChip, Screen } from "../components/ui";
import { useTabBarMetrics } from "../lib/insets";
import { useShotMode } from "../lib/shot";
import { formatMoney } from "../lib/ids";
import { color, fontFamily, fontMono, type } from "../lib/theme";

export default function Markets() {
  const { scrollPad } = useTabBarMetrics();
  const shot = useShotMode();
  return (
    <Screen padded={false} style={{ paddingBottom: 0 }}>
      <Aurora variant="home" />
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: scrollPad }]} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>Markets</Text>
        <PreviewChip>{SAMPLE_PRICES_LABEL}</PreviewChip>
        <Text style={styles.lede}>
          Checked-in sample prices for the preview catalog. Not a live feed.
        </Text>
        {SAMPLE_CARDS.map((card, i) => (
          <Entering key={card.id} index={i} freeze={shot}>
          <Glass style={styles.card} padded={false}>
            <View style={styles.row}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.name} numberOfLines={1}>{card.name}</Text>
                <Text style={styles.meta}>
                  {card.year} · {card.set}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={styles.raw}>{formatMoney(card.raw)}</Text>
                <Text style={styles.rawLabel}>raw</Text>
              </View>
            </View>
            <View style={styles.vals}>
              <Mini label="PSA 9" value={formatMoney(card.psa9)} />
              <Mini label="PSA 10" value={formatMoney(card.psa10)} />
              <Mini label="CGC 10" value={formatMoney(card.cgc10)} />
              <Mini label="SGC 10" value={formatMoney(card.sgc10)} />
            </View>
          </Glass>
          </Entering>
        ))}
      </ScrollView>
      <TabBar />
    </Screen>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.miniLabel}>{label}</Text>
      <Text style={styles.miniValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 20, gap: 10 },
  title: { ...type.title, marginTop: 8 },
  lede: { ...type.body },
  card: { padding: 14, gap: 10 },
  row: { flexDirection: "row", alignItems: "center" },
  name: { fontSize: 15, fontWeight: "600", color: color.text, fontFamily },
  meta: { fontSize: 12.5, color: color.muted, marginTop: 2, fontFamily },
  raw: { fontSize: 18, fontWeight: "600", color: color.mint, fontFamily },
  rawLabel: { fontSize: 11, color: color.muted, fontFamily, textAlign: "right" },
  vals: { flexDirection: "row" },
  miniLabel: { fontFamily: fontMono, fontSize: 9, letterSpacing: 0.6, textTransform: "uppercase", color: color.muted },
  miniValue: { fontSize: 13, fontWeight: "600", color: color.text, fontFamily, marginTop: 2 },
});
