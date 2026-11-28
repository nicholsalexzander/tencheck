import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { CARD_ASPECT, color } from "../lib/theme";

function Corner({ style }: { style: object }) {
  return <View pointerEvents="none" style={[styles.corner, style]} />;
}

export function CardFrame({
  children,
  width = 280,
}: {
  children?: ReactNode;
  width?: number;
}) {
  const height = width / CARD_ASPECT;
  return (
    <View style={[styles.frame, { width, height }]}>
      {children}
      <Corner style={{ top: -1, left: -1, borderRightWidth: 0, borderBottomWidth: 0 }} />
      <Corner style={{ top: -1, right: -1, borderLeftWidth: 0, borderBottomWidth: 0 }} />
      <Corner style={{ bottom: -1, left: -1, borderRightWidth: 0, borderTopWidth: 0 }} />
      <Corner style={{ bottom: -1, right: -1, borderLeftWidth: 0, borderTopWidth: 0 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(232, 195, 106, 0.55)",
  },
  corner: {
    position: "absolute",
    width: 28,
    height: 28,
    borderColor: color.accent,
    borderWidth: 3,
    borderRadius: 4,
  },
});
