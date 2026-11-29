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

# Mean luma 0–255. True-black unrendered frames are ~0; navy splash (~#070B18)
# lands around 11. Treat mean < 5 as mostly black.
frame_is_mostly_black() {
  local path="$1"
  python3 - "$path" <<'PY'
import struct, sys, zlib

path = sys.argv[1]
BLACK = 5.0

def paeth(a, b, c):
    p = a + b - c
    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    if pb <= pc:
        return b
    return c

def png_pixels(data):
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    pos = 8
    width = height = bit_depth = color_type = None
    idat = []
    while pos + 8 <= len(data):
        length = struct.unpack(">I", data[pos:pos + 4])[0]
        ctype = data[pos + 4:pos + 8]
        chunk = data[pos + 8:pos + 8 + length]
        pos += 12 + length
        if ctype == b"IHDR":
            width, height, bit_depth, color_type = struct.unpack(">IIBB", chunk[:10])
        elif ctype == b"IDAT":
            idat.append(chunk)
        elif ctype == b"IEND":
            break
    if not width or bit_depth != 8 or color_type not in (2, 6):
        return None
    raw = zlib.decompress(b"".join(idat))
    bpp = 3 if color_type == 2 else 4
    stride = width * bpp
    prev = bytearray(stride)
    pixels = []
    i = 0
    for _y in range(height):
        filt = raw[i]
        i += 1
        row = bytearray(raw[i:i + stride])
        i += stride
        if filt == 1:
            for x in range(stride):
                left = row[x - bpp] if x >= bpp else 0
                row[x] = (row[x] + left) & 255
        elif filt == 2:
            for x in range(stride):
                row[x] = (row[x] + prev[x]) & 255
        elif filt == 3:
            for x in range(stride):
                left = row[x - bpp] if x >= bpp else 0
                row[x] = (row[x] + ((left + prev[x]) // 2)) & 255
        elif filt == 4:
            for x in range(stride):
                left = row[x - bpp] if x >= bpp else 0
                up = prev[x]
                ul = prev[x - bpp] if x >= bpp else 0
                row[x] = (row[x] + paeth(left, up, ul)) & 255
        elif filt != 0:
            return None
        pixels.append(bytes(row))
        prev = row
    return width, height, bpp, pixels

with open(path, "rb") as fh:
    parsed = png_pixels(fh.read())
if not parsed:
    sys.exit(0)
_width, height, bpp, rows = parsed
total = 0.0
n = 0
step = 4 if height > 200 else 1
for y, row in enumerate(rows):
    if y % step:
        continue
    for x in range(0, len(row) - 2, bpp * step):
        r, g, b = row[x], row[x + 1], row[x + 2]
        total += 0.2126 * r + 0.7152 * g + 0.0722 * b
        n += 1
if n == 0:
    sys.exit(0)
sys.exit(0 if (total / n) < BLACK else 1)
PY
}

# Poll simctl screenshots every ~0.25s for up to 6s. Keep the first frame that
# is not mostly black. Fail loudly if every frame is black (or capture fails).
capture_first_nonblack_shot() {
  local dest="$1"
  local context="$2"
  local tmpdir
  tmpdir="$(mktemp -d "${TMPDIR:-/tmp}/tencheck-splash.XXXXXX")"
  local i=0
  local max=24
  local frame=""
  local luma_status=0
  while [[ "$i" -lt "$max" ]]; do
    if ! app_pid; then
      rm -rf "$tmpdir"
      fail_if_not_running "$context (splash poll)"
    fi
    frame="$tmpdir/frame-$(printf '%02d' "$i").png"
    if ! xcrun simctl io "$UDID" screenshot "$frame"; then
      echo "simctl screenshot failed during $context (frame $i)."
      rm -rf "$tmpdir"
      exit 1
    fi
    set +e
    frame_is_mostly_black "$frame"
    luma_status=$?
    set -e
    if [[ "$luma_status" -eq 1 ]]; then
      cp "$frame" "$dest"
      rm -rf "$tmpdir"
      log "wrote $dest (first non-black frame after ~$(python3 -c "print(f'{$i * 0.25:.2f}')")s)"
      return 0
    fi
    if [[ "$luma_status" -ne 0 ]]; then
      echo "Splash luminance check failed (exit $luma_status) on $frame"
      rm -rf "$tmpdir"
      exit 1
    fi
    sleep 0.25
    i=$((i + 1))
  done
  echo "No non-black splash frame in 6s ($context)."
  echo "Last frame: $frame"
  echo "bundle_id=$BUNDLE_ID udid=$UDID"
  local report
  report="$(latest_crash_report || true)"
  if [[ -n "$report" ]]; then
    echo "Latest crash report: $report"
  fi
  rm -rf "$tmpdir"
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

SAVED_SHOTS=()

# Fail if this PNG is byte-identical to any screenshot already saved this run.
record_unique_shot() {
  local path="$1"
  local prev
  if [[ ! -f "$path" ]]; then
    echo "Screenshot missing: $path"
    exit 1
  fi
  for prev in "${SAVED_SHOTS[@]+"${SAVED_SHOTS[@]}"}"; do
    if cmp -s "$path" "$prev"; then
      echo "Screenshot $(basename "$path") is byte-identical to $(basename "$prev")."
      echo "Each capture must be a distinct frame."
      exit 1
    fi
  done
  SAVED_SHOTS+=("$path")
}

# Poll until the screen differs from a reference PNG (splash). Fail if it
# never changes. Shot-mode JS holds native splash ~8s; do not sleep a fixed
# remainder and then shoot — that lands on splash again.
capture_until_differs_from() {
  local dest="$1"
  local reference="$2"
  local context="$3"
  local timeout_s="${4:-20}"
  local tmpdir
  tmpdir="$(mktemp -d "${TMPDIR:-/tmp}/tencheck-diff.XXXXXX")"
  local i=0
  local max
  max="$(python3 -c "print(int(${timeout_s} / 0.25))")"
  local frame=""
  while [[ "$i" -lt "$max" ]]; do
    if ! app_pid; then
      rm -rf "$tmpdir"
      fail_if_not_running "$context (wait for splash to clear)"
    fi
    frame="$tmpdir/frame-$(printf '%02d' "$i").png"
    if ! xcrun simctl io "$UDID" screenshot "$frame"; then
      echo "simctl screenshot failed during $context (frame $i)."
      rm -rf "$tmpdir"
      exit 1
    fi
    if ! cmp -s "$frame" "$reference"; then
      cp "$frame" "$dest"
      rm -rf "$tmpdir"
      log "wrote $dest (first frame different from $(basename "$reference") after ~$(python3 -c "print(f'{$i * 0.25:.2f}')")s)"
      record_unique_shot "$dest"
      return 0
    fi
    sleep 0.25
    i=$((i + 1))
  done
  echo "Screen still matches $(basename "$reference") after ${timeout_s}s ($context)."
  echo "Last frame: $frame"
  echo "bundle_id=$BUNDLE_ID udid=$UDID"
  local report
  report="$(latest_crash_report || true)"
  if [[ -n "$report" ]]; then
    echo "Latest crash report: $report"
  fi
  rm -rf "$tmpdir"
  exit 1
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
  record_unique_shot "$OUT/$name"
}

# Native splash. Clear leftover shotRoute so JS holds splash ~8s instead of
# jumping Home. Poll until a non-black frame (unrendered shots are black).
xcrun simctl spawn "$UDID" defaults delete "$BUNDLE_ID" shotRoute >/dev/null 2>&1 || true
xcrun simctl terminate "$UDID" "$BUNDLE_ID" >/dev/null 2>&1 || true
xcrun simctl launch "$UDID" "$BUNDLE_ID"
capture_first_nonblack_shot "$OUT/14-splash.png" "splash"
record_unique_shot "$OUT/14-splash.png"
capture_until_differs_from "$OUT/01-home.png" "$OUT/14-splash.png" "home after splash" 20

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

python3 - "$OUT" <<'PY'
import collections, os, sys
out = sys.argv[1]
files = sorted(
    os.path.join(out, name)
    for name in os.listdir(out)
    if name.endswith(".png") and name[:1].isdigit()
)
if not files:
    print("No numbered screenshots to uniqueness-check.")
    sys.exit(1)
by_bytes = collections.defaultdict(list)
for path in files:
    with open(path, "rb") as fh:
        by_bytes[fh.read()].append(os.path.basename(path))
dups = [names for names in by_bytes.values() if len(names) > 1]
if dups:
    for names in dups:
        print("Byte-identical screenshots: " + ", ".join(names))
    sys.exit(1)
print(f"unique numbered screenshots: {len(files)}")
PY

ls -la "$OUT"
log "done"
