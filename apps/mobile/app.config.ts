import type { ConfigContext, ExpoConfig } from "expo/config";

// CJS so Expo's config loader can require it without compiling imported TS.
const { assertExpoPublicApiUrlForRelease } = require("./expo-release-guards.cjs") as {
  assertExpoPublicApiUrlForRelease: (env?: NodeJS.ProcessEnv) => void;
};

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

function liveCardDetectorFromEnv(value: string | undefined): boolean {
  const v = (value || "").trim().toLowerCase();
  if (v === "0" || v === "false" || v === "no" || v === "off") return false;
  return true;
}

export default ({ config }: ConfigContext): ExpoConfig => {
  assertExpoPublicApiUrlForRelease();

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
      /** Live card finder. Defaults ON. Easy off: EXPO_PUBLIC_LIVE_CARD_DETECTOR=0. */
      liveCardDetector: liveCardDetectorFromEnv(process.env.EXPO_PUBLIC_LIVE_CARD_DETECTOR),
    },
  };
};
