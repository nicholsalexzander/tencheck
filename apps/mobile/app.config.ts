import type { ConfigContext, ExpoConfig } from "expo/config";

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

export default ({ config }: ConfigContext): ExpoConfig => {
  const extraUrl = typeof config.extra?.apiBaseUrl === "string" ? config.extra.apiBaseUrl : undefined;
  const apiBaseUrl =
    usableHttpsApiUrl(process.env.EXPO_PUBLIC_API_URL) ?? usableHttpsApiUrl(extraUrl) ?? "";

  return {
    ...config,
    name: "TenCheck",
    slug: config.slug ?? "tencheck",
    ios: {
      ...config.ios,
      bundleIdentifier: process.env.IOS_BUNDLE_ID || config.ios?.bundleIdentifier || "com.tencheck.app",
      buildNumber: String(
        process.env.IOS_BUILD_NUMBER || process.env.GITHUB_RUN_NUMBER || config.ios?.buildNumber || "1",
      ),
      infoPlist: {
        ...config.ios?.infoPlist,
        ITSAppUsesNonExemptEncryption: false,
      },
    },
    extra: {
      ...config.extra,
      apiBaseUrl,
      priceProvider: process.env.EXPO_PUBLIC_PRICE_PROVIDER || process.env.TENCHECK_PRICE_PROVIDER || "sample",
      /** Live card detector. Defaults off. Rebuild with EXPO_PUBLIC_LIVE_CARD_DETECTOR=1 to enable. */
      liveCardDetector: ["1", "true", "yes", "on"].includes(
        (process.env.EXPO_PUBLIC_LIVE_CARD_DETECTOR || "").trim().toLowerCase(),
      ),
    },
  };
};
