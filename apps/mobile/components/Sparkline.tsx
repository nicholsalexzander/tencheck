import { createElement, type ReactElement } from "react";
import { Platform, View } from "react-native";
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
  if (data.length < 2) {
    return <View style={{ width, height }} />;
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
  const gid = "nv-spark";

  if (Platform.OS === "web") {
    return createElement(
      "svg",
      { width, height, viewBox: `0 0 ${width} ${height}`, style: { display: "block" } },
      createElement(
        "defs",
        null,
        createElement(
          "linearGradient",
          { id: gid, x1: "0", y1: "0", x2: "0", y2: "1" },
          createElement("stop", { offset: "0", stopColor: stroke, stopOpacity: "0.28" }),
          createElement("stop", { offset: "1", stopColor: stroke, stopOpacity: "0" }),
        ),
        createElement(
          "filter",
          { id: `${gid}-glow` },
          createElement("feGaussianBlur", { stdDeviation: "3" }),
        ),
      ),
      createElement("path", { d: area, fill: `url(#${gid})` }),
      createElement("path", {
        d: line,
        fill: "none",
        stroke,
        strokeWidth: 2.5,
        filter: `url(#${gid}-glow)`,
        opacity: 0.7,
      }),
      createElement("path", { d: line, fill: "none", stroke, strokeWidth: 2 }),
      createElement("circle", { cx: last[0], cy: last[1], r: 4.5, fill: stroke }),
      createElement("circle", { cx: last[0], cy: last[1], r: 9, fill: stroke, opacity: 0.2 }),
    ) as ReactElement;
  }

  return (
    <View style={{ width, height, flexDirection: "row", alignItems: "flex-end", gap: 2 }}>
      {data.map((v, i) => (
        <View
          key={i}
          style={{
            flex: 1,
            height: Math.max(4, ((v - min) / span) * (height - 8)),
            backgroundColor: stroke,
            opacity: 0.35 + (i / data.length) * 0.5,
            borderRadius: 2,
          }}
        />
      ))}
    </View>
  );
}
