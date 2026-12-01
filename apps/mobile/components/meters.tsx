import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text, View } from "react-native";
import { color, fontFamily } from "../lib/theme";

export function ConfidenceMeter({ value }: { value: number }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.head}>
        <Text style={styles.label}>Confidence</Text>
        <Text style={styles.pct}>{pct}%</Text>
      </View>
      <View style={styles.track}>
        <LinearGradient
          colors={[color.violet, color.mint]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.fill, { width: `${pct}%` }]}
        />
      </View>
    </View>
  );
}

export function SubgradeBar({
  name,
  score,
  evidence,
}: {
  name: string;
  score: number;
  evidence?: string;
}) {
  const pct = Math.min(100, (score / 10) * 100);
  return (
    <View style={styles.sub}>
      <View style={styles.head}>
        <Text style={styles.subName}>{name}</Text>
        <Text style={styles.subScore}>{score}</Text>
      </View>
      <View style={styles.track}>
        <LinearGradient
          colors={[color.violet, color.mint]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.fill, { width: `${pct}%` }]}
        />
      </View>
      {evidence ? <Text style={styles.hint}>{evidence}</Text> : null}
    </View>
  );
}

export function ScanPips({ filled, total = 3 }: { filled: number; total?: number }) {
  return (
    <View style={styles.seg}>
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={[styles.pip, i < filled && styles.pipOn]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  label: { color: color.muted, fontFamily, fontSize: 13, fontWeight: "500" },
  pct: { color: color.text, fontFamily, fontSize: 13, fontWeight: "600" },
  track: {
    height: 6,
    borderRadius: 6,
    backgroundColor: "rgba(255,255,255,0.08)",
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: 6,
  },
  hint: { color: color.muted, fontFamily, fontSize: 11.5, lineHeight: 16, marginTop: 7 },
  sub: { gap: 0 },
  subName: {
    color: color.muted,
    fontFamily,
    fontSize: 13,
    fontWeight: "500",
    textTransform: "capitalize",
  },
  subScore: { color: color.text, fontFamily, fontSize: 17, fontWeight: "600" },
  seg: { flexDirection: "row", gap: 4, marginTop: 10 },
  pip: { flex: 1, height: 6, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.1)" },
  pipOn: {
    backgroundColor: color.mint,
    shadowColor: color.mint,
    shadowOpacity: 0.5,
    shadowRadius: 6,
  },
});
