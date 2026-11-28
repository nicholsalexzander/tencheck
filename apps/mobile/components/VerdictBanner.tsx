import { StyleSheet, Text, View } from "react-native";
import type { VerdictMath } from "@tencheck/shared";
import { color, fontFamily, radius } from "../lib/theme";

export function VerdictBanner({ verdict }: { verdict: VerdictMath }) {
  const tone =
    verdict.kind === "submit" ? "success" : verdict.kind === "dont_submit" || verdict.kind === "reshoot" ? "danger" : "warn";
  const palette = {
    success: { bg: color.successDim, fg: color.success, border: color.success },
    danger: { bg: color.dangerDim, fg: color.danger, border: color.danger },
    warn: { bg: color.accentDim, fg: color.accent, border: color.accent },
  }[tone];

  return (
    <View style={[styles.wrap, { backgroundColor: palette.bg, borderColor: palette.border }]}>
      <Text style={[styles.kicker, { color: palette.fg }]}>Verdict</Text>
      <Text style={styles.label}>{verdict.label}</Text>
      <Text style={styles.headline}>{verdict.headline}</Text>
      {verdict.rangeNote ? <Text style={styles.range}>{verdict.rangeNote}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: 12,
    gap: 3,
  },
  kicker: {
    fontFamily,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.4,
    textTransform: "uppercase",
  },
  label: { color: color.text, fontFamily, fontSize: 22, fontWeight: "700", letterSpacing: -0.5 },
  headline: { color: color.text, fontFamily, fontSize: 15, fontWeight: "600", lineHeight: 21 },
  range: { color: color.textSecondary, fontFamily, fontSize: 14, lineHeight: 20 },
});
