import { APP_VERSION, DISCLAIMER } from "@tencheck/shared";
import { Link } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

export default function Settings() {
  return (
    <View style={styles.wrap}>
      <Text style={styles.kicker}>SETTINGS</Text>
      <Text style={styles.h1}>Preview controls</Text>
      <Text style={styles.lede}>{DISCLAIMER}</Text>
      <Text style={styles.tiny}>TenCheck {APP_VERSION}</Text>
      <Link href="/feedback" asChild>
        <Pressable style={styles.btn}>
          <Text style={styles.btnText}>Send feedback</Text>
        </Pressable>
      </Link>
      <Link href="/paywall" asChild>
        <Pressable style={[styles.btn, styles.ghost]}>
          <Text style={styles.ghostText}>Mock paywall</Text>
        </Pressable>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: "#0c0d10", padding: 24, gap: 12 },
  kicker: { color: "#d4b56a", letterSpacing: 2 },
  h1: { color: "#f3efe4", fontSize: 32, fontFamily: "Georgia" },
  lede: { color: "#9a9486", lineHeight: 22 },
  tiny: { color: "#9a9486", fontSize: 12 },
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
