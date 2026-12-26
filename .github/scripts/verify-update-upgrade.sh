#!/usr/bin/env bash
# Real upgrade gate, only when paths capable of breaking offline/capture/update change.
set -euo pipefail
cd "$(dirname "$0")/../.."
baseline=474cf16125a227c9897c3b34526498af755d78a1 # last tested published full two-build bundle, 26 Dec 2026
base=${UPDATE_DIFF_BASE:-}
if [[ "${UPDATE_FORCE:-0}" != 1 ]]; then
  [[ "$base" =~ ^[0-9a-f]{40}$ ]] || { echo "UPDATE_DIFF_BASE required"; exit 1; }
  git cat-file -e "$base^{commit}" 2>/dev/null || git fetch --no-tags --depth=1 origin "$base"
  changed=$(git diff --name-only "$base" HEAD)
  if ! grep -Eq '^(public/|index\.html$|vite\.config\.|package(-lock)?\.json$|src/(appUpdate\.js|AutoUpdate\.jsx|UpdateCheck\.jsx|App\.jsx|api\.js|clientStore\.js|txnCapture\.js|planMonths\.js|sync/|simple/(SimpleApp\.jsx|GastoRapido\.jsx|useSalida\.js|quickSheet\.css)|draftGuard\.js)|server/(plansJournal\.js|fieldParsers\.js|verify-auto-update-real-browser\.mjs)|\.github/(scripts/verify-update-upgrade\.sh|workflows/ui-check\.yml))' <<<"$changed"; then
    echo "No update/offline/capture paths changed; existing browser gates still run."
    exit 0
  fi
fi
git cat-file -e "$baseline^{commit}" 2>/dev/null || git fetch --no-tags --depth=1 origin "$baseline"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/A"
git archive "$baseline" | tar -x -C "$tmp/A"
if cmp -s package-lock.json "$tmp/A/package-lock.json"; then
  ln -s "$(pwd)/node_modules" "$tmp/A/node_modules"
else
  (cd "$tmp/A" && npm ci)
fi
(cd "$tmp/A" && npm run build:pages)
test -f dist/index.html || { echo "Current Pages build missing"; exit 1; }
UPDATE_BUILD_A="$tmp/A/dist" UPDATE_BUILD_B="$(pwd)/dist" node server/verify-auto-update-real-browser.mjs
