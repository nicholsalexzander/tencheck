# Local iOS screenshots (Alex's Mac)

GitHub macOS jobs do not start on push. Capture Nightvault simulator screens on this Mac with Xcode. Do not sign, upload to TestFlight, or dispatch the GitHub workflows.

TenCheck iOS is Expo SDK 58 (React Native 0.88). SDK 58 generates a UIKit scene-based life cycle (`SceneDelegate.swift` + `UIApplicationSceneManifest`), which is required to launch when building with **Xcode 27 / the iOS 27 SDK**. Apps still on SDK 54 crash at launch with `EXC_BREAKPOINT` in `UIKitCore` (`UIScene life cycle is required for apps built with this SDK`, Apple TN3187 / expo/expo#46664).

The iOS deployment target is **16.4** (SDK 58 minimum; Xcode 27 also refuses pod targets below iOS 15). `expo-build-properties` sets the app + CocoaPods platform; `apps/mobile/plugins/withIosMinDeploymentTarget.js` raises any remaining pod / resource-bundle target below 15.1.

`ios/` is gitignored. Prebuild regenerates it on this Mac; do not commit it.

## Prereqs

- **Xcode 27** with an iOS 27 Simulator runtime (or the newest iPhone + iOS runtime on the machine)
- Node 22.13 or newer (SDK 58 tooling)
- corepack pnpm (`corepack enable`)
- Ruby 3.3 via rbenv
- From the repo root: `pnpm install`
- In `apps/mobile`: `bundle install`

The script picks the newest available iPhone simulator and iOS runtime. You do not need a device named iPhone 17.

## Capture screens

From the repo root:

```bash
EXPO_PUBLIC_SHOT=1 bash .github/scripts/ios-sim-screens.sh
```

Writes unsigned Release screenshots to `./screens-v5` (`CODE_SIGNING_ALLOWED=NO`). Override the folder with `SCREEN_OUT` (relative paths are from the repo root).

The script:

- Regenerates iOS with `npx expo prebuild --platform ios --clean`
- Builds Release for the simulator (no signing)
- After every in-app launch, checks that `com.tencheck.app` is still running, waits, and checks again before screenshotting
- Exits non-zero and prints the latest crash report path if the process died (does not save in-app screenshots of a crashed app)
- Captures splash by polling screenshots every 0.25s (up to 6s) and keeping the first non-black frame; JS holds the native splash ~8s in shot mode. Home is captured only after a later frame differs from that splash PNG (timeout 20s, fail if still identical). The script also fails if any two screenshots are byte-identical.
- Captures home-screen icon, and empty states (`15-home-no-scans`, `16-vault-empty`, `17-history-empty`) via `EXPO_PUBLIC_SHOT=1` and `?empty=1`
- Writes `method.txt` (device, runtime, Xcode version/build, Release, `CODE_SIGNING_ALLOWED=NO`, git SHA)

Empty-state seed: `EXPO_PUBLIC_SHOT=1` plus `?empty=1` (home / vault / history). Without `empty=1`, shot mode seeds demo scans.

## Verify UIScene after prebuild (optional)

```bash
cd apps/mobile
npx expo prebuild --platform ios --clean --no-install
grep -R "UIApplicationSceneManifest" ios --include='*.plist'
grep -R "SceneDelegate" ios --include='*.swift'
```

Do not commit `apps/mobile/ios/`.

## TestFlight (local)

Internal TestFlight **build 6+** from this Mac. Do not dispatch `.github/workflows/ios-testflight.yml`. Do not push `testflight-build/**`. The existing CI lane `beta` (manual signing, GitHub secrets) is unchanged.

The local path uses **automatic signing** and an App Store Connect API key on disk. Do not set `CODE_SIGN_IDENTITY` to Apple Distribution while `CODE_SIGN_STYLE=Automatic` (Xcode: conflicting provisioning settings). Archive/export stays `app-store`; Xcode picks Distribution at export. The wrapper **refuses to archive or upload** unless `TENCHECK_CONFIRM_UPLOAD=yes`. `--dry-run` validates env, key file, team id, prints the next build number (latest TestFlight + 1, never below 6), prebuilds iOS, installs pods, checks that `xcodebuild` can see the `TenCheck` scheme, applies automatic signing (no Distribution identity), and runs `xcodebuild -showBuildSettings` for `CODE_SIGN_STYLE` / `CODE_SIGN_IDENTITY` — then stops.

### One-time prereqs

1. Xcode 27.2, an Apple Developer team that owns **com.tencheck.app** (App Store Connect app id `6840210908`), Node 22.13+, corepack pnpm, Ruby 3.3, `pnpm install` at the repo root, `bundle install` in `apps/mobile`.
2. Create an App Store Connect API key (Developer / App Manager) and download the `.p8` once.
3. Place the key file (never commit it):

   `~/.appstoreconnect/private_keys/AuthKey_<ASC_KEY_ID>.p8`

4. Create `~/.appstoreconnect/tencheck.env` with placeholders replaced. Gitignore already covers `tencheck.env`. Values are never committed:

```bash
# ~/.appstoreconnect/tencheck.env
ASC_KEY_ID=XXXXXXXXXX
ASC_ISSUER_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
ASC_KEY_PATH=/Users/alex/.appstoreconnect/private_keys/AuthKey_XXXXXXXXXX.p8
APPLE_TEAM_ID=XXXXXXXXXX
```

`ASC_KEY_PATH` is optional if the file is exactly `~/.appstoreconnect/private_keys/AuthKey_<ASC_KEY_ID>.p8`. You can export the same names in the shell instead of the env file. `IOS_BUNDLE_ID` defaults to `com.tencheck.app`.

5. In Xcode, sign in with the Apple ID for that team at least once so automatic signing can create/update the App Store profile (`-allowProvisioningUpdates` uses the API key).

### Commands

From the repo root:

```bash
# Validate only — no archive, no upload
bash scripts/ios-testflight-local.sh --dry-run

# Internal TestFlight upload (build number = max(latest+1, 6))
TENCHECK_CONFIRM_UPLOAD=yes bash scripts/ios-testflight-local.sh
```

What the upload path runs: `npx expo prebuild --platform ios --clean`, `pod install`, `build_app` (Release, app-store export, `DEVELOPMENT_TEAM` / `CODE_SIGN_STYLE=Automatic`, no hard-coded `CODE_SIGN_IDENTITY`, API-key `-allowProvisioningUpdates`), then `upload_to_testflight` with `skip_submission: true`, `distribute_external: false`, no external changelog. Internal testers only. The CI lane `beta` still uses **manual** signing with Apple Distribution and is unchanged.

Do not run the upload command unless you intend to ship build 6 to App Store Connect.
