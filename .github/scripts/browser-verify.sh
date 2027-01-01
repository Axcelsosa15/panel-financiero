#!/usr/bin/env bash
# Suites de navegador de `verify`. La preview de Pages tiene que estar ya en
# http://127.0.0.1:4173/panel-financiero/ (la levanta el workflow).
set -euo pipefail
cd "$(dirname "$0")/../.."

# Reparto opcional entre runners independientes. Sin variables se ejecuta la suite
# completa (publicación manual y desarrollo local). Cada línea se asigna una sola
# vez por peso de duración medido.
# BROWSER_JOBS (1 por defecto) es cuántas suites corren a la vez en este runner.
# Las que miden tiempo («exclusive» en browser-shard-costs.json) corren siempre
# solas, para no contaminar sus mediciones; el detalle está en browser-pool.mjs.
shard_count=${BROWSER_SHARD_COUNT:-1}
shard_index=${BROWSER_SHARD_INDEX:-0}
jobs=${BROWSER_JOBS:-1}
if ! [[ "$shard_count" =~ ^[1-9][0-9]?$ && "$shard_index" =~ ^(0|[1-9][0-9]?)$ ]] ||
   (( shard_index >= shard_count )); then
  echo "Shard inválido: índice=$shard_index total=$shard_count" >&2
  exit 1
fi
if ! [[ "$jobs" =~ ^[1-8]$ ]]; then
  echo "BROWSER_JOBS inválido: $jobs (de 1 a 8)" >&2
  exit 1
fi
suite_index=0
selected_count=0
pooled=()
phase=run
assignments=()
suite() {
  if [[ "$phase" == list ]]; then
    printf '%s\n' "$*"
    return
  fi
  if (( shard_count == 1 )) || [[ "${assignments[$suite_index]:-missing}" == "$shard_index" ]]; then
    if (( jobs > 1 )) && [[ "${BROWSER_SHARD_PLAN_ONLY:-0}" != 1 ]]; then
      pooled+=("$*")
    else
      printf '\n=== Shard %s/%s: %s ===\n' "$((shard_index + 1))" "$shard_count" "$*"
      if [[ "${BROWSER_SHARD_PLAN_ONLY:-0}" != 1 ]]; then "$@"; fi
    fi
    selected_count=$((selected_count + 1))
  fi
  suite_index=$((suite_index + 1))
}

