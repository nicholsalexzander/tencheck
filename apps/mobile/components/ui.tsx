import { Link, useRouter } from "expo-router";
import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tapLight } from "../lib/haptics";
import { color, fontFamily, radius, space, type, WEB_SAFE_BOTTOM, WEB_SAFE_TOP } from "../lib/theme";

export function Screen({
  children,
  padded = true,
  style,
}: {
  children: ReactNode;
  padded?: boolean;
  style?: ViewStyle;
}) {
  const insets = useSafeAreaInsets();
  const top = Math.max(insets.top, Platform.OS === "web" ? WEB_SAFE_TOP : 0);
  const bottom = Math.max(insets.bottom, Platform.OS === "web" ? WEB_SAFE_BOTTOM : 0);
  return (
    <View
      style={[
        styles.screen,
        { paddingTop: top + 8, paddingBottom: bottom + 12 },
        padded && { paddingHorizontal: space[20] },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Overline({ children, style }: { children: ReactNode; style?: TextStyle }) {
  return <Text style={[type.overline, style]}>{children}</Text>;
}

export function Title({ children, style }: { children: ReactNode; style?: TextStyle }) {
  return <Text style={[type.title, style]}>{children}</Text>;
}

export function Body({ children, style }: { children: ReactNode; style?: TextStyle }) {
  return <Text style={[type.body, style]}>{children}</Text>;
}

type BtnVariant = "primary" | "ghost" | "danger";

export function Button({
  label,
  onPress,
  variant = "primary",
  disabled,
  loading,
  style,
}: {
  label: string;
  onPress?: PressableProps["onPress"];
  variant?: BtnVariant;
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
}) {
  const isGhost = variant === "ghost";
  const isDanger = variant === "danger";
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={(e) => {
        void tapLight();
        onPress?.(e);
      }}
      style={({ pressed }) => [
        styles.btn,
        isGhost && styles.btnGhost,
        isDanger && styles.btnDanger,
        (disabled || loading) && { opacity: 0.45 },
        pressed && { transform: [{ scale: 0.98 }] },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={isGhost ? color.text : color.accentText} />
      ) : (
        <Text style={[styles.btnText, isGhost && styles.btnGhostText, isDanger && styles.btnDangerText]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

export function Banner({
  children,
  tone = "accent",
}: {
  children: ReactNode;
  tone?: "accent" | "success" | "danger";
}) {
  const bg =
    tone === "success" ? color.successDim : tone === "danger" ? color.dangerDim : color.accentDim;
  const fg = tone === "success" ? color.success : tone === "danger" ? color.danger : color.accent;
  return (
    <View style={[styles.banner, { backgroundColor: bg, borderColor: fg }]}>
      <Text style={[styles.bannerText, { color: fg }]}>{children}</Text>
    </View>
  );
}

export function BackRow({ title, href }: { title?: string; href?: string }) {
  const router = useRouter();
  return (
    <View style={styles.backRow}>
      <Pressable
        onPress={() => {
          void tapLight();
          if (href) router.push(href as never);
          else if (router.canGoBack()) router.back();
          else router.replace("/");
        }}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel="Back"
      >
        <Text style={styles.back}>{href ? "Close" : "Back"}</Text>
      </Pressable>
      {title ? <Text style={styles.backTitle}>{title}</Text> : <View />}
      <View style={{ width: 48 }} />
    </View>
  );
}

export function TextLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href as never} asChild>
      <Pressable>
        <Text style={styles.link}>{label}</Text>
      </Pressable>
    </Link>
  );
}

export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.groupTitle}>{title}</Text>
      <View style={styles.group}>{children}</View>
    </View>
  );
}

export function Row({
  label,
  value,
  onPress,
  last,
}: {
  label: string;
  value?: string;
  onPress?: () => void;
  last?: boolean;
}) {
  const inner = (
    <View style={[styles.row, !last && styles.rowBorder]}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value ?? ""}</Text>
    </View>
  );
  if (!onPress) return inner;
  return (
    <Pressable onPress={onPress} accessibilityRole="button">
      {inner}
    </Pressable>
  );
}

export function ErrorCard({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <View style={styles.error}>
      <Text style={styles.errorTitle}>Couldn’t finish that</Text>
      <Text style={styles.errorBody}>{message}</Text>
      {onRetry ? <Button label="Try again" onPress={onRetry} style={{ marginTop: 8 }} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  btn: {
    backgroundColor: color.accent,
    minHeight: 52,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 22,
  },
  btnGhost: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: color.borderStrong,
  },
  btnDanger: { backgroundColor: color.danger },
  btnText: {
    fontFamily,
    color: color.accentText,
    fontWeight: "700",
    fontSize: 16,
  },
  btnGhostText: { color: color.text },
  btnDangerText: { color: color.bg },
  banner: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  bannerText: { fontFamily, fontSize: 13, lineHeight: 18, fontWeight: "600" },
  backRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  back: { color: color.accent, fontFamily, fontSize: 16, fontWeight: "600" },
  backTitle: { color: color.text, fontFamily, fontSize: 16, fontWeight: "600" },
  link: { color: color.accent, fontFamily, fontSize: 15, fontWeight: "600" },
  groupTitle: {
    ...type.overline,
    color: color.textTertiary,
    marginLeft: 4,
  },
  group: {
    backgroundColor: color.bgCard,
    borderRadius: radius.lg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: color.border,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 12,
  },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.border },
  rowLabel: { color: color.text, fontFamily, fontSize: 16, flex: 1 },
  rowValue: { color: color.textSecondary, fontFamily, fontSize: 15 },
  error: {
    backgroundColor: color.bgCard,
    borderRadius: radius.lg,
    padding: 20,
    borderWidth: 1,
    borderColor: color.border,
    gap: 8,
  },
  errorTitle: { ...type.headline, fontSize: 18 },
  errorBody: { ...type.body },
});
