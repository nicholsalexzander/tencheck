import { StyleSheet, Text, View } from "react-native";
import type { VerdictMath } from "@tencheck/shared";
import { verdictTone } from "../lib/result-view";
import { color, fontFamily, fontMono, radius } from "../lib/theme";
import { formatMoney } from "../lib/ids";

export function VerdictBanner({ verdict, compact }: { verdict: VerdictMath; compact?: boolean }) {
  const tone = verdictTone(verdict.kind);
  const chip =
    tone === "mint"
      ? { bg: "rgba(61,245,181,0.14)", fg: color.mint }
      : tone === "coral"
        ? { bg: "rgba(255,107,129,0.14)", fg: color.coralSoft }
        : { bg: "rgba(143,124,255,0.16)", fg: "#C9BFFF" };
  const expected = verdict.expectedNetUsd;
  const expectedLabel =
    expected == null
      ? verdict.kind === "cannot_grade"
        ? "No grade"
        : "Retake"
      : Math.abs(expected) < 5
        ? "≈ break-even"
        : `≈ ${expected >= 0 ? "+" : ""}${formatMoney(expected)} expected`;

  return (
    <View style={styles.wrap}>
      <View style={styles.top}>
        <View style={[styles.chip, { backgroundColor: chip.bg }]}>
          <View style={[styles.diamond, { backgroundColor: chip.fg }]} />
          <Text style={[styles.chipText, { color: chip.fg }]}>{verdict.label.toUpperCase()}</Text>
        </View>
        <Text style={styles.expected}>{expectedLabel}</Text>
      </View>
      {compact ? (
        verdict.reason ? <Text style={styles.headline}>{verdict.reason}</Text> : null
      ) : (
        <>
          <Text style={styles.headline}>{verdict.headline}.</Text>
          {verdict.reason ? <Text style={styles.range}>{verdict.reason}</Text> : null}
          {verdict.rangeNote ? <Text style={styles.range}>{verdict.rangeNote}</Text> : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    padding: 14,
    paddingHorizontal: 16,
    borderRadius: radius.lg,
    backgroundColor: "rgba(143,124,255,0.10)",
    borderWidth: 1,
    borderColor: "rgba(143,124,255,0.3)",
    gap: 8,
  },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    height: 26,
    paddingHorizontal: 11,
    borderRadius: 8,
  },
  diamond: { width: 7, height: 7, borderRadius: 2, transform: [{ rotate: "45deg" }] },
  chipText: {
    fontFamily: fontMono,
    fontSize: 11,
    letterSpacing: 0.8,
    fontWeight: "600",
  },
  expected: { fontSize: 13, color: "#C9BFFF", fontWeight: "600", fontFamily },
  headline: { fontSize: 14, lineHeight: 20, color: "#E6E9F8", fontFamily },
  range: { fontSize: 14, lineHeight: 20, color: "#E6E9F8", fontFamily },
});
