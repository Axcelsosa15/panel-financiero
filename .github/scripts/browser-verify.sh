#!/usr/bin/env bash
# Suites de navegador de `verify`. La preview de Pages tiene que estar ya en
# http://127.0.0.1:4173/panel-financiero/ (la levanta el workflow).
set -euo pipefail
cd "$(dirname "$0")/../.."

node server/verify-workspace-browser.mjs
node server/verify-panel-browser.mjs
node server/verify-panel-quitar-browser.mjs
node server/verify-design-browser.mjs
node server/verify-undo-browser.mjs
node server/verify-scroll-browser.mjs
node server/verify-fluidez-browser.mjs
node server/verify-perf-browser.mjs
# Mismos techos con el diseño Patrimonial/V3 (CPU sin frenar; patrimonial-release.sh la corre a 4x).
node server/verify-perf-patrimonial-browser.mjs
node server/verify-finance-volume-browser.mjs
node server/verify-layout-volume-stress-browser.mjs
node server/verify-mobile-text-focus-browser.mjs
node server/verify-topshell-browser.mjs
node server/verify-overdue-browser.mjs
node server/verify-pago-browser.mjs
node server/verify-partial-debt-payment-browser.mjs
node server/verify-simple-browser.mjs
node server/verify-no-footer-connections-browser.mjs
node server/verify-layout-modes-browser.mjs
node server/verify-immersive-browser.mjs
node server/verify-presentation-scope-browser.mjs
node server/verify-patrimonial-palette-browser.mjs
node server/verify-tus-datos-browser.mjs
node server/verify-budget-links-browser.mjs
node server/verify-categoria-detalle-browser.mjs
node server/verify-importar-banco-browser.mjs
node server/verify-cierre-patrimonio-browser.mjs
SWEEP_STRICT=1 node server/verify-classic-sweep-browser.mjs
node server/verify-sync-browser.mjs
node server/verify-update-browser.mjs
node server/verify-dayclock-browser.mjs
node server/verify-vidrio-browser.mjs
node server/verify-relieve-browser.mjs
node server/verify-interaccion-browser.mjs
node server/verify-montos-enteros-browser.mjs
node server/verify-gasto-rapido-browser.mjs
node server/verify-hoy-widgets-browser.mjs
node server/verify-errores-browser.mjs
node server/verify-movimiento-browser.mjs
node server/verify-detail-mobile-lock-browser.mjs
node server/verify-anchor-history-browser.mjs
node server/verify-draft-navigation-browser.mjs
node server/verify-ajustes-continuity-browser.mjs
node server/verify-workspace-continuity-browser.mjs
node server/verify-gasto-rapido-inline-browser.mjs
node server/verify-quick-error-visibility-browser.mjs
node server/verify-transfer-detail-browser.mjs
node server/verify-account-guards-browser.mjs
node server/verify-detail-rename-guard-browser.mjs
node server/verify-amount-edit-precision-browser.mjs
node server/verify-inline-edit-feedback-browser.mjs
node server/verify-batch-method-browser.mjs
node server/verify-batch-method-concurrency-browser.mjs
node server/verify-motion-polish-browser.mjs
node server/verify-sheet-interruption-browser.mjs
node server/verify-financial-typography-browser.mjs
node server/verify-liquidity-chart-detail-browser.mjs
node server/verify-payment-sheet-validation-browser.mjs
node server/verify-r6-budget-total-detail-browser.mjs
node server/verify-retina-strokes-browser.mjs
node server/verify-patrimonial-table-detail-browser.mjs
node server/verify-controles-guardan-browser.mjs
node server/verify-datos-perdidos-browser.mjs
node server/verify-auto-update-context-browser.mjs
node server/verify-mobile-experience-browser.mjs
node server/verify-anchor-continuity-browser.mjs
node server/verify-responsive-layout-browser.mjs
node server/verify-goal-confidence-browser.mjs

node server/verify-auto-update-focused-field-browser.mjs
node server/verify-proximos-obligaciones-browser.mjs
node server/verify-simulator-draft-browser.mjs
node server/verify-neutral-signals-browser.mjs
node server/verify-gota-continuity-browser.mjs
node server/verify-reconciliation-batch-browser.mjs
node server/verify-reconciliation-paging-browser.mjs
node server/verify-obligaciones-incompletas-browser.mjs
node server/verify-account-widgets-browser.mjs
node server/verify-creditor-layout-browser.mjs
node server/verify-account-activity-browser.mjs

node server/verify-bank-directory-browser.mjs
node server/verify-bank-directory-refinement-browser.mjs
node server/verify-bank-trace-browser.mjs
node server/verify-bank-statement-ui-browser.mjs
node server/verify-movimientos-pagination-browser.mjs
node server/verify-paycheck-pending-plans-browser.mjs
node server/verify-daily-navigation-continuity-browser.mjs
node server/verify-notice-center-navigation-browser.mjs
node server/verify-notice-center-ui-browser.mjs
node server/verify-notice-surfaces-browser.mjs
