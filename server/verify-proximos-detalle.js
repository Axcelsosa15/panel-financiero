/** Pruebas de src/proximosStats.js (página Próximos). */
import assert from "node:assert/strict";
import { whenLabel, matchesFilter, filterRows, filterCounts, nextPayment, PAID } from "../src/proximosStats.js";

assert.equal(whenLabel(0), "Hoy");
assert.equal(whenLabel(1), "Mañana");
assert.equal(whenLabel(5), "En 5 días");
assert.equal(whenLabel(-1), "Venció ayer");
assert.equal(whenLabel(-4), "Venció hace 4 días");
assert.equal(whenLabel(undefined), "");
assert.equal(whenLabel(null), "");
assert.equal(whenLabel(""), "");
assert.equal(whenLabel(" "), "");

const rows = [
  { name: "Teléfono", source: "fijo", status: "Pendiente", days: -2, remaining: 40 },
  { name: "Tarjeta", source: "deuda", status: PAID, days: -1, remaining: 0 },
  { name: "Préstamo", source: "deuda", status: "Pendiente", days: 3, remaining: 200 },
  { name: "Gym", source: "fijo", status: "Pendiente", days: 3, remaining: 30 },
];
// Un pago vencido que ya se pagó no cuenta como vencido.
assert.equal(matchesFilter(rows[1], "late"), false);
assert.equal(matchesFilter(rows[0], "late"), true);
assert.equal(matchesFilter({ days: 4, status: "Pendiente", contractualLate: true }, "late"), true, "vencido por contrato cuenta como vencido");
assert.equal(matchesFilter({ days: 4, status: "Pagado ✓", contractualLate: true }, "late"), false);
assert.deepEqual(filterRows(rows, "telefono", "all").map((r) => r.name), ["Teléfono"]);
assert.deepEqual(filterRows(rows, "", "deuda").map((r) => r.name), ["Tarjeta", "Préstamo"]);
assert.deepEqual(filterCounts(rows), { all: 4, pending: 3, late: 1, paid: 1, deuda: 2, fijo: 2 });
assert.equal(nextPayment(rows).name, "Teléfono");
assert.equal(nextPayment(rows.slice(2)).name, "Préstamo");
assert.equal(nextPayment([rows[1]]), null);
assert.equal(nextPayment(null), null);

console.log("PASS proximos detalle");
