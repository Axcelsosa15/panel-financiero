/**
 * Sprint I (30 dic 2026) · AUD-045 (PF-AUDIT-029): la ventana de Próximos
 * (`windowDays`) es una preferencia de esa lista. Bajarla ya no recorta en
 * silencio Hoy «Lo próximo», el Calendario, la Liquidez de 14 días, el
 * «próximo pago» de Deudas ni Planificar. Datos sintéticos.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { upcomingBills } from "../src/simple/simpleModel.js";
import { buildCalendarEvents } from "../src/financialMap.js";
import { buildLiquidityTimeline } from "../src/liquidityTimeline.js";
import { nextDueDebt } from "../src/deudasStats.js";

const today = new Date(2026, 11, 30);
const model = (windowDays) => ({
  household: { id: 1, name: "QA" },
  settings: { monthChoice: "AUTO", extraPayment: null, strategy: "Avalancha", windowDays, emergencyFund: null },
  months: [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic-2026", sortOrder: 1 }, { id: 2, year: 2027, month: 1, kind: "plan", label: "Ene-2027", sortOrder: 2 }],
  accounts: [{ id: 1, kind: "banco", name: "Banco QA", openingBalance: 1000, sortOrder: 1 }],
  budgetLines: [], categories: [], txns: [], plans: [], manualPayments: [], debtPayments: [],
  // Vence el 5 de enero: a 6 días de hoy.
  debts: [{ id: 1, name: "QA Visa", currentBalance: 900, minPayment: 45, apr: 0.2, dueDay: 5, sortOrder: 1 }],
});
const visa = (rows) => (rows || []).filter((r) => r.name === "QA Visa").map((r) => [r.date, r.days, r.remaining]);

const largo = compute(model(30), today);
const corto = compute(model(5), today);
assert.deepEqual(visa(largo.upcoming.rows), [["2027-01-05", 6, 45]], "con 30 días Próximos lo lista");
assert.deepEqual(visa(corto.upcoming.rows), [], "Próximos sí respeta su ventana de 5 días");

let n = 0;
for (const [label, state] of [["ventana 30", largo], ["ventana 5", corto]]) {
  assert.deepEqual(visa(state.upcoming.dueRows), [["2027-01-05", 6, 45]], label + ": la fuente de vencimientos no se recorta");
  assert.deepEqual(upcomingBills(state, 7).map((b) => b.name), ["QA Visa"], label + ": Hoy «Lo próximo» (7 días)");
  const cal = buildCalendarEvents(state).filter((e) => e.kind === "due" && e.name === "QA Visa").map((e) => e.date);
  assert.deepEqual(cal, ["2027-01-05"], label + ": el Calendario pinta el vencimiento");
  const liq = buildLiquidityTimeline(state, 14);
  assert.equal(liq.excluded.due, 1, label + ": la Liquidez de 14 días avisa del vencimiento sin cuenta");
  assert.equal(liq.excluded.dueOut, 45, label);
  const next = nextDueDebt(state.debts.rows, state.today, state.upcoming.dueRows);
  assert.equal(next?.name, "QA Visa", label + ": Deudas «próximo pago»");
  n++;
}
// Las cifras de 7 y 15 días de Próximos no dependen de la ventana (ya era así).
assert.equal(corto.upcoming.sum7, largo.upcoming.sum7);
// Subir la ventana sigue alargando la fuente, como antes.
const ancho = compute(model(60), today);
assert.ok(ancho.upcoming.dueRows.length >= largo.upcoming.dueRows.length, "con 60 días la fuente es al menos la de 30");
assert.deepEqual(ancho.upcoming.dueRows, ancho.upcoming.rows, "con más de 30 días la fuente es la misma lista de Próximos");
console.log(`PASS sprint1 ventana de Próximos: ${n} ventanas; Hoy, Calendario, Liquidez y Deudas no se recortan`);
