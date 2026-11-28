# iOS internal TestFlight (no Expo / EAS)

This repo builds an iOS IPA on **GitHub-hosted `macos-latest`** and uploads it to **internal TestFlight only**. There is no EAS, no Expo account, and no `expo login`. CI runs `npx expo prebuild --platform ios --clean` locally to generate `apps/mobile/ios/` (that folder is gitignored and must not be committed).

The workflow does **not** run on pull requests or on ordinary pushes. GitHub only allows `workflow_dispatch` (Actions → Run workflow) after this file exists on the **default branch** (`main`). Until that is true, start a build by pushing a branch whose name matches `testflight-build/**`.

## How to run

1. Add the secrets below in the GitHub repo: **Settings → Secrets and variables → Actions**. Do not push a `testflight-build/**` branch until those secrets exist; the job will fail immediately if they are missing.
2. Optional: set repository variable `IOS_BUNDLE_ID` if it should not be `com.tencheck.app`.
3. Start a build with one of:
   - **Preferred while this file is not on `main`:** push a branch matching `testflight-build/**` from the commit you want to ship, for example:
     ```bash
     git checkout <commit-that-contains-this-workflow>
     git checkout -b testflight-build/internal
     git push -u origin testflight-build/internal
     ```
     That push is the only `push` trigger. It does not run on PRs, on `main`, or on other feature branches.
   - **After this workflow file is on `main`:** Actions → **iOS TestFlight** → Run workflow (`workflow_dispatch`).
4. After the job succeeds, the build appears in App Store Connect under TestFlight for App Store Connect users on the team (internal testers). It is **not** submitted for App Store review, **not** sent to external groups, and **not** given a public link.

The iOS build number is the GitHub Actions run number (`github.run_number`), passed into Expo as `IOS_BUILD_NUMBER`.

## Required GitHub Actions secrets

Names only. Never commit values, and never paste them into logs or the repo.

| Secret | What it is |
| --- | --- |
| `ASC_KEY_ID` | App Store Connect API key ID |
| `ASC_ISSUER_ID` | App Store Connect API issuer ID (UUID) |
| `ASC_KEY_P8` | Raw `.p8` private key contents for that API key |
| `ASC_KEY_P8_BASE64` | Optional instead of `ASC_KEY_P8`: the same `.p8` file, base64-encoded |
| `IOS_DIST_P12_BASE64` | iOS Distribution certificate + private key, exported as `.p12`, then base64-encoded |
| `IOS_DIST_P12_PASSWORD` | Password for that `.p12` |
| `IOS_PROFILE_BASE64` | App Store provisioning profile (`.mobileprovision`) for `com.tencheck.app`, base64-encoded |

Provide **either** `ASC_KEY_P8` **or** `ASC_KEY_P8_BASE64` (or both). The job fails before the build if any required name is missing; it prints the missing **names** only.

## Optional GitHub Actions variable

| Variable | Default |
| --- | --- |
| `IOS_BUNDLE_ID` | `com.tencheck.app` |

The workflow sets `IOS_BUNDLE_ID` to `${{ vars.IOS_BUNDLE_ID || 'com.tencheck.app' }}`. `apps/mobile/app.config.ts` reads that env var at prebuild time.

## What the job does

1. Checks that the secrets above are present.
2. `pnpm install` at the repo root (with the pnpm cache).
3. `npx expo prebuild --platform ios --clean` in `apps/mobile`.
4. `pod install` (CocoaPods cache: `~/Library/Caches/CocoaPods` and `~/.cocoapods`).
5. Fastlane lane `beta`: temp keychain, import the `.p12`, install the profile, **manual** signing with the team ID from the profile, `gym` (`export_method: app-store`), then `pilot` with `skip_waiting_for_build_processing: true` and `distribute_external: false`.

## What it does not do

- Expo Application Services (EAS) or any Expo-hosted build
- `submit_for_review` / App Store review
- External TestFlight groups
- A public TestFlight link
- Committing `ios/`, certificates, profiles, or API keys
