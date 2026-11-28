import { createElement, type ReactElement } from "react";
import { Platform, View } from "react-native";

const PATHS: Record<string, string[]> = {
  home: ["M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"],
  camera: [
    "M4 8h3l1.6-2.2A2 2 0 0 1 10.2 5h3.6a2 2 0 0 1 1.6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z",
    "M12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z",
  ],
  user: ["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"],
  x: ["M6 6l12 12", "M18 6 6 18"],
  bolt: ["M13 2 4 14h7l-1 8 9-12h-7z"],
  share: ["M12 3v12", "M7.5 7.5 12 3l4.5 4.5", "M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"],
  rescan: [
    "M4 12a8 8 0 0 1 13.7-5.6L20 8.7",
    "M20 4v4.7h-4.7",
    "M20 12a8 8 0 0 1-13.7 5.6L4 15.3",
    "M4 20v-4.7h4.7",
  ],
  back: ["M15 5l-7 7 7 7"],
  check: ["M5 12.5l4.5 4.5L19 7.5"],
  info: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M12 11v5", "M12 7.5v.01"],
  more: ["M5 12h.01", "M12 12h.01", "M19 12h.01"],
  search: ["M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z", "M20 20l-4-4"],
  bell: ["M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z", "M10 20.5a2 2 0 0 0 4 0"],
  sun: [
    "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
    "M12 2v2",
    "M12 20v2",
    "M4.9 4.9l1.4 1.4",
    "M17.7 17.7l1.4 1.4",
    "M2 12h2",
    "M20 12h2",
    "M4.9 19.1l1.4-1.4",
    "M17.7 6.3l1.4-1.4",
  ],
  layers: ["M12 3l9 5-9 5-9-5z", "M3 13l9 5 9-5"],
  trend: ["M3 17l6-6 4 4 8-8", "M15 7h6v6"],
  vault: ["M12 3l9 5-9 5-9-5z", "M3 13l9 5 9-5"],
};

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 22,
  color = "#F3F6FF",
  strokeWidth = 2,
}: {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}) {
  const paths = PATHS[name] ?? PATHS.home;
  if (Platform.OS === "web") {
    return createElement(
      "svg",
      {
        width: size,
        height: size,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: color,
        strokeWidth,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { display: "flex", flexShrink: 0 },
      },
      paths.map((d, i) => createElement("path", { key: i, d })),
    ) as ReactElement;
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 5,
        borderWidth: 1.5,
        borderColor: color,
        opacity: 0.9,
      }}
    />
  );
}
