import { Platform } from "react-native";

/**
 * Nightvault tokens — ported from the design deck `src/a-vault/tokens.css`.
 * One mint accent for money and progress. Violet = borderline / preview.
 * Coral = skip / risk. Deep ink canvas, glass surfaces.
 */
export const color = {
  bg: "#070B18",
  bg2: "#0D1328",
  bgElevated: "#0D1328",
  bgCard: "rgba(255,255,255,0.05)",
  bgMuted: "rgba(255,255,255,0.08)",
  surface: "rgba(255,255,255,0.05)",
  surface2: "rgba(255,255,255,0.08)",
  stroke: "rgba(255,255,255,0.09)",
  border: "rgba(255,255,255,0.09)",
  borderStrong: "rgba(255,255,255,0.12)",
  text: "#F3F6FF",
  textSecondary: "#9AA3C2",
  textTertiary: "#7E88AA",
  muted: "#9AA3C2",
  faint: "#7E88AA",
  mint: "#3DF5B5",
  mintInk: "#03140D",
  violet: "#8F7CFF",
  violetSoft: "#B7ABFF",
  coral: "#FF6B81",
  coralSoft: "#FF95A6",
  accent: "#3DF5B5",
  accentDim: "rgba(61,245,181,0.12)",
  accentPressed: "#2EE3A5",
  accentText: "#03140D",
  success: "#3DF5B5",
  successDim: "rgba(61,245,181,0.12)",
  danger: "#FF6B81",
  dangerDim: "rgba(255,107,129,0.12)",
  warning: "#8F7CFF",
  overlay: "rgba(4,7,16,0.62)",
  cameraDim: "rgba(4,7,16,0.62)",
  glassFill: "rgba(255,255,255,0.06)",
  tabbar: "rgba(9,13,28,0.82)",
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
  lg: 18,
  xl: 22,
  pill: 999,
} as const;

const webSans =
  '"Geist", "TC Geist", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const webMono = '"Geist Mono", "TC Geist Mono", ui-monospace, "SF Mono", Menlo, monospace';

export const fontFamily = Platform.select({
  web: webSans,
  ios: "Geist",
  android: "Geist",
  default: webSans,
}) as string;

export const fontMono = Platform.select({
  web: webMono,
  ios: "Geist Mono",
  android: "Geist Mono",
  default: webMono,
}) as string;

export const type = {
  display: {
    fontFamily,
    fontSize: 46,
    lineHeight: 50,
    fontWeight: "600" as const,
    letterSpacing: -2,
    color: color.text,
  },
  heroGrade: {
    fontFamily,
    fontSize: 76,
    lineHeight: 72,
    fontWeight: "600" as const,
    letterSpacing: -4,
    color: color.text,
  },
  title: {
    fontFamily,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: "600" as const,
    letterSpacing: -1.2,
    color: color.text,
  },
  headline: {
    fontFamily,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: "600" as const,
    letterSpacing: -0.3,
    color: color.text,
  },
  body: {
    fontFamily,
    fontSize: 15,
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
    fontFamily: fontMono,
    fontSize: 10.5,
    lineHeight: 14,
    fontWeight: "500" as const,
    letterSpacing: 0.8,
    textTransform: "uppercase" as const,
    color: color.muted,
  },
};

export const shadow = {
  mint: {
    shadowColor: "#3DF5B5",
    shadowOpacity: 0.55,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 12 },
    elevation: 8,
  },
  card: {
    shadowColor: "#000",
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 12 },
    elevation: 6,
  },
} as const;

export const CARD_ASPECT = 63 / 88;

/** iPhone 15 (393×852) status-bar inset used on web screenshots. */
export const WEB_SAFE_TOP = 54;
export const WEB_SAFE_BOTTOM = 34;

/** Tab icons + labels, not including the home-indicator inset. */
export const TAB_CONTENT_HEIGHT = 54;
export const TABBAR_HEIGHT = TAB_CONTENT_HEIGHT + WEB_SAFE_BOTTOM;
