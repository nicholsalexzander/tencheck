# Local iOS screenshots (Alex's Mac)

GitHub macOS jobs do not start on push. Capture Nightvault simulator screens on this Mac with Xcode. Do not sign, upload to TestFlight, or dispatch the GitHub workflows.

## Prereqs

- Xcode with an iOS Simulator runtime (iPhone 17 / iOS 26.2, or newer such as Xcode 27 / iOS 27)
- Node 22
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

Writes unsigned Release screenshots to `./screens-v5`. Override the folder with `SCREEN_OUT` (relative paths are from the repo root).
