import { LinearGradient } from "expo-linear-gradient";
import { Link, useRouter } from "expo-router";
import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { tapLight } from "../lib/haptics";
import { useNightvaultInsets } from "../lib/insets";
import {
  color,
  fontFamily,
  radius,
  space,
  type,
} from "../lib/theme";
import { Glass } from "./Aurora";
import { Icon, type IconName } from "./icons";

export function Screen({
  children,
  padded = true,
  style,
  edges = true,
}: {
  children: ReactNode;
  padded?: boolean;
  style?: ViewStyle;
  edges?: boolean;
}) {
  const insets = useNightvaultInsets();
  const top = edges ? insets.top : 0;
  const bottom = edges ? insets.bottom : 0;
  return (
    <View
      style={[
        styles.screen,
        { paddingTop: top + space[8], paddingBottom: bottom + space[12] },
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

type BtnVariant = "primary" | "ghost" | "danger" | "secondary";

export function Button({
  label,
  onPress,
  variant = "primary",
  disabled,
  loading,
  style,
  icon,
  flex,
}: {
  label: string;
  onPress?: PressableProps["onPress"];
  variant?: BtnVariant;
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
  icon?: IconName;
  flex?: number;
}) {
  const isGhost = variant === "ghost" || variant === "secondary";
  const isDanger = variant === "danger";
  const iconColor = variant === "primary" ? color.mintInk : color.text;
  const inner = (
    <>
      {loading ? (
        <ActivityIndicator color={variant === "primary" ? color.mintInk : color.text} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={19} color={iconColor} strokeWidth={2.1} /> : null}
          <Text
            style={[
              styles.btnText,
              isGhost && styles.btnGhostText,
              isDanger && styles.btnDangerText,
            ]}
          >
            {label}
          </Text>
        </>
      )}
    </>
  );

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={(e) => {
        void tapLight();
        onPress?.(e);
      }}
      style={({ pressed }) => [
        flex != null ? { flex } : null,
        (disabled || loading) && { opacity: 0.45 },
        pressed && { transform: [{ scale: 0.98 }] },
        style,
      ]}
    >
      {variant === "primary" ? (
        <LinearGradient
          colors={["#5CFFC6", "#2EE3A5"]}
          style={[styles.btn, styles.btnPrimary]}
        >
          {inner}
        </LinearGradient>
      ) : (
        <View
          style={[
            styles.btn,
            isGhost && styles.btnGhost,
            isDanger && styles.btnDanger,
          ]}
        >
          {inner}
        </View>
      )}
    </Pressable>
  );
}

export function CircleButton({
  icon,
  onPress,
  color: iconColor = color.text,
}: {
  icon: IconName;
  onPress?: () => void;
  color?: string;
}) {
  return (
    <Pressable
      onPress={() => {
        void tapLight();
        onPress?.();
      }}
      accessibilityRole="button"
      style={({ pressed }) => [styles.circle, pressed && { transform: [{ scale: 0.94 }], opacity: 0.85 }]}
    >
      <Icon name={icon} size={18} color={iconColor} strokeWidth={2.2} />
    </Pressable>
  );
}

export function PreviewChip({ children }: { children: ReactNode }) {
  return (
    <View style={styles.preview}>
      <View style={styles.previewDot} />
      <Text style={styles.previewText}>{children}</Text>
    </View>
  );
}

export function Banner({
  children,
  tone = "accent",
}: {
  children: ReactNode;
  tone?: "accent" | "success" | "danger";
}) {
  if (tone === "accent") return <PreviewChip>{children}</PreviewChip>;
  const bg = tone === "success" ? color.successDim : color.dangerDim;
  const fg = tone === "success" ? color.success : color.danger;
  return (
    <View style={[styles.banner, { backgroundColor: bg, borderColor: fg }]}>
      <Text style={[styles.bannerText, { color: fg }]}>{children}</Text>
    </View>
  );
}

export function BackRow({
  title,
  href,
  trailing,
  center,
}: {
  title?: string;
  href?: string;
  trailing?: ReactNode;
  center?: ReactNode;
}) {
  const router = useRouter();
  return (
    <View style={styles.backRow}>
      <CircleButton
        icon="back"
        onPress={() => {
          if (href) router.push(href as never);
          else if (router.canGoBack()) router.back();
          else router.replace("/");
        }}
      />
      {center ?? (title ? <Text style={styles.backTitle}>{title}</Text> : <View style={{ flex: 1 }} />)}
      {trailing ?? <View style={{ width: 40 }} />}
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
      <Glass padded={false} style={styles.group}>{children}</Glass>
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
      <Text style={styles.rowValue}>{value ?? (onPress ? "›" : "")}</Text>
    </View>
  );
  if (!onPress) return inner;
  return (
    <Pressable
      onPress={() => {
        void tapLight();
        onPress();
      }}
      accessibilityRole="button"
      style={({ pressed }) => pressed && { opacity: 0.7 }}
    >
      {inner}
    </Pressable>
  );
}

export function ErrorCard({
  message,
  debug,
  onRetry,
  onBack,
}: {
  message: string;
  debug?: string;
  onRetry?: () => void;
  onBack?: () => void;
}) {
  return (
    <View style={styles.error}>
      <Text style={styles.errorTitle}>Couldn’t finish that</Text>
      <Text style={styles.errorBody}>{message}</Text>
      {debug ? <Text style={styles.errorDebug}>{debug}</Text> : null}
      {onRetry ? <Button label="Try again" onPress={onRetry} style={{ marginTop: 8 }} /> : null}
      {onBack ? <Button label="Back" variant="ghost" onPress={onBack} style={{ marginTop: 8 }} /> : null}
    </View>
  );
}

export function Disclaimer({ children }: { children: ReactNode }) {
  return <Text style={styles.disc}>{children}</Text>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  btn: {
    minHeight: 56,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 22,
    flexDirection: "row",
    gap: 10,
  },
  btnPrimary: {
    shadowColor: "#3DF5B5",
    shadowOpacity: 0.45,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 10 },
  },
  btnGhost: {
    backgroundColor: "rgba(255,255,255,0.07)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  btnDanger: { backgroundColor: color.coral },
  btnText: {
    fontFamily,
    color: color.mintInk,
    fontWeight: "600",
    fontSize: 17,
    letterSpacing: -0.2,
  },
  btnGhostText: { color: color.text },
  btnDangerText: { color: color.bg },
  circle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.07)",
    borderWidth: 1,
    borderColor: color.stroke,
    alignItems: "center",
    justifyContent: "center",
  },
  preview: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 24,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: "rgba(143,124,255,0.12)",
    borderWidth: 1,
    borderColor: "rgba(143,124,255,0.3)",
  },
  previewDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: color.violet,
  },
  previewText: {
    fontFamily,
    fontSize: 12,
    fontWeight: "500",
    color: "#C4BAFF",
  },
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
    marginBottom: 8,
    minHeight: 44,
  },
  backTitle: { color: color.text, fontFamily, fontSize: 16, fontWeight: "600" },
  link: { color: color.mint, fontFamily, fontSize: 13, fontWeight: "600" },
  groupTitle: {
    ...type.overline,
    color: color.faint,
    marginLeft: 4,
  },
  group: {
    borderRadius: radius.lg,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 12,
  },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.stroke },
  rowLabel: { color: color.text, fontFamily, fontSize: 16, flex: 1 },
  rowValue: { color: color.muted, fontFamily, fontSize: 15 },
  error: {
    backgroundColor: color.surface,
    borderRadius: radius.lg,
    padding: 20,
    borderWidth: 1,
    borderColor: color.stroke,
    gap: 8,
  },
  errorTitle: { ...type.headline, fontSize: 18 },
  errorBody: { ...type.body },
  errorDebug: {
    fontFamily,
    fontSize: 11,
    lineHeight: 15,
    color: color.faint,
  },
  disc: {
    fontSize: 11,
    color: color.muted,
    textAlign: "center",
    lineHeight: 15,
    fontFamily,
  },
});
