import { Platform } from "react-native";

let injected = false;

/** Web-only Geist load so screenshots match Nightvault type. Native keeps the system font. */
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
