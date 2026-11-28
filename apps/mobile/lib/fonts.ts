import { Platform } from "react-native";

let injected = false;

/** Bundled Geist (latin subset, SIL OFL) so native Release matches Nightvault type. */
export const nativeFontMap = {
  Geist: require("../assets/fonts/Geist-Regular.ttf"),
  "Geist-Medium": require("../assets/fonts/Geist-Medium.ttf"),
  "Geist-SemiBold": require("../assets/fonts/Geist-SemiBold.ttf"),
  "Geist Mono": require("../assets/fonts/GeistMono-Medium.ttf"),
} as const;

/** Web-only stylesheet so Expo web still matches without shipping the TTF to the browser. */
export function ensureNightvaultFonts() {
  if (injected || Platform.OS !== "web") return;
  if (typeof document === "undefined") return;
  injected = true;
  const existing = document.getElementById("nv-geist");
  if (existing) return;
  const link = document.createElement("link");
  link.id = "nv-geist";
  link.rel = "stylesheet";
  link.href =
    "https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@500;600&display=swap";
  document.head.appendChild(link);
}
