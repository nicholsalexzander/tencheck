import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { Platform, StyleSheet, View, type ViewStyle } from "react-native";
import { color, radius } from "../lib/theme";

type Variant = "home" | "result" | "paywall";

const WEB: Record<Variant, string> = {
  home: "radial-gradient(420px 300px at 85% -40px, rgba(143,124,255,.32), transparent 70%), radial-gradient(380px 260px at -10% 120px, rgba(61,245,181,.14), transparent 70%)",
  result:
    "radial-gradient(360px 280px at 80% 120px, rgba(61,245,181,.16), transparent 70%), radial-gradient(400px 300px at 0% 0%, rgba(143,124,255,.22), transparent 70%)",
  paywall:
    "radial-gradient(420px 360px at 50% 120px, rgba(143,124,255,.38), transparent 70%), radial-gradient(300px 200px at 50% 200px, rgba(61,245,181,.2), transparent 70%)",
};

export function Aurora({ variant = "home" }: { variant?: Variant }) {
  if (Platform.OS === "web") {
    return (
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundImage: WEB[variant] } as object]}
      />
    );
  }
  const paywall = variant === "paywall";
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient
        colors={["rgba(143,124,255,0.38)", "transparent"]}
        style={[
          styles.blob,
          {
            top: paywall ? 40 : -60,
            right: paywall ? 40 : -80,
            width: 280,
            height: 220,
          },
        ]}
      />
      <LinearGradient
        colors={["rgba(61,245,181,0.22)", "transparent"]}
        style={[
          styles.blob,
          {
            top: variant === "result" ? 140 : 160,
            left: paywall ? 80 : -90,
            width: 240,
            height: 200,
          },
        ]}
      />
    </View>
  );
}

export function Glass({
  children,
  style,
  padded = true,
}: {
  children: ReactNode;
  style?: ViewStyle;
  padded?: boolean;
}) {
  return <View style={[styles.glass, padded && { padding: 16 }, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  blob: {
    position: "absolute",
    borderRadius: 200,
  },
  glass: {
    backgroundColor: color.glassFill,
    borderWidth: 1,
    borderColor: color.stroke,
    borderRadius: radius.xl,
  },
});
