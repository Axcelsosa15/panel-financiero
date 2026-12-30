/**
 * Sprint I (30 dic 2026) · AUD-022: «Presupuesto diario del plan» y «Margen
 * diario del plan» (Detalle) ya no bajan con cada gasto variable de hoy. El
 * gasto de hoy vuelve a sumarse antes de repartir entre los días que quedan,
 * contando hoy, como hace Hoy. Usa el cálculo real. Datos sintéticos.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { presupuestoRitmo, ritmoDisponible } from "../src/simple/hoyResumen.js";

const today = new Date(2026, 11, 16); // quedan 16 días contando hoy
const model = (txns) => ({
  household: { id: 1, name: "QA" },
  settings: { monthChoice: "AUTO", extraPayment: null, strategy: "Avalancha", windowDays: 30, emergencyFund: null },
  months: [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic-2026", sortOrder: 1 }],
  accounts: [], debts: [], categories: [], plans: [], manualPayments: [], debtPayments: [],
  budgetLines: [{ id: 1, group: "variable", name: "QA Comida", monthlyAmount: 3100, week: null, sortOrder: 1 }],
  txns: [{ id: 1, monthId: 1, week: 1, section: "ingreso", name: "QA Pago", amount: 4000, date: "2026-12-01", sortOrder: 1 },
    { id: 2, monthId: 1, week: 2, section: "variable", name: "QA Comida", amount: 1000, date: "2026-12-10", sortOrder: 2 }, ...txns],
});
const gasto = (id, monto, fecha = "2026-12-16") => ({ id, monthId: 1, week: 3, section: "variable", name: "QA Comida", amount: monto, date: fecha, sortOrder: id });
const hoy = (state) => {
  const d = ritmoDisponible(state);
  return presupuestoRitmo({ budget: d.budget, left: d.left }, state.kpis.remaining, d.gastadoHoy).porDia;
};

const antes = compute(model([]), today);
assert.equal(antes.kpis.remaining, 16);
assert.equal(antes.kpis.dailyBudget, 2100 / 16, "$2,100 que quedan entre 16 días");
const despues = compute(model([gasto(3, 100)]), today);
assert.equal(despues.kpis.dailyBudget, 2100 / 16, "un gasto de hoy no encoge el diario de hoy");
assert.equal(despues.kpis.dailyFree, antes.kpis.dailyFree, "ni el margen diario");
assert.equal(Math.round(despues.kpis.dailyBudget * 100) / 100, hoy(despues), "Detalle y Hoy dan lo mismo");
assert.equal(Math.round(antes.kpis.dailyBudget * 100) / 100, hoy(antes));
// Un gasto de ayer sí cuenta: mañana el diario se recalcula sin él.
const ayer = compute(model([gasto(3, 100, "2026-12-15")]), today);
assert.equal(ayer.kpis.dailyBudget, 2000 / 16, "lo de ayer ya salió del plan");
// Un gasto futuro anotado no se suma de vuelta.
assert.equal(compute(model([gasto(3, 100, "2026-12-20")]), today).kpis.dailyBudget, 2000 / 16);
console.log("PASS sprint1 diario de Detalle: el gasto de hoy no encoge el día; coincide con Hoy");
