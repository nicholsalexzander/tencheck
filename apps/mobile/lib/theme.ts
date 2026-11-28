import { Platform } from "react-native";

/** One accent. Dark-first collector palette. */
export const color = {
  bg: "#07080C",
  bgElevated: "#101218",
  bgCard: "#161922",
  bgMuted: "#1C2030",
  border: "#2A3040",
  borderStrong: "#3C4458",
  text: "#F5F2EA",
  textSecondary: "#A8A296",
  textTertiary: "#6E6A62",
  accent: "#E8C36A",
  accentDim: "rgba(232, 195, 106, 0.14)",
  accentPressed: "#C9A44C",
  accentText: "#1A1408",
  success: "#3DDC97",
  successDim: "rgba(61, 220, 151, 0.14)",
  danger: "#FF7A7A",
  dangerDim: "rgba(255, 122, 122, 0.14)",
  warning: "#F0A14A",
  overlay: "rgba(4, 5, 8, 0.62)",
  cameraDim: "rgba(0, 0, 0, 0.55)",
} as const;

export const space = {
  4: 4,
  8: 8,
  12: 12,
  16: 16,
  20: 20,
  24: 24,
  32: 32,
  40: 40,
  48: 48,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
} as const;

export const fontFamily = Platform.select({
  ios: "System",
  android: "sans-serif",
  default:
    'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI", sans-serif',
}) as string;

export const type = {
  display: {
    fontFamily,
    fontSize: 52,
    lineHeight: 56,
    fontWeight: "700" as const,
    letterSpacing: -1.6,
    color: color.text,
  },
  title: {
    fontFamily,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "700" as const,
    letterSpacing: -0.6,
    color: color.text,
  },
  headline: {
    fontFamily,
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "600" as const,
    letterSpacing: -0.3,
    color: color.text,
  },
  body: {
    fontFamily,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "400" as const,
    color: color.textSecondary,
  },
  callout: {
    fontFamily,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "600" as const,
    color: color.text,
  },
  caption: {
    fontFamily,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500" as const,
    color: color.textSecondary,
  },
  overline: {
    fontFamily,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "600" as const,
    letterSpacing: 1.5,
    textTransform: "uppercase" as const,
    color: color.accent,
  },
};

export const CARD_ASPECT = 63 / 88;

/** iPhone 15 Pro status-bar + Dynamic Island inset, used on web screenshots. */
export const WEB_SAFE_TOP = 59;
export const WEB_SAFE_BOTTOM = 34;
