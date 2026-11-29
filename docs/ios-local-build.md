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
- Captures splash, home-screen icon, and empty states (`15-home-no-scans`, `16-vault-empty`, `17-history-empty`) via `EXPO_PUBLIC_SHOT=1` and `?empty=1`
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
