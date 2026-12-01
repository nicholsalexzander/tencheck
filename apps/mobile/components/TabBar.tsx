import { BlurView } from "expo-blur";
import { usePathname, useRouter } from "expo-router";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { androidBlurMethod, useAndroidBlurTarget } from "../lib/android-blur";
import { useTabBarMetrics } from "../lib/insets";
import { tapLight } from "../lib/haptics";
import { color, fontFamily, TABBAR_HEIGHT } from "../lib/theme";
import { Icon, type IconName } from "./icons";

const TABS: { href: string; label: string; icon: IconName; match: string[] }[] = [
  { href: "/", label: "Home", icon: "home", match: ["/", "/index"] },
  { href: "/vault", label: "Vault", icon: "layers", match: ["/vault"] },
  { href: "/markets", label: "Markets", icon: "trend", match: ["/markets"] },
  { href: "/settings", label: "Profile", icon: "user", match: ["/settings"] },
];

export function TabBar() {
  const router = useRouter();
  const path = usePathname();
  const { height, paddingBottom } = useTabBarMetrics();
  const blurTarget = useAndroidBlurTarget();

  const tabs = TABS.map((tab) => {
    const on = tab.match.some((m) => (m === "/" ? path === "/" : path.startsWith(m)));
    return (
      <Pressable
        key={tab.href}
        onPress={() => {
          void tapLight();
          router.push(tab.href as never);
        }}
        style={({ pressed }) => [styles.tab, pressed && { opacity: 0.7 }]}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
      >
        <Icon name={tab.icon} size={23} color={on ? color.text : color.faint} strokeWidth={2} />
        <Text style={[styles.label, on && styles.labelOn]}>{tab.label}</Text>
      </Pressable>
    );
  });

  const barStyle = [styles.bar, { height, paddingBottom }];

  if (Platform.OS === "web") {
    return (
      <View style={[barStyle, { backgroundColor: color.tabbar, backdropFilter: "blur(24px)" } as object]}>
        {tabs}
      </View>
    );
  }

  return (
    <BlurView
      intensity={55}
      tint={Platform.OS === "ios" ? "systemUltraThinMaterialDark" : "dark"}
      blurMethod={androidBlurMethod}
      blurTarget={Platform.OS === "android" ? (blurTarget ?? undefined) : undefined}
      style={barStyle}
    >
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(7,11,24,0.55)" }]} />
      {tabs}
    </BlurView>
  );
}

export const TAB_SCROLL_PAD = TABBAR_HEIGHT + 28;

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.stroke,
    flexDirection: "row",
    justifyContent: "space-around",
    paddingTop: 10,
    overflow: "hidden",
  },
  tab: { alignItems: "center", gap: 5, width: 64, zIndex: 1 },
  label: { fontSize: 10.5, color: color.faint, fontWeight: "500", fontFamily },
  labelOn: { color: color.text },
});
