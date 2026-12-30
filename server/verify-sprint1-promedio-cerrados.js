/**
 * Sprint I (30 dic 2026) · AUD-018 (PF-AUDIT-021): el «Promedio de N meses» y
 * el aviso «N meses cerraron con flujo negativo» de Movimientos usan el mismo
 * criterio que Anual: solo meses cerrados y sin movimientos por confirmar.
 * Antes contaban el mes en curso. Usa el cálculo real. Datos sintéticos.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compute } from "./finance.js";
import { promedioCerrado, trendTotals } from "../src/movimientosStats.js";

const today = new Date(2026, 11, 16);
const meses = [[1, 10], [2, 11], [3, 12]].map(([id, month]) => ({ id, year: 2026, month, kind: "plan", label: `M${month}`, sortOrder: id }));
const t = (id, monthId, section, amount, date) => ({ id, monthId, week: 1, section, name: "QA " + section, amount, date, sortOrder: id });
const model = {
  household: { id: 1, name: "QA" },
  settings: { monthChoice: "AUTO", extraPayment: null, strategy: "Avalancha", windowDays: 30, emergencyFund: null },
  months: meses, accounts: [], debts: [], categories: [], plans: [], manualPayments: [], debtPayments: [], budgetLines: [],
  txns: [
    t(1, 1, "ingreso", 1000, "2026-10-01"), t(2, 1, "variable", 400, "2026-10-05"),
    t(3, 2, "ingreso", 1000, "2026-11-01"), t(4, 2, "variable", 600, "2026-11-05"),
    t(5, 3, "ingreso", 100, "2026-12-01"), t(6, 3, "variable", 300, "2026-12-05"),
  ],
};
const state = compute(model, today);
assert.equal(state.annual.average.flow, 500, "Anual: $500 de sobrante promedio en los 2 meses cerrados");
const viejo = trendTotals(state.annual.rows);
assert.equal(viejo.months, 3, "la tendencia sigue mostrando los 3 meses con datos");
const p = promedioCerrado(state.annual, state.today);
assert.equal(p.months, 2, "el promedio es de 2 meses cerrados");
assert.equal(p.average.flow, 500, "Movimientos y Anual dan el mismo sobrante promedio");
assert.equal(p.average.ingreso, 1000);
assert.equal(p.negative, 0, "diciembre va en negativo pero no ha cerrado");
// Un mes cerrado en negativo sí se cuenta.
model.txns.push(t(7, 2, "variable", 500, "2026-11-20"));
const conNegativo = promedioCerrado(compute(model, today).annual, "2026-12-16");
assert.equal(conNegativo.negative, 1, "noviembre cerró con flujo negativo");
// Detalle usa este promedio en la fila y en el aviso.
const detalle = readFileSync(new URL("../src/pages/Detalle.jsx", import.meta.url), "utf8");
assert.match(detalle, /Promedio de \{promedio\.months\} meses cerrados/);
assert.match(detalle, /promedio\.negative > 0/);
console.log("PASS sprint1 promedio de Movimientos: solo meses cerrados, como Anual");
