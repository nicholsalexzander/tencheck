import { Image, StyleSheet, Text, View } from "react-native";
import { color, fontFamily, type } from "../lib/theme";

/** Branded splash used by the simulator screenshot workflow. Matches the native launch image. */
export default function SplashShot() {
  return (
    <View style={styles.root}>
      <Image source={require("../assets/splash-icon.png")} style={styles.mark} />
      <Text style={styles.name}>TenCheck</Text>
      <Text style={styles.kicker}>Preview · sample prices</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: color.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  mark: { width: 220, height: 220 },
  name: { ...type.title, marginTop: 18, fontFamily, color: color.text },
  kicker: { marginTop: 8, fontSize: 13, color: color.muted, fontFamily },
});
