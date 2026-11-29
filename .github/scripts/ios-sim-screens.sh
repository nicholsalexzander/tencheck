#!/usr/bin/env bash
# Build a Release iOS Simulator binary and capture Nightvault screens.
# Run locally on a Mac (see docs/ios-local-build.md). Must not sign, upload
# to TestFlight, or use ASC secrets. Does not assume GITHUB_WORKSPACE.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
MOBILE="$ROOT/apps/mobile"
if [[ -n "${SCREEN_OUT:-}" ]]; then
  case "$SCREEN_OUT" in
    /*) OUT="$SCREEN_OUT" ;;
    *) OUT="$ROOT/$SCREEN_OUT" ;;
  esac
else
  OUT="$ROOT/screens-v5"
fi
BUNDLE_ID="${IOS_BUNDLE_ID:-com.tencheck.app}"
: "${EXPO_PUBLIC_SHOT:=1}"
export EXPO_PUBLIC_SHOT
mkdir -p "$OUT"

log() { printf '%s\n' "$*"; }

# Prefer the newest available iPhone + iOS runtime (iPhone 17 / iOS 26.2, or
# Xcode 27 / iOS 27, etc.). Creates a device only if none exist.
pick_simulator() {
  python3 - <<'PY'
import json, re, subprocess, sys

def simctl_json(*args):
    return json.loads(subprocess.check_output(["xcrun", "simctl", *args, "-j"]))

def ios_ver(s):
    nums = [int(x) for x in re.findall(r"\d+", s.replace("_", "-"))]
    return tuple(nums[:3] or [0])

def phone_rank(name):
    if not name.startswith("iPhone"):
        return None
    m = re.search(r"iPhone (\d+)", name)
    if not m:
        return None
    n = int(m.group(1))
    extra = 0
    lower = name.lower()
    if "pro max" in lower:
        extra = 3
    elif "pro" in lower:
        extra = 2
    elif "plus" in lower:
        extra = 1
    elif "mini" in lower:
        extra = -1
    return (n, extra)

data = simctl_json("list", "devices", "available")
best = None
for runtime, devices in data.get("devices", {}).items():
    if "iOS" not in runtime:
        continue
    rv = ios_ver(runtime)
    for d in devices:
        if not d.get("isAvailable", True):
            continue
        rank = phone_rank(d.get("name", ""))
        if rank is None:
            continue
        cand = (rv, rank, d["name"], d["udid"], runtime)
        if best is None or cand[:2] > best[:2]:
            best = cand
if best:
    print(f"{best[2]}\t{best[3]}\t{best[4]}")
    sys.exit(0)

runtimes = [
    r
    for r in simctl_json("list", "runtimes").get("runtimes", [])
    if r.get("isAvailable") and "iOS" in r.get("name", "")
]
if not runtimes:
    sys.exit(1)
runtimes.sort(key=lambda r: ios_ver(str(r.get("version") or r.get("name", ""))), reverse=True)
runtime = runtimes[0]
ident = runtime.get("identifier") or runtime.get("name")
types = []
for t in simctl_json("list", "devicetypes").get("devicetypes", []):
    rank = phone_rank(t.get("name", ""))
    if rank:
        types.append((rank, t["name"], t["identifier"]))
types.sort(reverse=True)
for _, tname, tid in types:
    try:
        udid = subprocess.check_output(
            ["xcrun", "simctl", "create", tname, tid, ident],
            text=True,
            stderr=subprocess.DEVNULL,
        ).strip()
    except subprocess.CalledProcessError:
        continue
    if udid:
        print(f"{tname}\t{udid}\t{ident}")
        sys.exit(0)
sys.exit(1)
PY
}

PICK="$(pick_simulator || true)"
if [[ -z "$PICK" ]]; then
  echo "No iPhone simulator runtime is available."
  xcrun simctl list devices available
  xcrun simctl list runtimes
  exit 1
fi
DEVICE_NAME="${PICK%%$'\t'*}"
REST="${PICK#*$'\t'}"
UDID="${REST%%$'\t'*}"
RUNTIME_ID="${REST#*$'\t'}"
log "Using simulator: $DEVICE_NAME"
log "UDID=$UDID"
log "runtime=$RUNTIME_ID"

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

if [[ -f "$MOBILE/Gemfile" ]] && command -v bundle >/dev/null 2>&1; then
  (cd "$MOBILE" && bundle exec pod install --project-directory=ios)
else
  (cd "$MOBILE/ios" && pod install)
fi

# Do not use ios/build — Expo/RN codegen also writes ios/build/generated
# and a colliding derivedDataPath makes ReactCodegen look for missing .mm files.
DERIVED="$MOBILE/derivedData"
rm -rf "$DERIVED"

xcodebuild \
  -workspace "$MOBILE/ios/TenCheck.xcworkspace" \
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

GIT_SHA="$(git -C "$ROOT" rev-parse HEAD 2>/dev/null || echo unknown)"
XCODE_VERSION="$(xcodebuild -version 2>/dev/null | awk 'NR==1{print $2}')"
XCODE_BUILD="$(xcodebuild -version 2>/dev/null | awk 'NR==2{print $NF}')"
{
  echo "host=$(hostname 2>/dev/null || echo local)"
  echo "runner=${RUNNER_OS:-local} ${RUNNER_ARCH:-}"
  echo "image=${ImageOS:-local-mac}"
  echo "workspace=${GITHUB_WORKSPACE:-$ROOT}"
  echo "screen_out=$OUT"
  echo "device=$DEVICE_NAME"
  echo "runtime=$RUNTIME_ID"
  echo "xcode_version=${XCODE_VERSION:-unknown}"
  echo "xcode_build=${XCODE_BUILD:-unknown}"
  xcodebuild -version
  echo "simulator=$DEVICE_NAME"
  echo "udid=$UDID"
  echo "configuration=Release"
  echo "CODE_SIGNING_ALLOWED=NO"
  echo "CODE_SIGNING_REQUIRED=NO"
  echo "sdk=iphonesimulator"
  echo "bundle_id=$BUNDLE_ID"
  echo "app=$APP"
  echo "git_sha=$GIT_SHA"
  echo "EXPO_PUBLIC_SHOT=${EXPO_PUBLIC_SHOT:-}"
  echo "signing=none (CODE_SIGNING_ALLOWED=NO)"
  echo "testflight=not uploaded"
} > "$OUT/method.txt"

app_pid() {
  local line pid
  line="$(xcrun simctl spawn "$UDID" launchctl list 2>/dev/null | grep -F "$BUNDLE_ID" || true)"
  pid="$(printf '%s\n' "$line" | awk '$1 ~ /^[0-9]+$/ { print $1; exit }')"
  [[ -n "$pid" ]]
}

latest_crash_report() {
  python3 - "$UDID" "$BUNDLE_ID" <<'PY'
import glob, os, sys
udid, bundle = sys.argv[1], sys.argv[2]
home = os.path.expanduser("~")
needles = ("TenCheck", "tencheck", bundle, "UIKitCore")
dirs = [
    os.path.join(home, "Library/Logs/DiagnosticReports"),
    os.path.join(home, "Library/Logs/DiagnosticReports", "Retired"),
]
if udid:
    dirs.append(os.path.join(home, "Library/Logs/CoreSimulator", udid, "DiagnosticReports"))
cands = []
for d in dirs:
    if not os.path.isdir(d):
        continue
    for p in glob.glob(os.path.join(d, "*")):
        if not os.path.isfile(p):
            continue
        name = os.path.basename(p).lower()
        matched = any(n.lower() in name for n in needles)
        if not matched and not name.endswith((".ips", ".crash")):
            continue
        try:
            mtime = os.path.getmtime(p)
        except OSError:
            continue
        cands.append((matched, mtime, p))
cands.sort(key=lambda x: (x[0], x[1]), reverse=True)
matched = [c for c in cands if c[0]]
chosen = matched or cands
if chosen:
    print(chosen[0][2])
PY
}

fail_if_not_running() {
  local context="$1"
  echo "App process is not running ($context)."
  echo "bundle_id=$BUNDLE_ID udid=$UDID"
  local report
  report="$(latest_crash_report || true)"
  if [[ -n "$report" ]]; then
    echo "Latest crash report: $report"
  else
    echo "No matching crash report found under ~/Library/Logs/DiagnosticReports or CoreSimulator/$UDID/DiagnosticReports."
  fi
  exit 1
}

# Confirm the app launched and is still alive after a short settle. Do not
# screenshot in-app routes unless the process is running (foreground).
# Optional 2nd/3rd args: seconds before first check, then before re-check.
wait_for_app_or_die() {
  local context="$1"
  local first="${2:-2.0}"
  local second="${3:-2.2}"
  sleep "$first"
  if ! app_pid; then
    fail_if_not_running "$context (after launch)"
  fi
  sleep "$second"
  if ! app_pid; then
    fail_if_not_running "$context (re-check before screenshot)"
  fi
}

# iOS 18+ shows an "Open in TenCheck?" dialog for simctl openurl.
# Write the route into the app's defaults and relaunch instead.
launch_route() {
  local path="$1"
  xcrun simctl spawn "$UDID" defaults write "$BUNDLE_ID" shotRoute -string "$path"
  xcrun simctl terminate "$UDID" "$BUNDLE_ID" >/dev/null 2>&1 || true
  xcrun simctl launch "$UDID" "$BUNDLE_ID"
  wait_for_app_or_die "route $path"
}

shot() {
  local name="$1"
  local mode="${2:-app}"
  if [[ "$mode" == "app" ]]; then
    if ! app_pid; then
      fail_if_not_running "screenshot $name (app not foreground)"
    fi
  fi
  xcrun simctl io "$UDID" screenshot "$OUT/$name"
  log "wrote $OUT/$name"
}

# Native splash (JS keeps it visible for 4s when EXPO_PUBLIC_SHOT=1)
xcrun simctl terminate "$UDID" "$BUNDLE_ID" >/dev/null 2>&1 || true
xcrun simctl launch "$UDID" "$BUNDLE_ID"
# Keep this under the 4s EXPO_PUBLIC_SHOT splash hold so 14-splash.png is the launch image.
wait_for_app_or_die "splash" 0.7 0.7
shot "14-splash.png"
sleep 5.0
if ! app_pid; then
  fail_if_not_running "home after splash"
fi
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

# SpringBoard / home-screen app icon (app must be terminated so the icon is visible)
xcrun simctl spawn "$UDID" defaults delete "$BUNDLE_ID" shotRoute >/dev/null 2>&1 || true
xcrun simctl terminate "$UDID" "$BUNDLE_ID" >/dev/null 2>&1 || true
sleep 2.5
shot "13-app-icon.png" springboard

cp "$MOBILE/assets/icon.png" "$OUT/icon-source-1024.png"
cp "$MOBILE/assets/brand/mark.png" "$OUT/mark-source-1024.png"
cp "$MOBILE/assets/splash.png" "$OUT/splash-source.png"
cp "$MOBILE/assets/adaptive-icon.png" "$OUT/adaptive-source-1024.png"

ls -la "$OUT"
log "done"
