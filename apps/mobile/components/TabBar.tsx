import { usePathname, useRouter } from "expo-router";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tapLight } from "../lib/haptics";
import { color, fontFamily, TABBAR_HEIGHT, WEB_SAFE_BOTTOM } from "../lib/theme";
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
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, Platform.OS === "web" ? WEB_SAFE_BOTTOM : 0);

  return (
    <View style={[styles.bar, { height: TABBAR_HEIGHT + Math.max(0, bottom - 34), paddingBottom: bottom > 8 ? 8 : 0 }]}>
      {TABS.map((tab) => {
        const on = tab.match.some((m) => (m === "/" ? path === "/" : path.startsWith(m)));
        return (
          <Pressable
            key={tab.href}
            onPress={() => {
              void tapLight();
              router.push(tab.href as never);
            }}
            style={styles.tab}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
          >
            <Icon name={tab.icon} size={23} color={on ? color.text : color.faint} strokeWidth={2} />
            <Text style={[styles.label, on && styles.labelOn]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export const TAB_SCROLL_PAD = TABBAR_HEIGHT + 28;

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: color.bg,
    borderTopWidth: 1,
    borderTopColor: color.stroke,
    flexDirection: "row",
    justifyContent: "space-around",
    paddingTop: 12,
  },
  tab: { alignItems: "center", gap: 5, width: 64 },
  label: { fontSize: 10.5, color: color.faint, fontWeight: "500", fontFamily },
  labelOn: { color: color.text },
});
