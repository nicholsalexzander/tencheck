#!/usr/bin/env bash
# Local TestFlight archive + internal upload (Alex's Mac, Xcode 27, Expo SDK 58).
# Does not run unless TENCHECK_CONFIRM_UPLOAD=yes, except --dry-run.
# --dry-run archives and exports an IPA without uploading to TestFlight.
# Never print secret values. Does not dispatch GitHub workflows.
set -euo pipefail
set +x

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MOBILE="$ROOT/apps/mobile"

load_env_file() {
  local file="$1"
  [[ -f "$file" ]] || return 0
  while IFS= read -r line || [[ -n "$line" ]]; do
    local trimmed="${line#"${line%%[![:space:]]*}"}"
    trimmed="${trimmed%"${trimmed##*[![:space:]]}"}"
    [[ -z "$trimmed" || "$trimmed" == \#* ]] && continue
    if [[ "$trimmed" =~ ^([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]]; then
      local key="${BASH_REMATCH[1]}"
      local val="${BASH_REMATCH[2]}"
      val="${val%\"}"
      val="${val#\"}"
      val="${val%\'}"
      val="${val#\'}"
      if [[ -z "${!key:-}" ]]; then
        export "${key}=${val}"
      fi
    fi
  done < "$file"
}

load_env_file "${HOME}/.appstoreconnect/tencheck.env"

if [[ -z "${EXPO_PUBLIC_API_URL:-}" ]]; then
  echo "EXPO_PUBLIC_API_URL is missing or empty. Refusing to run."
  echo "Set it to the https API origin (for example https://tencheck-preview.vercel.app)."
  exit 1
fi
export APP_ENV="${APP_ENV:-production}"

DRY=0
if [[ "${1:-}" == "--dry-run" ]]; then
  DRY=1
  export TENCHECK_DRY_RUN=1
fi

if [[ "$DRY" -eq 0 && "${TENCHECK_CONFIRM_UPLOAD:-}" != "yes" ]]; then
  echo "Refusing to archive or upload."
  echo "Pass --dry-run to archive and export an IPA without uploading."
  echo "To upload an internal TestFlight build, set TENCHECK_CONFIRM_UPLOAD=yes."
  exit 1
fi

if ! command -v bundle >/dev/null 2>&1; then
  echo "bundle is required. From apps/mobile: bundle install"
  exit 1
fi

cd "$MOBILE"
if [[ "$DRY" -eq 1 ]]; then
  exec bundle exec fastlane ios beta_local dry_run:true
fi
exec bundle exec fastlane ios beta_local
