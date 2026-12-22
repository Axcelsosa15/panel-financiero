#!/usr/bin/env bash
# Local / manual release gate for optional Patrimonial + V3. No Supabase credentials,
# production DB, deployment or external service required. Preview must run on 4173.
set -euo pipefail
cd "$(dirname "$0")/../.."
curl -fsS http://127.0.0.1:4173/panel-financiero/ >/dev/null
# npm test and browser-verify remain the routine CI gates; run this extra pass
# only before integrating the layout.
for test in immersive layout-modes presentation-scope patrimonial-palette patrimonial-nav patrimonial-overview patrimonial-selector patrimony-quality simulator-quality search-keyboard dialog-focus paycheck-forward installment-draft inline-draft inline-retry focus-draft-race capture-atomicity auto-update-draft budget-links calendar-move tus-datos xlsx storage-quota accessibility multitab weekly-workflow cross-product v3-scroll; do
  node "server/verify-${test}-browser.mjs"
done
QA_SYNC_INSTALLMENTS_ONLY=1 node server/verify-sync-browser.mjs
QA_SYNC_CONFIRMATION_ONLY=1 node server/verify-sync-browser.mjs
# Use the original fixed time/object ceilings; 4x CPU is the default local
# stress pass. QA_CPU_RATE=8 is an extra diagnostic on a stable machine.
QA_CPU_RATE="${QA_CPU_RATE:-4}" node server/verify-perf-patrimonial-browser.mjs
# The larger household matrix is deliberately opt-in, not a repeated CI cost.
if [[ "${QA_HEAVY:-0}" == "1" ]]; then
  node server/verify-patrimonial-scale-browser.mjs
  QA_SEEDS=1024 node server/verify-backup-generated.js
  QA_HOUSEHOLDS=64 node server/verify-year-workflow.js
  QA_AMORTIZATION_SEEDS=2048 node server/verify-amortization-generated.js
  QA_THREE_DEVICE_SEEDS=512 node server/verify-three-device-generated.js
  QA_SCALE_WEEKS=156 node server/verify-household-lifecycle-scale.js
  QA_HTTP_YEARS=4 node server/verify-http-year-parity.js
  node server/verify-responsive-matrix-browser.mjs
  node server/verify-palette-contrast-matrix-browser.mjs
  node server/verify-mobile-critical-controls-browser.mjs
fi
