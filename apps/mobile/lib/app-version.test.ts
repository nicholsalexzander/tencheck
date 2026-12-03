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
