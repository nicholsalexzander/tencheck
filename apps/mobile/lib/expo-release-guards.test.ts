import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { assertExpoPublicApiUrlForRelease, isReleaseOrProductionBuild } = require(
  join(dirname(fileURLToPath(import.meta.url)), "..", "expo-release-guards.cjs"),
) as {
  assertExpoPublicApiUrlForRelease: (env?: Record<string, string | undefined>) => void;
  isReleaseOrProductionBuild: (env?: Record<string, string | undefined>) => boolean;
};

describe("isReleaseOrProductionBuild", () => {
  it("is false for a local dev env", () => {
    expect(isReleaseOrProductionBuild({ NODE_ENV: "development" })).toBe(false);
    expect(isReleaseOrProductionBuild({})).toBe(false);
  });

  it("is true for production / Release", () => {
    expect(isReleaseOrProductionBuild({ NODE_ENV: "production" })).toBe(true);
    expect(isReleaseOrProductionBuild({ APP_ENV: "production" })).toBe(true);
    expect(isReleaseOrProductionBuild({ EAS_BUILD_PROFILE: "production" })).toBe(true);
    expect(isReleaseOrProductionBuild({ CONFIGURATION: "Release" })).toBe(true);
  });
});

describe("assertExpoPublicApiUrlForRelease", () => {
  it("does not throw in development even when the URL is missing", () => {
    expect(() =>
      assertExpoPublicApiUrlForRelease({ NODE_ENV: "development" }),
    ).not.toThrow();
  });

  it("throws for release/production when EXPO_PUBLIC_API_URL is missing or empty", () => {
    expect(() => assertExpoPublicApiUrlForRelease({ NODE_ENV: "production" })).toThrow(
      /EXPO_PUBLIC_API_URL is missing or empty/,
    );
    expect(() =>
      assertExpoPublicApiUrlForRelease({ NODE_ENV: "production", EXPO_PUBLIC_API_URL: "  " }),
    ).toThrow(/EXPO_PUBLIC_API_URL is missing or empty/);
  });

  it("allows a release build when the URL is set", () => {
    expect(() =>
      assertExpoPublicApiUrlForRelease({
        NODE_ENV: "production",
        EXPO_PUBLIC_API_URL: "https://tencheck-preview.vercel.app",
      }),
    ).not.toThrow();
  });
});
