#!/usr/bin/env bash
# Local / manual release gate for optional Patrimonial + V3. No Supabase credentials,
# production DB, deployment or external service required. Preview must run on 4173.
set -euo pipefail
cd "$(dirname "$0")/../.."
# Reject incomplete inputs before the expensive browser matrix.
if [[ "${QA_UPGRADE:-0}" == "1" ]]; then
  if [[ -n "${QA_OLD_DIST:-}" || -n "${QA_NEW_DIST:-}" ]]; then
    if [[ ! -f "${QA_OLD_DIST:-}/index.html" || ! -f "${QA_NEW_DIST:-}/index.html" ]]; then
      echo "QA_UPGRADE=1 necesita QA_OLD_DIST y QA_NEW_DIST con index.html" >&2
      exit 1
    fi
  fi
  if [[ -n "${QA_OLD_ROOT:-}" && ! -d "$QA_OLD_ROOT" ]]; then
    echo "QA_OLD_ROOT no existe" >&2
    exit 1
  fi
  if [[ -z "${QA_OLD_DIST:-}" && -z "${QA_OLD_ROOT:-}" ]]; then
    echo "QA_UPGRADE=1 necesita QA_OLD_DIST+QA_NEW_DIST o QA_OLD_ROOT" >&2
    exit 1
  fi
fi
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
# Server-mode pass: makes its own isolated root build and temp previews/DBs.
if [[ "${QA_SERVER_MODE:-0}" == "1" ]]; then
  bash .github/scripts/verify-server-mode-release.sh
fi
# Real upgrade / rollback pass (doc, «Actualización real y rollback»): point
# the variables at two separately built dist trees (and, for the legacy
# backup check, at the old main root). Also prose-only until now.
if [[ "${QA_UPGRADE:-0}" == "1" ]]; then
  if [[ -n "${QA_OLD_DIST:-}" && -n "${QA_NEW_DIST:-}" ]]; then
    node server/verify-real-upgrade-browser.mjs
    UPDATE_BUILD_A="$QA_OLD_DIST" UPDATE_BUILD_B="$QA_NEW_DIST" node server/verify-auto-update-real-browser.mjs
  fi
  if [[ -n "${QA_OLD_ROOT:-}" ]]; then
    node server/verify-old-main-backup-browserless.js
  fi
fi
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
