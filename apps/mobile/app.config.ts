import type { ExpoConfig } from "expo/config";
import app from "./app.json";

const json = app as { expo: ExpoConfig };

const bundleIdentifier =
  process.env.IOS_BUNDLE_ID || json.expo.ios?.bundleIdentifier || "com.tencheck.app";

const buildNumber = String(
  process.env.IOS_BUILD_NUMBER || process.env.GITHUB_RUN_NUMBER || json.expo.ios?.buildNumber || "1",
);

/** Keep in sync with packages/shared/src/api-url.ts — config cannot import the TS workspace package. */
function usableHttpsApiUrl(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.endsWith(".localhost") ||
      host === "10.0.2.2"
    ) {
      return null;
    }
    return trimmed.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

const extraUrl =
  typeof json.expo.extra?.apiBaseUrl === "string" ? json.expo.extra.apiBaseUrl : undefined;
const apiBaseUrl = usableHttpsApiUrl(process.env.EXPO_PUBLIC_API_URL) ?? usableHttpsApiUrl(extraUrl) ?? "";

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
    apiBaseUrl,
    priceProvider: process.env.EXPO_PUBLIC_PRICE_PROVIDER || process.env.TENCHECK_PRICE_PROVIDER || "sample",
  },
});
