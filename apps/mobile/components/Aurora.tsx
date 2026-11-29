import { BlurView } from "expo-blur";
import type { ReactNode } from "react";
import { Platform, StyleSheet, useWindowDimensions, View, type ViewStyle } from "react-native";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { AndroidBlurBackdrop, androidBlurMethod, useAndroidBlurTarget } from "../lib/android-blur";
import { color, radius } from "../lib/theme";

type Variant = "home" | "result" | "paywall" | "capture";

type Spot = { cx: number; cy: number; r: number; color: string; opacity: number };

const SPOTS: Record<Variant, Spot[]> = {
  home: [
    { cx: 0.85, cy: -0.02, r: 0.52, color: "#8F7CFF", opacity: 0.38 },
    { cx: -0.08, cy: 0.2, r: 0.46, color: "#3DF5B5", opacity: 0.16 },
  ],
  result: [
    { cx: 0.8, cy: 0.16, r: 0.46, color: "#3DF5B5", opacity: 0.16 },
    { cx: 0.02, cy: 0.0, r: 0.5, color: "#8F7CFF", opacity: 0.22 },
  ],
  paywall: [
    { cx: 0.5, cy: 0.16, r: 0.55, color: "#8F7CFF", opacity: 0.38 },
    { cx: 0.5, cy: 0.28, r: 0.4, color: "#3DF5B5", opacity: 0.2 },
  ],
  capture: [
    { cx: 0.82, cy: 0.12, r: 0.48, color: "#8F7CFF", opacity: 0.14 },
    { cx: 0.18, cy: 0.72, r: 0.5, color: "#2A1C18", opacity: 0.22 },
    { cx: 0.5, cy: 0.42, r: 0.42, color: "#3DF5B5", opacity: 0.06 },
  ],
};

const WEB: Record<Variant, string> = {
  home: "radial-gradient(420px 300px at 85% -40px, rgba(143,124,255,.32), transparent 70%), radial-gradient(380px 260px at -10% 120px, rgba(61,245,181,.14), transparent 70%)",
  result:
    "radial-gradient(360px 280px at 80% 120px, rgba(61,245,181,.16), transparent 70%), radial-gradient(400px 300px at 0% 0%, rgba(143,124,255,.22), transparent 70%)",
  paywall:
    "radial-gradient(420px 360px at 50% 120px, rgba(143,124,255,.38), transparent 70%), radial-gradient(300px 200px at 50% 200px, rgba(61,245,181,.2), transparent 70%)",
  capture:
    "radial-gradient(480px 360px at 82% 12%, rgba(143,124,255,.14), transparent 70%), radial-gradient(420px 320px at 18% 72%, rgba(42,28,24,.28), transparent 72%), radial-gradient(380px 280px at 50% 42%, rgba(61,245,181,.06), transparent 70%)",
};

export function Aurora({ variant = "home" }: { variant?: Variant }) {
  const { width, height } = useWindowDimensions();
  if (Platform.OS === "web") {
    return (
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundImage: WEB[variant] } as object]}
      />
    );
  }
  const spots = SPOTS[variant];
  const maxDim = Math.max(width, height);
  return (
    <AndroidBlurBackdrop style={StyleSheet.absoluteFill}>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          {spots.map((spot, i) => (
            <RadialGradient
              key={i}
              id={`nv-a-${variant}-${i}`}
              cx={spot.cx * width}
              cy={spot.cy * height}
              rx={spot.r * maxDim}
              ry={spot.r * maxDim}
              gradientUnits="userSpaceOnUse"
            >
              <Stop offset="0" stopColor={spot.color} stopOpacity={spot.opacity} />
              <Stop offset="1" stopColor={spot.color} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        {spots.map((_, i) => (
          <Rect key={i} x={0} y={0} width={width} height={height} fill={`url(#nv-a-${variant}-${i})`} />
        ))}
      </Svg>
    </AndroidBlurBackdrop>
  );
}

export function Glass({
  children,
  style,
  padded = true,
  intensity = 42,
}: {
  children: ReactNode;
  style?: ViewStyle;
  padded?: boolean;
  intensity?: number;
}) {
  const blurTarget = useAndroidBlurTarget();
  const inner = padded ? <View style={{ padding: 16 }}>{children}</View> : children;
  if (Platform.OS === "web") {
    return (
      <View
        style={[
          styles.glassHost,
          { backgroundColor: "rgba(13,19,40,0.55)", backdropFilter: "blur(22px)" } as object,
          style,
        ]}
      >
        {inner}
      </View>
    );
  }
  return (
    <View style={[styles.glassHost, style]}>
      <BlurView
        intensity={intensity}
        tint={Platform.OS === "ios" ? "systemUltraThinMaterialDark" : "dark"}
        blurMethod={androidBlurMethod}
        blurTarget={Platform.OS === "android" ? (blurTarget ?? undefined) : undefined}
        style={StyleSheet.absoluteFill}
      />
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(7,11,24,0.42)" }]}
      />
      {inner}
    </View>
  );
}

const styles = StyleSheet.create({
  glassHost: {
    backgroundColor: color.glassFill,
    borderWidth: 1,
    borderColor: color.stroke,
    borderRadius: radius.xl,
    overflow: "hidden",
  },
});
