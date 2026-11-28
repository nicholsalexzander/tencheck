import { StyleSheet, Text, View } from "react-native";
import { formatGradeRange } from "../lib/ids";
import { color, fontFamily, radius } from "../lib/theme";

export function GradeChip({ low, high, large }: { low: number; high: number; large?: boolean }) {
  return (
    <View style={[styles.chip, large && styles.large]}>
      <Text style={[styles.text, large && styles.textLarge]}>{formatGradeRange(low, high)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    backgroundColor: color.accentDim,
    borderColor: color.accent,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    alignSelf: "flex-start",
  },
  large: { paddingHorizontal: 14, paddingVertical: 6 },
  text: {
    color: color.accent,
    fontFamily,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  textLarge: { fontSize: 14 },
});
