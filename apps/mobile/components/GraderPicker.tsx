import { Pressable, StyleSheet, Text, View } from "react-native";
import { ALL_GRADERS } from "../lib/result-view";
import { tapLight } from "../lib/haptics";
import { color, fontFamily, fontMono, radius } from "../lib/theme";
import type { GraderId } from "@tencheck/shared";

export function GraderPicker({
  value,
  onChange,
  compact,
}: {
  value: GraderId;
  onChange: (grader: GraderId) => void;
  compact?: boolean;
}) {
  return (
    <View style={[styles.row, compact && { gap: 6 }]}>
      {ALL_GRADERS.map((id) => {
        const on = value === id;
        return (
          <Pressable
            key={id}
            onPress={() => {
              void tapLight();
              onChange(id);
            }}
            style={[styles.chip, on && styles.chipOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
          >
            <Text style={[styles.text, on && styles.textOn]}>{id}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 8 },
  chip: {
    flex: 1,
    height: 36,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.stroke,
    backgroundColor: color.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  chipOn: {
    borderColor: color.mint,
    backgroundColor: "rgba(61,245,181,0.10)",
  },
  text: {
    fontFamily: fontMono,
    fontSize: 12,
    letterSpacing: 0.6,
    fontWeight: "600",
    color: color.muted,
  },
  textOn: { color: color.mint },
});

void fontFamily;
