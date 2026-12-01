import { StyleSheet, Text, View } from "react-native";
import { color, type } from "../lib/theme";
import { Aurora, Glass } from "./Aurora";
import { Icon, type IconName } from "./icons";
import { Button } from "./ui";

export function EmptyState({
  icon,
  title,
  body,
  cta,
  onPress,
}: {
  icon: IconName;
  title: string;
  body: string;
  cta?: string;
  onPress?: () => void;
}) {
  return (
    <Glass padded={false} style={styles.wrap}>
      <View style={styles.glyph}>
        <Icon name={icon} size={28} color={color.mint} strokeWidth={2} />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
      {cta && onPress ? <Button label={cta} onPress={onPress} /> : null}
    </Glass>
  );
}

export function LoadingScreen({ label = "Loading…" }: { label?: string }) {
  return (
    <View style={styles.loadingRoot}>
      <Aurora variant="result" />
      <Glass padded={false} style={styles.loadingCard}>
        <Text style={styles.loadingLabel}>{label}</Text>
      </Glass>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 22, gap: 10, alignItems: "center" },
  glyph: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: "rgba(61,245,181,0.12)",
    borderWidth: 1,
    borderColor: "rgba(61,245,181,0.28)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  title: { ...type.headline, fontSize: 17, textAlign: "center" },
  body: { ...type.body, textAlign: "center" },
  loadingRoot: { flex: 1, backgroundColor: color.bg, alignItems: "center", justifyContent: "center" },
  loadingCard: { paddingHorizontal: 28, paddingVertical: 22 },
  loadingLabel: { ...type.body, color: color.text, textAlign: "center" },
});
