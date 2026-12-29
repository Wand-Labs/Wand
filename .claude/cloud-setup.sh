#!/bin/bash
# Installs the packages in a Claude Code cloud session, so the app can be built and type-checked.
# Runs at each session start (.claude/settings.json); does nothing when they are up to date.
set -euo pipefail
[ "${CLAUDE_CODE_REMOTE:-}" = true ] || exit 0
cd "$(dirname "$0")/.."

[ node_modules/.package-lock.json -nt package-lock.json ] || npm ci --no-audit --no-fund --loglevel=error
echo "Ready: check a change with 'npm run build'."
