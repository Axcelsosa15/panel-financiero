#!/usr/bin/env bash
# The existing test uses a fake HTTP API and a server-mode build (not Pages).
# Keep the build isolated; leave the Pages preview and any real data untouched.
set -euo pipefail
cd "$(dirname "$0")/../.."
# In CI a second build is only needed for save-order-sensitive changes.
base=${SAVE_ORDER_DIFF_BASE:-}
if [[ -n "$base" ]]; then
  [[ "$base" =~ ^[0-9a-f]{40}$ ]] || { echo "Invalid SAVE_ORDER_DIFF_BASE"; exit 1; }
  git cat-file -e "$base^{commit}" 2>/dev/null || git fetch --no-tags --depth=1 origin "$base"
  changed=$(git diff --name-only "$base" HEAD)
  if ! grep -Eq '^(src/(App\.jsx|api\.js|clientStore\.js|.*[Ss]ave.*|.*[Ee]dit.*)|server/(index\.js|verify-save-order-browser\.mjs)|package(-lock)?\.json|vite\.config\.|\.github/(scripts/verify-save-order\.sh|workflows/ui-check\.yml))' <<<"$changed"; then
    echo "No save-order paths changed; standard quality gates still apply."
    exit 0
  fi
fi
work=$(mktemp -d)
pid=""
cleanup() {
  if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  rm -rf "$work"
}
trap cleanup EXIT
VITE_CLIENT_STORE=0 VITE_BASE=/panel-financiero/ ./node_modules/.bin/vite build --outDir "$work/dist"
VITE_CLIENT_STORE=0 VITE_BASE=/panel-financiero/ ./node_modules/.bin/vite preview --outDir "$work/dist" --host 127.0.0.1 --port 4175 --strictPort > "$work/preview.log" 2>&1 &
pid=$!
for i in {1..30}; do
  if ! kill -0 "$pid" 2>/dev/null; then cat "$work/preview.log"; exit 1; fi
  if curl -fsS http://127.0.0.1:4175/panel-financiero/ > /dev/null 2>&1; then break; fi
  sleep 1
done
curl -fsS http://127.0.0.1:4175/panel-financiero/ > /dev/null
node server/verify-save-order-browser.mjs
