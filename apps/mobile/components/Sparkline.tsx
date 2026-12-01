import { useId } from "react";
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { color } from "../lib/theme";

export function Sparkline({
  data,
  width,
  height = 78,
  stroke = color.mint,
}: {
  data: number[];
  width: number;
  height?: number;
  stroke?: string;
}) {
  const rawId = useId();
  const gid = `nv-spark-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  if (data.length < 2) {
    const mid = height / 2;
    return (
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <Path
          d={`M0 ${mid} H${width}`}
          fill="none"
          stroke={color.stroke}
          strokeWidth={1.5}
          strokeDasharray="4 6"
        />
      </Svg>
    );
  }
  const max = Math.max(...data);
  const min = Math.min(...data);
  const span = Math.max(1, max - min);
  const padY = 8;
  const coords = data.map((v, i) => {
    const x = (i / (data.length - 1)) * width;
    const y = height - padY - ((v - min) / span) * (height - padY * 2);
    return [x, y] as const;
  });
  const line = coords
    .map((c, i) => `${i === 0 ? "M" : "L"}${c[0].toFixed(1)} ${c[1].toFixed(1)}`)
    .join(" ");
  const last = coords[coords.length - 1]!;
  const area = `${line} L${width} ${height} L0 ${height} Z`;

  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <Defs>
        <LinearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={stroke} stopOpacity={0.28} />
          <Stop offset="1" stopColor={stroke} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Path d={area} fill={`url(#${gid})`} />
      <Path d={line} fill="none" stroke={stroke} strokeWidth={2.5} opacity={0.35} />
      <Path d={line} fill="none" stroke={stroke} strokeWidth={2} />
      <Circle cx={last[0]} cy={last[1]} r={9} fill={stroke} opacity={0.2} />
      <Circle cx={last[0]} cy={last[1]} r={4.5} fill={stroke} />
    </Svg>
  );
}
