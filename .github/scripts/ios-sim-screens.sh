#!/usr/bin/env bash
# Build a Release iOS Simulator binary and capture Nightvault screens.
# Must not sign, upload to TestFlight, or use ASC secrets.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
MOBILE="$ROOT/apps/mobile"
OUT="${SCREEN_OUT:-$ROOT/screens-v5}"
BUNDLE_ID="${IOS_BUNDLE_ID:-com.tencheck.app}"
mkdir -p "$OUT"

log() { printf '%s\n' "$*"; }

pick_device() {
  local available runtime
  available="$(xcrun simctl list devices available)"
  local name
  for name in "iPhone 16" "iPhone 16 Plus" "iPhone 15" "iPhone 15 Plus" "iPhone 16 Pro" "iPhone 15 Pro" "iPhone 17" "iPhone 17 Pro"; do
    if printf '%s\n' "$available" | grep -q "${name} ("; then
      printf '%s\n' "$name"
      return 0
    fi
  done
  runtime="$(xcrun simctl list runtimes | awk -F ' - ' '/iOS/{print $NF; exit}' | tr -d '[:space:]')"
  if [[ -n "$runtime" ]] && xcrun simctl create "iPhone 16" "iPhone 16" "$runtime" >/tmp/tencheck-sim-create.log 2>&1; then
    printf '%s\n' "iPhone 16"
    return 0
  fi
  printf '%s\n' "$available" | awk -F '[()]' '/iPhone/{gsub(/^ +/,"",$1); print $1; exit}'
}

DEVICE_NAME="$(pick_device)"
if [[ -z "$DEVICE_NAME" ]]; then
  echo "No iPhone simulator runtime is available."
  xcrun simctl list devices available
  exit 1
fi
log "Using simulator: $DEVICE_NAME"

UDID="$(xcrun simctl list devices available | awk -v n="$DEVICE_NAME" '
  $0 ~ n " \\(" {
    if (match($0, /[0-9A-F-]{36}/)) { print substr($0, RSTART, RLENGTH); exit }
  }')"
if [[ -z "$UDID" ]]; then
  echo "Could not parse UDID for $DEVICE_NAME"
  xcrun simctl list devices available
  exit 1
fi
log "UDID=$UDID"

xcrun simctl boot "$UDID" >/dev/null 2>&1 || true
xcrun simctl bootstatus "$UDID" -b
xcrun simctl ui "$UDID" appearance dark || true
xcrun simctl status_bar "$UDID" override \
  --time "9:41" \
  --dataNetwork wifi \
  --wifiMode active \
  --wifiBars 3 \
  --cellularMode active \
  --batteryState charged \
  --batteryLevel 100 || true

cd "$MOBILE"
npx expo prebuild --platform ios --clean --non-interactive

cd "$MOBILE/ios"
pod install

# Do not use ios/build — Expo/RN codegen also writes ios/build/generated
# and a colliding derivedDataPath makes ReactCodegen look for missing .mm files.
DERIVED="$MOBILE/derivedData"
rm -rf "$DERIVED"

xcodebuild \
  -workspace TenCheck.xcworkspace \
  -scheme TenCheck \
  -configuration Release \
  -sdk iphonesimulator \
  -destination "platform=iOS Simulator,id=$UDID" \
  -derivedDataPath "$DERIVED" \
  CODE_SIGNING_ALLOWED=NO \
  CODE_SIGNING_REQUIRED=NO \
  CODE_SIGN_IDENTITY="" \
  ONLY_ACTIVE_ARCH=YES \
  build

APP="$(find "$DERIVED" -path "*Release-iphonesimulator/TenCheck.app" -print -quit)"
if [[ -z "$APP" || ! -d "$APP" ]]; then
  echo "TenCheck.app not found under $DERIVED"
  find "$DERIVED" -name "*.app" | head
  exit 1
fi
log "APP=$APP"