declare_suites() {
suite node server/verify-workspace-browser.mjs
suite node server/verify-panel-browser.mjs
suite node server/verify-month-report-browser.mjs
suite node server/verify-panel-quitar-browser.mjs
suite node server/verify-design-browser.mjs
suite node server/verify-undo-browser.mjs
suite node server/verify-scroll-browser.mjs
suite node server/verify-fluidez-browser.mjs
suite node server/verify-perf-browser.mjs
# Mismos techos con el diseño Patrimonial/V3 (CPU sin frenar; patrimonial-release.sh la corre a 4x).
suite node server/verify-perf-patrimonial-browser.mjs
suite node server/verify-finance-volume-browser.mjs
suite node server/verify-layout-volume-stress-browser.mjs
suite node server/verify-mobile-text-focus-browser.mjs
suite node server/verify-topshell-browser.mjs
suite node server/verify-overdue-browser.mjs
suite node server/verify-pago-browser.mjs
suite node server/verify-partial-debt-payment-browser.mjs
suite node server/verify-caso-800-browser.mjs
suite node server/verify-deudas-encabezado-browser.mjs
suite node server/verify-simple-browser.mjs
suite node server/verify-assisted-planning-browser.mjs
suite node server/verify-paleta-respaldo-browser.mjs
suite node server/verify-no-footer-connections-browser.mjs
suite node server/verify-layout-modes-browser.mjs
suite node server/verify-immersive-browser.mjs
suite node server/verify-presentation-scope-browser.mjs
suite node server/verify-view-account-prefs-browser.mjs
suite node server/verify-patrimonial-palette-browser.mjs
suite node server/verify-tus-datos-browser.mjs
suite node server/verify-budget-links-browser.mjs
suite node server/verify-budget-overrun-browser.mjs
suite node server/verify-categoria-detalle-browser.mjs
suite node server/verify-reglas-browser.mjs
suite node server/verify-flujo-dinero-browser.mjs
suite node server/verify-patrimonio-preview-browser.mjs
suite node server/verify-balance-composition-browser.mjs
suite node server/verify-investment-allocation-browser.mjs
# La fecha de hoy de verdad, sin reloj falso (también la corre uso-diario.yml cada mañana).
suite node server/verify-hoy-real-browser.mjs
suite node server/verify-importar-banco-browser.mjs
suite node server/verify-cierre-patrimonio-browser.mjs
# El barrido entero, en dos mitades independientes.
suite env SWEEP_STRICT=1 SWEEP_PART=1 node server/verify-classic-sweep-browser.mjs
suite env SWEEP_STRICT=1 SWEEP_PART=2 node server/verify-classic-sweep-browser.mjs
suite node server/verify-browser-boot-trace-browser.mjs
suite node server/verify-sync-browser.mjs
suite node server/verify-retained-owner-browser.mjs
suite node server/verify-retained-cross-tab-browser.mjs
suite node server/verify-update-browser.mjs
suite node server/verify-dayclock-browser.mjs
suite node server/verify-day-transfer-browser.mjs
suite node server/verify-vidrio-browser.mjs
suite node server/verify-relieve-browser.mjs
suite node server/verify-interaccion-browser.mjs
suite node server/verify-montos-enteros-browser.mjs
suite node server/verify-gasto-rapido-browser.mjs
suite node server/verify-organizar-browser.mjs
suite node server/verify-revision-semanal-browser.mjs
suite node server/verify-week-rate-browser.mjs
suite node server/verify-hoy-widgets-browser.mjs
suite node server/verify-disponibilidad-browser.mjs
suite node server/verify-traza-cuentas-browser.mjs
suite node server/verify-errores-browser.mjs
suite node server/verify-fallos-browser.mjs
suite node server/verify-movimiento-browser.mjs
suite node server/verify-widgets-movimiento-browser.mjs
suite node server/verify-detail-mobile-lock-browser.mjs
suite node server/verify-anchor-history-browser.mjs
suite node server/verify-route-aliases-browser.mjs
suite node server/verify-draft-navigation-browser.mjs
suite node server/verify-ajustes-continuity-browser.mjs
suite node server/verify-workspace-continuity-browser.mjs
suite node server/verify-gasto-rapido-inline-browser.mjs
suite node server/verify-prop-payout-history-browser.mjs
suite node server/verify-quick-error-visibility-browser.mjs
suite node server/verify-transfer-detail-browser.mjs
suite node server/verify-account-guards-browser.mjs
suite node server/verify-account-kind-change-browser.mjs
suite node server/verify-estructura-cuentas-browser.mjs
suite node server/verify-account-jump-browser.mjs
suite node server/verify-detail-rename-guard-browser.mjs
suite node server/verify-amount-edit-precision-browser.mjs
suite node server/verify-inline-edit-feedback-browser.mjs
suite node server/verify-cancel-rename-browser.mjs
suite node server/verify-batch-method-browser.mjs
suite node server/verify-batch-method-concurrency-browser.mjs
suite node server/verify-motion-polish-browser.mjs
suite node server/verify-sheet-interruption-browser.mjs
suite node server/verify-financial-typography-browser.mjs
suite node server/verify-liquidity-chart-detail-browser.mjs
suite node server/verify-cash-forecast-browser.mjs
suite node server/verify-graficos-browser.mjs
suite node server/verify-annual-spent-chart-browser.mjs
suite node server/verify-payment-sheet-validation-browser.mjs
suite node server/verify-r6-budget-total-detail-browser.mjs
suite node server/verify-retina-strokes-browser.mjs
suite node server/verify-patrimonial-table-detail-browser.mjs
suite node server/verify-controles-guardan-browser.mjs
suite node server/verify-datos-perdidos-browser.mjs
suite node server/verify-auto-update-context-browser.mjs
suite node server/verify-draft-update-guard-browser.mjs
suite node server/verify-mobile-experience-browser.mjs
suite node server/verify-anchor-continuity-browser.mjs
suite node server/verify-responsive-layout-browser.mjs
suite node server/verify-goal-confidence-browser.mjs
suite node server/verify-fund-route-browser.mjs
suite node server/verify-habits19-preview-browser.mjs
suite node server/verify-reto-category-evidence-browser.mjs
suite node server/verify-goal-progress-browser.mjs

suite node server/verify-auto-update-focused-field-browser.mjs
suite node server/verify-proximos-obligaciones-browser.mjs
suite node server/verify-simulator-draft-browser.mjs
suite node server/verify-simulador-escenarios-browser.mjs
suite node server/verify-neutral-signals-browser.mjs
suite node server/verify-gota-continuity-browser.mjs
suite node server/verify-tab-order-browser.mjs
suite node server/verify-semantic-cards-browser.mjs
suite node server/verify-card-detail-history-browser.mjs
suite node server/verify-card-gesture-browser.mjs
suite node server/verify-preview-kpi-cards-browser.mjs
suite node server/verify-barra-toque-browser.mjs
suite node server/verify-reconciliation-batch-browser.mjs
suite node server/verify-batch-recovery-browser.mjs
suite node server/verify-month-civil-browser.mjs
suite node server/verify-reconciliation-paging-browser.mjs
suite node server/verify-obligaciones-incompletas-browser.mjs
suite node server/verify-account-widgets-browser.mjs
suite node server/verify-transfer-evidence-browser.mjs
suite node server/verify-creditor-layout-browser.mjs
suite node server/verify-account-activity-browser.mjs

suite node server/verify-bank-directory-browser.mjs
suite node server/verify-bank-directory-refinement-browser.mjs
suite node server/verify-bank-trace-browser.mjs
suite node server/verify-bank-statement-ui-browser.mjs
suite node server/verify-movimientos-pagination-browser.mjs
suite node server/verify-movement-cross-month-browser.mjs
suite node server/verify-paycheck-pending-plans-browser.mjs
suite node server/verify-daily-navigation-continuity-browser.mjs
suite node server/verify-dialog-focus-browser.mjs
suite node server/verify-notice-center-navigation-browser.mjs
suite node server/verify-notice-center-ui-browser.mjs
suite node server/verify-daily-notice-tray-browser.mjs
suite node server/verify-notice-surfaces-browser.mjs
suite node server/verify-payday-notice-context-browser.mjs
suite node server/verify-notice-menu-browser.mjs
suite node server/verify-pasivos-browser.mjs
suite node server/verify-ruta-tras-recargar-browser.mjs
suite node server/verify-aviso-otra-seccion-browser.mjs
suite node server/verify-menu-tras-navegar-browser.mjs
suite node server/verify-dia-a-dia-browser.mjs

suite node server/verify-sync-card-draft-browser.mjs
suite node server/verify-gasto-rapido-fijo-browser.mjs
# PF-AUDIT-035: integridad de datos que antes dependía de la compuerta manual.
suite node server/verify-storage-quota-browser.mjs
suite node server/verify-multitab-browser.mjs
suite node server/verify-capture-atomicity-browser.mjs
suite node server/verify-inline-retry-browser.mjs
suite node server/verify-focus-draft-race-browser.mjs
suite node server/verify-cross-product-browser.mjs
}
if (( shard_count > 1 )); then
  phase=list
  # Explicit command substitution means a failed planner fails closed. Do not
  # execute a partial/invalid plan or silently skip unknown suites.
  commands=$(declare_suites)
  assignment_output=$(printf '%s\n' "$commands" | node .github/scripts/browser-shard-plan.mjs "$shard_count" "$jobs")
  while IFS= read -r entry; do
    if ! [[ "$entry" =~ ^(0|[1-9][0-9]?)$ ]] || (( entry >= shard_count )); then
      echo "Asignación inválida: $entry" >&2
      exit 1
    fi
    assignments+=("$entry")
  done <<< "$assignment_output"
  total=$(printf '%s\n' "$commands" | wc -l)
  if (( ${#assignments[@]} != total )); then
    echo "Plan incompleto: ${#assignments[@]} de $total suites" >&2
    exit 1
  fi
fi
phase=run
declare_suites
if (( selected_count == 0 )); then
  echo "Shard sin suites: índice=$shard_index total=$shard_count" >&2
  exit 1
fi
if (( ${#pooled[@]} > 0 )); then
  printf '%s\n' "${pooled[@]}" | node .github/scripts/browser-pool.mjs "$jobs" "Shard $((shard_index + 1))/$shard_count"
fi
if [[ "${BROWSER_SHARD_PLAN_ONLY:-0}" == 1 ]]; then
  printf '\nPlan shard %s/%s: %s de %s suites asignadas (sin ejecutar).\n' "$((shard_index + 1))" "$shard_count" "$selected_count" "$suite_index"
else
  printf '\n✓ Shard %s/%s: %s de %s suites en verde.\n' "$((shard_index + 1))" "$shard_count" "$selected_count" "$suite_index"
fi
