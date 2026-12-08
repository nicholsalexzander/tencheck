#!/usr/bin/env bash
# Private failed-scan capture admin (list / download / purge).
# See apps/web/src/scripts/failed-scan-captures.ts
set -euo pipefail
cd "$(dirname "$0")/.."
exec pnpm --filter @tencheck/web failed-scan-captures "$@"
