import { ImageBackground, StyleSheet, Text, View } from "react-native";
import { color, fontFamily, type } from "../lib/theme";

/** Branded splash used by the simulator screenshot workflow. Matches the native launch image. */
export default function SplashShot() {
  return (
    <ImageBackground
      source={require("../assets/splash.png")}
      resizeMode="cover"
      style={styles.root}
    >
      <View style={styles.caption}>
        <Text style={styles.name}>TenCheck</Text>
        <Text style={styles.kicker}>Preview · sample prices</Text>
      </View>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: color.bg,
    justifyContent: "flex-end",
  },
  caption: {
    alignItems: "center",
    paddingBottom: 96,
  },
  name: { ...type.title, fontFamily, color: color.text },
  kicker: { marginTop: 8, fontSize: 13, color: color.muted, fontFamily },
});
