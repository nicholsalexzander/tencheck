import type { ExpoConfig } from "expo/config";
import app from "./app.json";

const json = app as { expo: ExpoConfig };

export default (): ExpoConfig => ({
  ...json.expo,
  extra: {
    ...json.expo.extra,
    apiBaseUrl: process.env.EXPO_PUBLIC_API_URL || json.expo.extra?.apiBaseUrl || "http://localhost:3000",
  },
});
