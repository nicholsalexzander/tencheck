import { StyleSheet, Text, View } from "react-native";
import type { VerdictMath } from "@tencheck/shared";
import { formatMoney } from "../lib/ids";
import { color, fontFamily, radius } from "../lib/theme";

export function VerdictBanner({ verdict }: { verdict: VerdictMath }) {
  const tone =
    verdict.kind === "submit" ? "success" : verdict.kind === "dont_submit" || verdict.kind === "reshoot" ? "danger" : "warn";
  const palette = {
    success: { bg: color.successDim, fg: color.success, border: color.success },
    danger: { bg: color.dangerDim, fg: color.danger, border: color.danger },
    warn: { bg: color.accentDim, fg: color.accent, border: color.accent },
  }[tone];

  const net = verdict.expectedNetUsd;
  const netLabel = `${net >= 0 ? "+" : ""}${formatMoney(net)} expected after ${verdict.fee.tier.name} ${formatMoney(verdict.fee.tier.feeUsd)}`;

  return (
    <View style={[styles.wrap, { backgroundColor: palette.bg, borderColor: palette.border }]}>
      <Text style={[styles.kicker, { color: palette.fg }]}>Verdict</Text>
      <Text style={styles.label}>{verdict.label}</Text>
      <Text style={styles.net}>{netLabel}</Text>
      <Text style={styles.reason} numberOfLines={3}>
        {verdict.reason}
      </Text>
      <Text style={styles.fee}>
        {verdict.fee.tier.name} {formatMoney(verdict.fee.tier.feeUsd)} · shipping est.{" "}
        {formatMoney(verdict.shipping.estimateUsd)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: 14,
    gap: 4,
  },
  kicker: {
    fontFamily,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.4,
    textTransform: "uppercase",
  },
  label: { color: color.text, fontFamily, fontSize: 24, fontWeight: "700", letterSpacing: -0.5 },
  net: { color: color.text, fontFamily, fontSize: 15, fontWeight: "600" },
  reason: { color: color.textSecondary, fontFamily, fontSize: 14, lineHeight: 20 },
  fee: { color: color.textTertiary, fontFamily, fontSize: 12, lineHeight: 16, marginTop: 4 },
});
