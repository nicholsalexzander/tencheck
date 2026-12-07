import { StyleSheet } from "react-native";
import Svg, { Polygon } from "react-native-svg";
import type { CardQuad } from "../lib/card-detector/types";
import { color } from "../lib/theme";

export function CardQuadOverlay({
  quad,
  width,
  height,
  stable,
  holderSuspected,
}: {
  quad: CardQuad | null;
  width: number;
  height: number;
  stable: boolean;
  holderSuspected: boolean;
}) {
  if (!quad || width <= 0 || height <= 0) return null;
  const points = [
    quad.topLeft,
    quad.topRight,
    quad.bottomRight,
    quad.bottomLeft,
  ]
    .map((p) => `${p.x * width},${p.y * height}`)
    .join(" ");
  const stroke = holderSuspected ? color.coral : stable ? color.mint : color.violetSoft;
  const fill = holderSuspected ? "rgba(255,107,129,0.12)" : "rgba(61,245,181,0.12)";
  return (
    <Svg
      pointerEvents="none"
      width={width}
      height={height}
      style={StyleSheet.absoluteFill}
    >
      <Polygon
        points={points}
        fill={fill}
        stroke={stroke}
        strokeWidth={3}
        strokeLinejoin="round"
      />
    </Svg>
  );
}
