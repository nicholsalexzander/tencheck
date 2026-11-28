import { ImageBackground, StyleSheet, Text } from "react-native";
import { color, fontFamily } from "../lib/theme";

/** Branded splash used by the simulator screenshot workflow. Matches the native launch image. */
export default function SplashShot() {
  return (
    <ImageBackground
      source={require("../assets/splash.png")}
      resizeMode="cover"
      style={styles.root}
    >
      <Text style={styles.kicker}>Preview · sample prices</Text>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: color.bg,
    justifyContent: "flex-end",
    alignItems: "center",
    paddingBottom: 72,
  },
  kicker: { fontSize: 13, color: color.muted, fontFamily },
});
