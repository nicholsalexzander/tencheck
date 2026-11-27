import { DISCLAIMER, FREE_SCAN_LIMIT, SAMPLE_PRICES_LABEL } from "@tencheck/shared";
import { Link } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

export default function Home() {
  return (
    <View style={styles.wrap}>
      <Text style={styles.kicker}>PREVIEW · EXPO GO</Text>
      <Text style={styles.h1}>Range first. Submit second.</Text>
      <Text style={styles.lede}>
        Photograph the front and back. Get a predicted grade range with confidence, sample values,
        and a submit-or-don’t verdict after fees. {DISCLAIMER}
      </Text>
      <Text style={styles.banner}>{SAMPLE_PRICES_LABEL}</Text>
      <Text style={styles.lede}>
        {FREE_SCAN_LIMIT} free scans, then $9.99/month or $79/year. Checkout is mock-only: Preview
        mode, no real charge.
      </Text>
      <Link href="/scan" asChild>
        <Pressable style={styles.btn}>
          <Text style={styles.btnText}>Scan a card</Text>
        </Pressable>
      </Link>
      <Link href="/paywall" asChild>
        <Pressable style={[styles.btn, styles.ghost]}>
          <Text style={styles.ghostText}>Preview paywall</Text>
        </Pressable>
      </Link>
      <Link href="/settings" asChild>
        <Pressable style={[styles.btn, styles.ghost]}>
          <Text style={styles.ghostText}>Settings</Text>
        </Pressable>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: 24, gap: 14, backgroundColor: "#0c0d10" },
  kicker: { color: "#d4b56a", letterSpacing: 2, fontSize: 12 },
  h1: { color: "#f3efe4", fontSize: 36, lineHeight: 40, fontFamily: "Georgia" },
  lede: { color: "#9a9486", fontSize: 16, lineHeight: 24 },
  banner: {
    color: "#d4b56a",
    borderColor: "#8d7340",
    borderWidth: 1,
    borderStyle: "dashed",
    padding: 10,
    borderRadius: 10,
  },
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
