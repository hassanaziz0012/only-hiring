#!/bin/bash
set -euo pipefail

# Only run in Claude Code cloud sessions
if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-.}"

# Install dependencies only if package.json or package-lock.json changed
# since the last successful install. The hash file lives in node_modules
# (gitignored), so it disappears together with the packages.
hashes=node_modules/.session-start.sha256
if ! sha256sum --check --status "$hashes" 2>/dev/null; then
  # Remove old hashes first so a failed install runs again next time
  rm -f "$hashes"
  npm ci --no-audit --no-fund
  mkdir -p node_modules
  sha256sum package.json package-lock.json > "$hashes"
else
  echo "npm install skipped: package.json and package-lock.json unchanged"
fi

# Fetch fonts only if a "fonts" script exists in package.json
if node -e 'process.exit(require("./package.json").scripts?.fonts ? 0 : 1)'; then
  npm run fonts
fi

# Generate Next.js types only if Next.js is installed
if [ -x node_modules/.bin/next ]; then
  npx next typegen
fi
