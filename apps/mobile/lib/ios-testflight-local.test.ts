import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

describe("ios-testflight-local --dry-run", () => {
  it("archives and exports an IPA instead of skipping the archive", () => {
    const fastfile = readFileSync(join(root, "apps/mobile/fastlane/Fastfile"), "utf8");
    expect(fastfile).not.toMatch(/Skipped archive and TestFlight upload/);
    expect(fastfile).toMatch(/archiving and exporting IPA, skipping TestFlight upload/);
    const archiveIdx = fastfile.indexOf("build_app(");
    const drySkipUploadIdx = fastfile.indexOf("IPA exported; skipped TestFlight upload");
    const uploadIdx = fastfile.indexOf("upload_to_testflight(");
    expect(archiveIdx).toBeGreaterThan(0);
    expect(drySkipUploadIdx).toBeGreaterThan(archiveIdx);
    expect(uploadIdx).toBeGreaterThan(drySkipUploadIdx);
  });

  it("refuses to run when EXPO_PUBLIC_API_URL is unset", () => {
    const script = readFileSync(join(root, "scripts/ios-testflight-local.sh"), "utf8");
    expect(script).toMatch(/EXPO_PUBLIC_API_URL is missing or empty\. Refusing to run/);
    expect(script).toMatch(/archive and export an IPA without uploading/);
  });
});
