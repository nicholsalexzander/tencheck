import type { ExpoConfig } from "expo/config";
import app from "./app.json";

const json = app as { expo: ExpoConfig };

const bundleIdentifier =
  process.env.IOS_BUNDLE_ID || json.expo.ios?.bundleIdentifier || "com.tencheck.app";

const buildNumber = String(
  process.env.IOS_BUILD_NUMBER || process.env.GITHUB_RUN_NUMBER || json.expo.ios?.buildNumber || "1",
);

export default (): ExpoConfig => ({
  ...json.expo,
  name: "TenCheck",
  ios: {
    ...json.expo.ios,
    bundleIdentifier,
    buildNumber,
    infoPlist: {
      ...json.expo.ios?.infoPlist,
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  extra: {
    ...json.expo.extra,
    apiBaseUrl: process.env.EXPO_PUBLIC_API_URL || json.expo.extra?.apiBaseUrl || "http://localhost:3000",
  },
});
