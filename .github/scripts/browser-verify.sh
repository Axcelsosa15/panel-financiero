#!/usr/bin/env bash
# Suites de navegador de `verify`. La preview de Pages tiene que estar ya en
# http://127.0.0.1:4173/panel-financiero/ (la levanta el workflow).
set -euo pipefail
cd "$(dirname "$0")/../.."

node server/verify-workspace-browser.mjs
node server/verify-panel-browser.mjs
node server/verify-design-browser.mjs
node server/verify-undo-browser.mjs
node server/verify-scroll-browser.mjs
node server/verify-perf-browser.mjs
node server/verify-topshell-browser.mjs
node server/verify-overdue-browser.mjs
node server/verify-pago-browser.mjs
node server/verify-simple-browser.mjs
SWEEP_STRICT=1 node server/verify-classic-sweep-browser.mjs
node server/verify-sync-browser.mjs
node server/verify-update-browser.mjs
node server/verify-dayclock-browser.mjs
node server/verify-vidrio-browser.mjs
node server/verify-errores-browser.mjs
