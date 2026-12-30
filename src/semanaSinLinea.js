import { assignToBudget, isTransfer } from "../server/finance.js";
import { centsOf, num } from "../server/financePrimitives.js";
import { FLOW_SECTIONS } from "../server/ledgerRules.js";

/**
 * Solo movimientos efectivos de la semana (el ledger ya resolvió exclusiones).
 * Usamos las filas sin línea del motor, por sección y signo: así una devolución
 * no esconde otro movimiento sin línea aunque sus centavos se cancelen.
 * Máximo ocho asignaciones parciales para las cuatro secciones de gasto,
 * sin buscar ni repartir dinero con una segunda regla.
 */
export function semanaSinLinea(state, items) {
  const lines = Object.values(state.budget || {}).flatMap(group => group?.lines || []);
  const buckets = new Map();
  for (const txn of items) {
    const cent = centsOf(num(txn.amount));
    if (!cent || isTransfer(txn) || !FLOW_SECTIONS.has(txn.section) || txn.section === "ingreso") continue;
    const key = `${txn.section}:${Math.sign(cent)}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(txn);
  }
  const ids = new Set();
  for (const bucket of buckets.values()) {
    const names = new Set(assignToBudget(lines, bucket).budgetUnplanned.rows.map(row => row.name));
    for (const txn of bucket) if (names.has(txn.name || "")) ids.add(txn.id);
  }
  return {
    rows: items.filter(txn => ids.has(txn.id)),
    total: assignToBudget(lines, items).budgetUnplanned.total,
  };
}
