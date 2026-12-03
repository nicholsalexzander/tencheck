import {
  ANNUAL_SAVINGS_PERCENT,
  DISCLAIMER,
  MOCK_PAYMENTS_LABEL,
  PLANS,
} from "@tencheck/shared";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { Aurora } from "../components/Aurora";
import { GradeChip } from "../components/GradeChip";
import { Icon } from "../components/icons";
import { Button, CircleButton, Disclaimer, ErrorCard, PreviewChip, Screen } from "../components/ui";
import { SAMPLE_CARD, SILVER_ROOKIE_CARD, TIDE_SERPENT_CARD } from "../lib/fixtures";
import { errorPresentation } from "../lib/api";
import { displayEntitlement } from "../lib/entitlement-view";
import { tapSuccess } from "../lib/haptics";
import { paywallHeadline } from "../lib/ids";
import { getEntitlement, markPaywallViewed, purchase } from "../lib/scan";
import { useShotEmpty, useShotMode } from "../lib/shot";
import { color, fontFamily, fontMono, type } from "../lib/theme";

const BENEFITS = [
  "Unlimited front + back scans",
  "Four subgrades on every card",
  "Value at raw, grade 9 and grade 10",
  "Submit-or-skip verdict on every card",
];

export default function Paywall() {
  const router = useRouter();
  const shot = useShotMode();
  const empty = useShotEmpty();
  const seeded = displayEntitlement({ shot, empty });
  const [plan, setPlan] = useState<"monthly" | "annual">("annual");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; debug: string } | null>(null);
  const [lede, setLede] = useState(() =>
    seeded ? paywallHeadline(seeded.scansRemaining, seeded.paid) : "",
  );

  useEffect(() => {
    void markPaywallViewed();
    const next = displayEntitlement({ shot, empty });
    if (next) {
      setLede(paywallHeadline(next.scansRemaining, next.paid));
      return;
    }
    void getEntitlement().then((entitlement) => {
      setLede(paywallHeadline(entitlement.scansRemaining, entitlement.paid));
    });
  }, [shot, empty]);

  async function buy() {
    setBusy(true);
    setError(null);
    try {
      await purchase(plan);
      await tapSuccess();
      setTimeout(() => router.replace("/"), 700);
    } catch (err) {
      setError(errorPresentation(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen style={{ gap: 0 }} padded>
      <Aurora variant="paywall" />
      <View style={styles.top}>
        <CircleButton icon="x" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
        <Text style={styles.restore}>Restore</Text>
      </View>

      <View style={styles.fan}>
        <Image source={TIDE_SERPENT_CARD} style={[styles.fanCard, styles.fanL]} />
        <Image source={SILVER_ROOKIE_CARD} style={[styles.fanCard, styles.fanR]} />
        <Image source={SAMPLE_CARD} style={[styles.fanCard, styles.fanC]} />
        <View style={styles.fanBadge}>
          <GradeChip low={9} high={10} tone="mint" />
        </View>
      </View>

      <Text style={styles.title}>Unlock TenCheck Pro</Text>
      {lede ? <Text style={styles.lede}>{lede}</Text> : null}

      <View style={styles.benefits}>
        {BENEFITS.map((b) => (
          <View key={b} style={styles.benefit}>
            <View style={styles.check}>
              <Icon name="check" size={14} color={color.mint} strokeWidth={3} />
            </View>
            <Text style={styles.benefitText}>{b}</Text>
          </View>
        ))}
      </View>

      <Pressable
        onPress={() => setPlan("annual")}
        style={({ pressed }) => [styles.plan, plan === "annual" && styles.planOn, pressed && { opacity: 0.86 }]}
        accessibilityRole="button"
      >
        <View style={[styles.radio, plan === "annual" && styles.radioOn]}>
          {plan === "annual" ? <Icon name="check" size={13} color={color.mintInk} strokeWidth={3.2} /> : null}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.planName}>Yearly</Text>
          <Text style={styles.planSub}>$6.58/mo, billed $79 yearly</Text>
        </View>
        <Text style={styles.planPrice}>$79</Text>
        <View style={styles.save}>
          <Text style={styles.saveText}>SAVE {ANNUAL_SAVINGS_PERCENT}%</Text>
        </View>
      </Pressable>

      <Pressable
        onPress={() => setPlan("monthly")}
        style={({ pressed }) => [
          styles.plan,
          styles.planMonthly,
          plan === "monthly" && styles.planOn,
          pressed && { opacity: 0.86 },
        ]}
        accessibilityRole="button"
      >
        <View style={[styles.radio, plan === "monthly" && styles.radioOn]} />
        <View style={{ flex: 1 }}>
          <Text style={styles.planName}>Monthly</Text>
          <Text style={styles.planSub}>Cancel anytime</Text>
        </View>
        <Text style={styles.planPrice}>${PLANS.monthly.priceUsd.toFixed(2)}</Text>
      </Pressable>

      <View style={{ flex: 1 }} />
      <Button
        label={busy ? "Unlocking…" : `Continue with ${plan === "annual" ? "Yearly" : "Monthly"}`}
        loading={busy}
        onPress={() => void buy()}
      />
      <View style={{ alignItems: "center", marginTop: 12 }}>
        <PreviewChip>{MOCK_PAYMENTS_LABEL}</PreviewChip>
      </View>
      <View style={{ marginTop: 9 }}>
        <Disclaimer>{DISCLAIMER}</Disclaimer>
      </View>
      {error ? <ErrorCard message={error.message} debug={error.debug} onRetry={() => void buy()} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", height: 44 },
  restore: { fontSize: 14, color: color.muted, fontWeight: "500", fontFamily },
  fan: { height: 150, marginTop: 12, alignItems: "center" },
  fanCard: {
    position: "absolute",
    width: 82,
    height: 114,
    borderRadius: 10,
  },
  fanL: { left: 76, top: 22, transform: [{ rotate: "-12deg" }] },
  fanR: { right: 76, top: 22, transform: [{ rotate: "12deg" }] },
  fanC: { width: 94, height: 131, top: 0 },
  fanBadge: { position: "absolute", right: 70, top: 112 },
  title: { ...type.title, textAlign: "center", marginTop: 14, fontSize: 30 },
  lede: { textAlign: "center", marginTop: 6, fontSize: 15, color: color.muted, fontFamily },
  benefits: { marginTop: 22, marginHorizontal: 8, gap: 13 },
  benefit: { flexDirection: "row", alignItems: "center", gap: 12 },
  check: {
    width: 22,
    height: 22,
    borderRadius: 7,
    backgroundColor: "rgba(61,245,181,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  benefitText: { fontSize: 15, color: color.text, fontFamily },
  plan: {
    marginTop: 16,
    paddingHorizontal: 16,
    height: 68,
    borderRadius: 18,
    backgroundColor: "rgba(61,245,181,0.08)",
    borderWidth: 1.5,
    borderColor: color.mint,
    flexDirection: "row",
    alignItems: "center",
    position: "relative",
  },
  planMonthly: {
    marginTop: 12,
    height: 62,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.stroke,
  },
  planOn: {},
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: "#5B6483",
    marginRight: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  radioOn: { backgroundColor: color.mint, borderColor: color.mint },
  planName: { fontSize: 16, fontWeight: "600", color: color.text, fontFamily },
  planSub: { fontSize: 12.5, color: color.muted, marginTop: 2, fontFamily },
  planPrice: { fontSize: 20, fontWeight: "600", color: color.text, fontFamily },
  save: {
    position: "absolute",
    top: -11,
    right: 14,
    height: 22,
    paddingHorizontal: 9,
    borderRadius: 7,
    backgroundColor: color.mint,
    justifyContent: "center",
  },
  saveText: {
    fontFamily: fontMono,
    fontSize: 10.5,
    fontWeight: "700",
    letterSpacing: 0.6,
    color: color.mintInk,
  },
});
