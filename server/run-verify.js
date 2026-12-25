/**
 * Corre la suite de verificación en orden, una por una, y para en la primera
 * que falle diciendo cuál fue.
 *
 * La lista vive aquí y no en una cadena gigante en package.json: esa cadena
 * hacía que cada PR que agregaba una prueba chocara en package.json con
 * cualquier otro PR abierto. Agregar una prueba = una línea aquí.
 *
 * Uso: node server/run-verify.js [filtro]   (filtro: texto del nombre)
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const SUITES = [
  "server/verify-weekly.js",
  "server/verify-weekly-ui.js",
  "server/verify.js",
  "server/verify-nav-prefs.js",
  "server/verify-ui-prefs.js",
  "server/verify-color-palettes.js",
  "server/verify-contraste.js",
  "server/verify-side-panel.js",
  "server/verify-ledger-filter.js",
  "server/verify-csv.js",
  "server/verify-security-headers.js",
  "server/verify-shell-context.js",
  "server/verify-data-links.js",
  "server/verify-proximos.js",
  "server/verify-installment-changes.js",
  "server/verify-installments-generated.js",
  "server/verify-import.js",
  "server/verify-validation.js",
  "server/verify-paycheck.js",
  "server/verify-paycheck-forward.js",
  "server/verify-scenarios.js",
  "server/verify-health.js",
  "server/verify-reconciliation.js",
  "server/verify-reconciliation-paging.js",
  "server/verify-sw-cache-guards.js",
  "server/verify-category-settings-integrity.js",
  "server/verify-batch-method.js",
  "server/verify-reconciliation-reviews.js",
  "server/verify-reconciliation-exclusions.js",
  "server/verify-ledger-rules.js",
  "server/verify-ledger-confirm.js",
  "server/verify-panorama.js",
  "server/verify-etapas.js",
  "server/verify-dashboard-layout.js",
  "server/verify-table-layout.js",
  "server/verify-panel-layout.js",
  "server/verify-storage-safety.js",
  "server/verify-errores-visibles.js",
  "server/verify-registro-errores.js",
  "server/verify-api-guards.js",
  "server/verify-http-finance-safety.js",
  "server/verify-cuentas.js",
  "server/verify-account-guards.js",
  "server/verify-fechas-mes.js",
  "server/verify-save-contract.js",
  "server/verify-undo.js",
  "server/verify-simple.js",
  "server/verify-relieve.js",
  "server/verify-txn-capture.js",
  "server/verify-financial-map.js",
  "server/verify-patrimonio-hoy.js",
  "server/verify-calendar-move.js",
  "server/verify-liquidity-timeline.js",
  "server/verify-mapa.js",
  "server/verify-sync-merge.js",
  "server/verify-datos-perdidos.js",
  "server/verify-union-extra.js",
  "server/verify-topes.js",
  "server/verify-overdue-months.js",
  "server/verify-pago-deuda.js",
  "server/verify-simple-links.js",
  "server/verify-frame-links.js",
  "server/verify-lienzos.js",
  "server/verify-mapa-pestanas.js",
  "server/verify-resumen-metas.js",
  "server/verify-pendientes-conteo.js",
  "server/verify-cierre-pendientes-ui.js",
  "server/verify-pendientes-sin-categoria.js",
  "server/verify-senales.js",
  "server/verify-upcoming-horizon.js",
  "server/verify-obligaciones-incompletas.js",
  "server/verify-reconciliation-batch.js",
  "server/verify-account-widgets.js",
  "server/verify-account-widget-prefs.js",
  "server/verify-account-activity-details.js",
  "server/verify-pagos-fijos.js",
  "server/verify-conducta.js",
  "server/verify-txn-mood.js",
  "server/verify-fase2.js",
  "server/verify-nav-memory.js",
  "server/verify-login.js",
  "server/verify-sync-offline.js",
  "server/verify-prop-firms.js",
  "server/verify-app-update.js",
  "server/verify-day-clock.js",
  "server/verify-transfer-groups.js",
  "server/verify-import-integridad.js",
  "server/verify-undo-despues.js",
  "server/verify-multitab-undo.js",
  "server/verify-regla-montos.js",
  "server/verify-date-amount-type-stress.js",
  "server/verify-cloud-versions.js",
  "server/verify-buscador.js",
  "server/verify-guia-respaldo.js",
  "server/verify-ensayo-restauracion.js",
  "server/verify-anotar-reglas.js",
  "server/verify-cierre-noche.js",
  "server/verify-atajos-mas.js",
  "server/verify-tus-datos.js",
  "server/verify-ajustes.js",
  "server/verify-ajustes-junto.js",
  "server/verify-hoy-widgets.js",
  "server/verify-disponibilidad.js",
  "server/verify-hoy-catalogo.js",
  "server/verify-hoy-resumen.js",
  "server/verify-simple-iphone.js",
  "server/verify-ritmo-snapshot.js",
  "server/verify-ritmo-push.js",
  "server/verify-ritmo-push-funcion.js",
  "server/verify-anual-mes.js",
  "server/verify-proyeccion-anual.js",
  "server/verify-categorias-centavos.js",
  "server/verify-finance-centavos.js",
  "server/verify-finance-volume-stress.js",
  "server/verify-presupuesto-centavos.js",
  "server/verify-deudas-centavos.js",
  "server/verify-layout-prefs.js",
  "server/verify-presentation-scope.js",
  "server/verify-patrimonial-theme.js",
  "server/verify-patrimonial-nav.js",
  "server/verify-immersive-routes.js",
  "server/verify-patrimonial-summary.js",
  "server/verify-import-atomicity.js",
  "server/verify-save-queue.js",
  "server/verify-sync-parent-conflicts.js",
  "server/verify-plan-confirmation-conflict.js",
  "server/verify-sync-generated.js",
  "server/verify-debt-payment-submission.js",
  "server/verify-presupuesto-coherente.js",
  "server/verify-categoria-detalle.js",
  "server/verify-patrimonio-mensual.js",
  "server/verify-importar-banco.js",
  "server/verify-ganancia-sin-costo.js",
  "server/verify-pago-anticipado.js",
  "server/verify-backup-generated.js",
  "server/verify-rechazo-nube.js",
  "server/verify-migration-guard.js",
];

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const filter = process.argv[2] || "";
const selected = SUITES.filter((suite) => suite.includes(filter));
if (!selected.length) {
  console.error(`Ninguna suite coincide con «${filter}».`);
  process.exit(1);
}

const started = Date.now();
for (const [index, suite] of selected.entries()) {
  const result = spawnSync(process.execPath, [path.join(root, suite)], {
    cwd: root,
    stdio: "inherit",
  });
  if (result.status !== 0) {
    console.error(`\n✗ ${suite} falló (${index + 1} de ${selected.length}). Suite detenida.`);
    process.exit(result.status || 1);
  }
}
console.log(`\n✓ ${selected.length} suites de verificación en verde (${((Date.now() - started) / 1000).toFixed(1)}s).`);
