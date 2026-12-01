import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TAB_CONTENT_HEIGHT, WEB_SAFE_BOTTOM, WEB_SAFE_TOP } from "./theme";

export function useNightvaultInsets() {
  const insets = useSafeAreaInsets();
  return {
    top: Math.max(insets.top, Platform.OS === "web" ? WEB_SAFE_TOP : 0),
    bottom: Math.max(insets.bottom, Platform.OS === "web" ? WEB_SAFE_BOTTOM : 0),
  };
}

export function useTabBarMetrics() {
  const { bottom } = useNightvaultInsets();
  const pad = Math.max(bottom, 8);
  return {
    height: TAB_CONTENT_HEIGHT + pad,
    paddingBottom: pad,
    scrollPad: TAB_CONTENT_HEIGHT + pad + 24,
  };
}
