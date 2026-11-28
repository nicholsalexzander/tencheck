import { StyleSheet, Text, View } from "react-native";
import { color, fontFamily, radius } from "../lib/theme";

export function ConfidenceMeter({ value }: { value: number }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.head}>
        <Text style={styles.label}>Confidence</Text>
        <Text style={styles.pct}>{pct}%</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${pct}%` }]} />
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
        <View style={[styles.fill, { width: `${pct}%` }]} />
      </View>
      {evidence ? <Text style={styles.hint}>{evidence}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  label: { color: color.textSecondary, fontFamily, fontSize: 13, fontWeight: "600" },
  pct: { color: color.accent, fontFamily, fontSize: 15, fontWeight: "700" },
  track: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: color.bgMuted,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    backgroundColor: color.accent,
    borderRadius: radius.pill,
  },
  hint: { color: color.textTertiary, fontFamily, fontSize: 12, lineHeight: 16 },
  sub: { gap: 4, marginBottom: 6 },
  subName: {
    color: color.text,
    fontFamily,
    fontSize: 15,
    fontWeight: "600",
    textTransform: "capitalize",
  },
  subScore: { color: color.text, fontFamily, fontSize: 16, fontWeight: "700" },
});
