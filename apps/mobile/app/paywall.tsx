import { MOCK_PAYMENTS_LABEL, PLANS } from "@tencheck/shared";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "../lib/api";

export default function Paywall() {
  const router = useRouter();
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    void api("/api/me?surface=paywall");
  }, []);

  async function buy(plan: "monthly" | "annual") {
    const res = await api("/api/purchases", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ plan }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setNote(json.error ?? "Mock purchase failed");
      return;
    }
    setNote(`${MOCK_PAYMENTS_LABEL}. Receipt stored with provider: mock and mock: true.`);
    setTimeout(() => router.replace("/scan"), 800);
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.kicker}>MOCK PROVIDER</Text>
      <Text style={styles.h1}>{MOCK_PAYMENTS_LABEL}</Text>
      <Text style={styles.lede}>
        Expo Go cannot do native in-app purchases. This runs the same unlock path a later RevenueCat
        adapter will use. Stripe test mode is the web seam. Nothing is charged.
      </Text>
      <Pressable style={styles.btn} onPress={() => void buy("monthly")}>
        <Text style={styles.btnText}>Mock {PLANS.monthly.label}</Text>
      </Pressable>
      <Pressable style={[styles.btn, styles.ghost]} onPress={() => void buy("annual")}>
        <Text style={styles.ghostText}>Mock {PLANS.annual.label}</Text>
      </Pressable>
      {note ? <Text style={styles.banner}>{note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: "#0c0d10", padding: 24, gap: 12 },
  kicker: { color: "#d4b56a", letterSpacing: 2 },
  h1: { color: "#f3efe4", fontSize: 32, fontFamily: "Georgia" },
  lede: { color: "#9a9486", lineHeight: 22 },
  banner: { color: "#d4b56a", marginTop: 12 },
  btn: {
    backgroundColor: "#d4b56a",
    padding: 14,
    borderRadius: 999,
    alignItems: "center",
    marginTop: 8,
  },
  btnText: { color: "#1a1408", fontWeight: "700" },
  ghost: { backgroundColor: "transparent", borderWidth: 1, borderColor: "#2c303a" },
  ghostText: { color: "#f3efe4", fontWeight: "700" },
});
