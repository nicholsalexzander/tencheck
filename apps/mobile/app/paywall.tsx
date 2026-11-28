import {
  ANNUAL_SAVINGS_PERCENT,
  MOCK_PAYMENTS_LABEL,
  PLANS,
} from "@tencheck/shared";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { BackRow, Banner, Button, ErrorCard, Screen } from "../components/ui";
import { errorMessage } from "../lib/api";
import { tapSuccess } from "../lib/haptics";
import { markPaywallViewed, purchase } from "../lib/scan";
import { color, fontFamily, radius, type } from "../lib/theme";

export default function Paywall() {
  const router = useRouter();
  const [plan, setPlan] = useState<"monthly" | "annual">("annual");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void markPaywallViewed();
  }, []);

  async function buy() {
    setBusy(true);
    setError(null);
    try {
      await purchase(plan);
      await tapSuccess();
      setNote(`${MOCK_PAYMENTS_LABEL}. Receipt stored with provider: mock.`);
      setTimeout(() => router.replace("/"), 700);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen style={{ gap: 12 }}>
      <BackRow />
      <Text style={styles.kicker}>TenCheck+</Text>
      <Text style={styles.title}>Unlimited pre-grades. Still a preview.</Text>
      <Text style={styles.lede}>
        Keep scanning after the three free looks. Checkout is mock-only on this build.
      </Text>
      <Banner>{MOCK_PAYMENTS_LABEL}</Banner>

      <View style={styles.benefits}>
        <Text style={styles.benefit}>Range, confidence, and four subgrades</Text>
        <Text style={styles.benefit}>Submit math after $39.99 / $59.99 / $79.99</Text>
        <Text style={styles.benefit}>Keep scanning after the three free looks</Text>
      </View>

      <Pressable
        onPress={() => setPlan("annual")}
        style={[styles.card, plan === "annual" && styles.cardOn]}
        accessibilityRole="button"
      >
        <View style={styles.save}>
          <Text style={styles.saveText}>Save {ANNUAL_SAVINGS_PERCENT}%</Text>
        </View>
        <Text style={styles.price}>{PLANS.annual.label}</Text>
        <Text style={styles.sub}>Best value · billed yearly</Text>
      </Pressable>

      <Pressable
        onPress={() => setPlan("monthly")}
        style={[styles.card, plan === "monthly" && styles.cardOn]}
        accessibilityRole="button"
      >
        <Text style={styles.price}>{PLANS.monthly.label}</Text>
        <Text style={styles.sub}>Cancel anytime in preview</Text>
      </Pressable>

      <Button
        label={busy ? "Unlocking…" : `Continue · ${plan === "annual" ? PLANS.annual.label : PLANS.monthly.label}`}
        loading={busy}
        onPress={() => void buy()}
      />
      {note ? <Text style={styles.note}>{note}</Text> : null}
      {error ? <ErrorCard message={error} onRetry={() => void buy()} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  kicker: { ...type.overline, marginTop: 8 },
  title: { ...type.title, marginTop: 8 },
  lede: { ...type.body, marginBottom: 4 },
  card: {
    backgroundColor: color.bgCard,
    borderRadius: radius.lg,
    padding: 18,
    borderWidth: 1,
    borderColor: color.border,
    gap: 4,
  },
  cardOn: { borderColor: color.accent, backgroundColor: color.accentDim },
  price: { color: color.text, fontFamily, fontSize: 24, fontWeight: "700" },
  sub: { color: color.textSecondary, fontFamily, fontSize: 14 },
  save: {
    alignSelf: "flex-start",
    backgroundColor: color.accent,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginBottom: 6,
  },
  saveText: { color: color.accentText, fontFamily, fontSize: 11, fontWeight: "800", letterSpacing: 0.4 },
  note: { ...type.caption, color: color.accent },
  benefits: { gap: 8, marginTop: 4 },
  benefit: { color: color.textSecondary, fontFamily, fontSize: 15, lineHeight: 20 },
});
