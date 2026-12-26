#!/usr/bin/env bash
# Run server-specific browser tests without disturbing the Pages dist or
# starting any real household DB. The two HTTP tests spawn disposable SQLite.
set -euo pipefail
cd "$(dirname "$0")/../.."
repo=$(pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/candidate"
# Copy exactly the working source (including non-ignored new candidate files),
# not a historical commit, local DBs, credentials, artifacts or dependencies.
git ls-files -z --cached --others --exclude-standard |
  while IFS= read -r -d '' file; do
    case "$file" in data/*|dist/*|dist-*/*|qa-screenshots/*|evidence/*|node_modules/*|.env|.env.*|*/.env|*/.env.*) continue;; esac
    if [[ -f "$file" ]]; then printf '%s\0' "$file"; fi
  done | tar --null -T - -cf - | tar -xf - -C "$work/candidate"
ln -s "$repo/node_modules" "$work/candidate/node_modules"
cd "$work/candidate"
export VITE_SUPABASE_URL="" VITE_SUPABASE_ANON_KEY=""
# Existing isolated server-mode order test manages its own port 4175 preview.
SAVE_ORDER_DIFF_BASE="" npm run test:save-order
# Express serves dist/index.html at /; a Pages or /panel-financiero/ build
# would make these actual HTTP tests fail or use localStorage instead.
VITE_CLIENT_STORE=0 VITE_BASE=/ npm run build
node server/verify-http-ui-workflow.mjs
node server/verify-reconciliation-batch-node-browser.mjs
