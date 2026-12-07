import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { APP_VERSION } from "@tencheck/shared";
import { appVersionFromConstants } from "./app-version";

describe("appVersionFromConstants", () => {
  it("prefers the native iOS build number", () => {
    expect(
      appVersionFromConstants({
        nativeBuildVersion: "8",
        expoConfig: { version: "0.1.0", ios: { buildNumber: "1" } },
      }),
    ).toBe("8");
  });

  it("falls back to APP_VERSION", () => {
    expect(appVersionFromConstants({ expoConfig: null })).toBe(APP_VERSION);
  });
});

describe("shipped native build number", () => {
  it("is iOS build 18 in app.json (Android versionCode is not tracked there)", () => {
    const appJsonPath = join(dirname(fileURLToPath(import.meta.url)), "..", "app.json");
    const app = JSON.parse(readFileSync(appJsonPath, "utf8")) as {
      expo: { ios?: { buildNumber?: string }; android?: { versionCode?: number } };
    };
    expect(app.expo.ios?.buildNumber).toBe("18");
    expect(app.expo.android?.versionCode).toBeUndefined();
  });
});
