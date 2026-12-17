import assert from "node:assert/strict";
import { reviewGroups, pendingCount, trendTotals, payoffLabel, monthRange } from "../src/movimientosStats.js";

const fakeDupes = rows => rows.length > 1 ? [[rows[0], rows[1]]] : [];
const state = { ledger: [{ month: { id: 1, label: "Dic 2026" }, transactions: [
  { id: 1, name: "Café", amount: 4, date: "2026-12-01", accountId: 1, section: "variable" },
  { id: 2, name: "Café", amount: 4, date: "2026-12-01", accountId: null, section: "variable" },
  { id: 3, name: "Pago", amount: 50, date: "", accountId: 2, section: "transferencia", transferGroupId: 9 },
  { id: 4, name: "Sin monto", amount: null, date: "", accountId: null, section: "variable" },
] }] };
const groups = reviewGroups(state, fakeDupes);
assert.deepEqual(groups.map(g => [g[0], g[2].length]), [["duplicados", 1], ["sin-cuenta", 1], ["sin-fecha", 1]]);
assert.equal(groups[1][2][0][0].monthLabel, "Dic 2026");
assert.equal(groups[2][2][0][0].id, 3, "a dated-less transfer still needs a date");
assert.equal(pendingCount(groups), 3);

const t = trendTotals([
  { ingreso: 1000, fijo: 400, variable: 300, ahorro: 100, deuda: 100, flow: 100, hasData: true },
  { ingreso: 800, fijo: 400, variable: 500, ahorro: 0, deuda: 0, flow: -100.5, hasData: true },
  { ingreso: 0, fijo: 0, variable: 0, ahorro: 0, deuda: 0, flow: 0, hasData: false },
]);
assert.equal(t.months, 2);
assert.equal(t.total.ingreso, 1800);
assert.equal(t.total.flow, -0.5);
assert.equal(t.average.variable, 400);
assert.equal(t.negative, 1);
assert.deepEqual(trendTotals([]).average.flow, 0);

assert.equal(payoffLabel([{ monthsToPayoff: 3 }, { monthsToPayoff: 12 }, {}], 10), 12);
assert.equal(payoffLabel([{}], 10), "Nunca");
assert.equal(payoffLabel([], 0), "Sin pagos");
assert.deepEqual(monthRange(2026, 2), { min: "2026-02-01", max: "2026-02-28" });
assert.deepEqual(monthRange(2024, 2).max, "2024-02-29");
assert.deepEqual(monthRange(2026, 12), { min: "2026-12-01", max: "2026-12-31" });
assert.equal(monthRange(null, 3).min, undefined);
console.log("PASS movimientos");
