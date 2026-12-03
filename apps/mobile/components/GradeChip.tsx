import { StyleSheet, Text, View } from "react-native";
import { formatGradeRange } from "../lib/ids";
import { gradeTone, type GradeTone } from "../lib/result-view";
import { color, fontFamily, fontMono } from "../lib/theme";

const TONE = {
  mint: { bg: "rgba(61,245,181,0.12)", fg: color.mint, border: "rgba(61,245,181,0.35)" },
  violet: { bg: "rgba(143,124,255,0.14)", fg: color.violetSoft, border: "rgba(143,124,255,0.4)" },
  coral: { bg: "rgba(255,107,129,0.12)", fg: color.coralSoft, border: "rgba(255,107,129,0.38)" },
} as const;

export function GradeChip({
  low,
  high,
  tone,
  label,
  large: _large,
}: {
  low: number | null;
  high: number | null;
  tone?: GradeTone;
  label?: string;
  large?: boolean;
}) {
  const t = TONE[tone ?? gradeTone(low, high)];
  return (
    <View style={[styles.chip, { backgroundColor: t.bg, borderColor: t.border }]}>
      <Text style={[styles.gr, { color: t.fg }]}>GR</Text>
      <Text style={[styles.text, { color: t.fg }]}>{label ?? formatGradeRange(low, high)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    height: 28,
    paddingHorizontal: 10,
    borderRadius: 9,
    borderWidth: 1,
    alignSelf: "flex-start",
  },
  gr: {
    fontFamily: fontMono,
    fontSize: 9.5,
    letterSpacing: 0.8,
    fontWeight: "600",
    opacity: 0.8,
  },
  text: {
    fontFamily,
    fontSize: 14,
    fontWeight: "600",
    letterSpacing: -0.2,
    fontVariant: ["tabular-nums"],
  },
});
