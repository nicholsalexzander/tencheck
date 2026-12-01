import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { CARD_ASPECT, color } from "../lib/theme";

function Corner({ style }: { style: object }) {
  return <View pointerEvents="none" style={[styles.corner, style]} />;
}

export function CardFrame({
  children,
  width = 280,
  guides = "all",
}: {
  children?: ReactNode;
  width?: number;
  guides?: "all" | "corners" | "centering" | "edges" | "surface";
}) {
  const height = width / CARD_ASPECT;
  const showCorners = guides === "all" || guides === "corners";
  const showCenter = guides === "all" || guides === "centering";
  const showEdges = guides === "all" || guides === "edges";
  return (
    <View style={[styles.frame, { width, height }]}>
      {children}
      {showCorners ? (
        <>
          <Corner style={{ top: -2, left: -2, borderRightWidth: 0, borderBottomWidth: 0 }} />
          <Corner style={{ top: -2, right: -2, borderLeftWidth: 0, borderBottomWidth: 0 }} />
          <Corner style={{ bottom: -2, left: -2, borderRightWidth: 0, borderTopWidth: 0 }} />
          <Corner style={{ bottom: -2, right: -2, borderLeftWidth: 0, borderTopWidth: 0 }} />
        </>
      ) : null}
      {showCenter ? (
        <>
          <View pointerEvents="none" style={styles.vHair} />
          <View pointerEvents="none" style={styles.hHair} />
        </>
      ) : null}
      {showEdges ? (
        <>
          <View pointerEvents="none" style={[styles.edgeTick, { top: height / 2 - 8, left: 4 }]} />
          <View pointerEvents="none" style={[styles.edgeTick, { top: height / 2 - 8, right: 4 }]} />
          <View
            pointerEvents="none"
            style={[styles.edgeTickH, { left: width / 2 - 8, top: 4 }]}
          />
          <View
            pointerEvents="none"
            style={[styles.edgeTickH, { left: width / 2 - 8, bottom: 4 }]}
          />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderRadius: 16,
    overflow: "visible",
  },
  corner: {
    position: "absolute",
    width: 28,
    height: 28,
    borderColor: color.mint,
    borderWidth: 4,
    borderRadius: 8,
  },
  vHair: {
    position: "absolute",
    top: "18%",
    bottom: "18%",
    left: "50%",
    width: 1,
    marginLeft: -0.5,
    backgroundColor: "rgba(61,245,181,0.28)",
  },
  hHair: {
    position: "absolute",
    left: "14%",
    right: "14%",
    top: "50%",
    height: 1,
    marginTop: -0.5,
    backgroundColor: "rgba(61,245,181,0.28)",
  },
  edgeTick: {
    position: "absolute",
    width: 3,
    height: 16,
    borderRadius: 2,
    backgroundColor: color.mint,
    opacity: 0.85,
  },
  edgeTickH: {
    position: "absolute",
    width: 16,
    height: 3,
    borderRadius: 2,
    backgroundColor: color.mint,
    opacity: 0.85,
  },
});