xcrun simctl uninstall "$UDID" "$BUNDLE_ID" >/dev/null 2>&1 || true
xcrun simctl install "$UDID" "$APP"
xcrun simctl privacy "$UDID" grant camera "$BUNDLE_ID" || true
xcrun simctl privacy "$UDID" grant photos "$BUNDLE_ID" || true
xcrun simctl privacy "$UDID" grant photos-add "$BUNDLE_ID" || true

{
  echo "runner=${RUNNER_OS:-local} ${RUNNER_ARCH:-}"
  echo "image=${ImageOS:-unknown}"
  xcodebuild -version
  echo "simulator=$DEVICE_NAME"
  echo "udid=$UDID"
  echo "runtime=$(xcrun simctl list runtimes | awk '/iOS/{print; exit}')"
  echo "configuration=Release"
  echo "sdk=iphonesimulator"
  echo "bundle_id=$BUNDLE_ID"
  echo "app=$APP"
  echo "EXPO_PUBLIC_SHOT=${EXPO_PUBLIC_SHOT:-}"
  echo "signing=none (CODE_SIGNING_ALLOWED=NO)"
  echo "testflight=not uploaded"
} > "$OUT/method.txt"

# iOS 18+ shows an "Open in TenCheck?" dialog for simctl openurl.
# Write the route into the app's defaults and relaunch instead.
launch_route() {
  local path="$1"
  xcrun simctl spawn "$UDID" defaults write "$BUNDLE_ID" shotRoute -string "$path"
  xcrun simctl terminate "$UDID" "$BUNDLE_ID" >/dev/null 2>&1 || true
  xcrun simctl launch "$UDID" "$BUNDLE_ID"
  sleep 4.2
}

shot() {
  local name="$1"
  xcrun simctl io "$UDID" screenshot "$OUT/$name"
  log "wrote $OUT/$name"
}

# Native splash (JS keeps it visible for 4s when EXPO_PUBLIC_SHOT=1)
xcrun simctl terminate "$UDID" "$BUNDLE_ID" >/dev/null 2>&1 || true
xcrun simctl launch "$UDID" "$BUNDLE_ID"
sleep 1.4
shot "14-splash.png"
sleep 5.0
shot "01-home.png"

launch_route "/scan"
shot "02-capture.png"

launch_route "/result/demo"
shot "03-result-psa.png"

launch_route "/result/demo-cgc"
shot "04-result-cgc.png"

launch_route "/result/demo-sgc"
shot "05-result-sgc.png"

launch_route "/compare/demo"
shot "06-compare.png"

launch_route "/settings"
shot "07-settings-grader.png"

launch_route "/vault"
shot "08-vault-list.png"

launch_route "/vault/demo-ember"
shot "09-vault-detail.png"

launch_route "/vault?focus=history"
shot "10-vault-history.png"

launch_route "/paywall"
shot "11-paywall.png"

launch_route "/markets"
shot "12-markets.png"

launch_route "/?empty=1"
shot "15-home-no-scans.png"

launch_route "/vault?empty=1"
shot "16-vault-empty.png"

launch_route "/vault?focus=history&empty=1"
shot "17-history-empty.png"

# SpringBoard / home-screen app icon (no leftover URL confirmation)
xcrun simctl spawn "$UDID" defaults delete "$BUNDLE_ID" shotRoute >/dev/null 2>&1 || true
xcrun simctl terminate "$UDID" "$BUNDLE_ID" >/dev/null 2>&1 || true
sleep 2.5
shot "13-app-icon.png"

cp "$MOBILE/assets/icon.png" "$OUT/icon-source-1024.png"
cp "$MOBILE/assets/brand/mark.png" "$OUT/mark-source-1024.png"
cp "$MOBILE/assets/splash.png" "$OUT/splash-source.png"
cp "$MOBILE/assets/adaptive-icon.png" "$OUT/adaptive-source-1024.png"

ls -la "$OUT"
log "done"
