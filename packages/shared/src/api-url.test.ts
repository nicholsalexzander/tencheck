import { describe, expect, it } from "vitest";
import {
  extraApiUrlFromEmbeddedConfig,
  isLoopbackHost,
  isPreviewApiConfig,
  isUsableHttpsApiUrl,
  joinApiPath,
  resolveApiBaseUrl,
} from "./api-url";

describe("isUsableHttpsApiUrl", () => {
  it("accepts a real https API host", () => {
    expect(isUsableHttpsApiUrl("https://tencheck.vercel.app")).toBe(true);
    expect(isUsableHttpsApiUrl("https://tencheck-git-preview.vercel.app/")).toBe(true);
  });

  it("rejects missing, blank, and non-urls", () => {
    expect(isUsableHttpsApiUrl(undefined)).toBe(false);
    expect(isUsableHttpsApiUrl(null)).toBe(false);
    expect(isUsableHttpsApiUrl("")).toBe(false);
    expect(isUsableHttpsApiUrl("   ")).toBe(false);
    expect(isUsableHttpsApiUrl("not a url")).toBe(false);
  });

  it("rejects http, including the old localhost default", () => {
    expect(isUsableHttpsApiUrl("http://localhost:3000")).toBe(false);
    expect(isUsableHttpsApiUrl("http://127.0.0.1:3000")).toBe(false);
    expect(isUsableHttpsApiUrl("http://10.0.2.2:3000")).toBe(false);
    expect(isUsableHttpsApiUrl("http://192.168.1.20:3000")).toBe(false);
    expect(isUsableHttpsApiUrl("https://localhost:3000")).toBe(false);
  });
});

describe("isLoopbackHost", () => {
  it("flags emulator and localhost hosts", () => {
    expect(isLoopbackHost("localhost")).toBe(true);
    expect(isLoopbackHost("127.0.0.1")).toBe(true);
    expect(isLoopbackHost("10.0.2.2")).toBe(true);
    expect(isLoopbackHost("api.localhost")).toBe(true);
    expect(isLoopbackHost("tencheck.vercel.app")).toBe(false);
  });
});

describe("resolveApiBaseUrl", () => {
  it("prefers EXPO_PUBLIC_API_URL when it is https and not loopback", () => {
    expect(
      resolveApiBaseUrl(["https://api.tencheck.app/", "http://localhost:3000"]),
    ).toBe("https://api.tencheck.app");
  });

  it("skips the baked localhost extra and returns null (preview mode)", () => {
    expect(resolveApiBaseUrl([undefined, "http://localhost:3000"])).toBeNull();
    expect(isPreviewApiConfig([undefined, "http://localhost:3000"])).toBe(true);
    expect(isPreviewApiConfig([""])).toBe(true);
  });

  it("does not fall back to http when env is unset", () => {
    expect(resolveApiBaseUrl([process.env.MISSING_URL, undefined, ""])).toBeNull();
  });
});

describe("joinApiPath", () => {
  it("joins origin + /api/scans without doubling /api", () => {
    expect(joinApiPath("https://tencheck-preview.vercel.app", "/api/scans")).toBe(
      "https://tencheck-preview.vercel.app/api/scans",
    );
    expect(joinApiPath("https://tencheck-preview.vercel.app/api/", "/api/scans")).toBe(
      "https://tencheck-preview.vercel.app/api/scans",
    );
  });
});

describe("extraApiUrlFromEmbeddedConfig", () => {
  it("reads extra from expoConfig, then manifest, then manifest2", () => {
    expect(
      extraApiUrlFromEmbeddedConfig({
        expoConfigExtra: { apiBaseUrl: "https://tencheck-preview.vercel.app" },
      }),
    ).toBe("https://tencheck-preview.vercel.app");
    expect(
      extraApiUrlFromEmbeddedConfig({
        expoConfigExtra: {},
        manifestExtra: { apiBaseUrl: "https://from-manifest.example" },
      }),
    ).toBe("https://from-manifest.example");
  });
});
