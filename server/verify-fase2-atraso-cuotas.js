/**
 * PF-AUDIT-011 · Una deuda con plan de cuotas y meses de atraso también aparta
 * el atraso en Cheque (y por eso en Para gastar y el pronóstico).
 *
 * Antes, la rama del plan de cuotas terminaba en `continue` y se saltaba el
 * bloque del atraso: con 2 meses atrasados y un plan de 2 cuotas de $150.00,
 * Cheque solo reservaba la cuota del ciclo y no avisaba.
 * Datos inventados.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { planPaycheck, paycheckDefaults, paycheckCashSchedule } from "../src/paycheck.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const today = new Date(2026, 11, 5);
const plan = { repeat: true, parts: [{ date: "2026-12-10", amount: 150 }, { date: "2026-12-25", amount: 150 }] };

function model(debt, txns = []) {
  const m = seedToModel(initialData(today));
  m.months = [{ id: 1, year: 2026, month: 12, label: "Dic 2026", kind: "plan", sortOrder: 1 }];
  m.accounts = [{ id: 1, name: "Banco", kind: "banco", openingBalance: 3000, sortOrder: 1 }];
  m.budgetLines = [];
  m.debts = [{ id: 1, name: "Auto", currentBalance: 5000, apr: 0, minPayment: 300, dueDay: 25, sortOrder: 1, ...debt }];
  m.txns = txns;
  return m;
}
function cheque(m, payday) {
  const s = compute(m, today);
  return planPaycheck(s, { ...paycheckDefaults(s), payday, net: "0", essentials: "0", weekly: "0", floor: "0", extra: "0" });
}
const reservedFor = (m, until) => {
  const { events } = paycheckCashSchedule(compute(m, today));
  let total = 0;
  for (const [date, items] of events) if (date <= until) for (const item of items) if (String(item.name).includes("Auto")) total += item.amount; // los eventos ya van en centavos
  return total / 100;
};

// Sin plan: el atraso se aparta hoy y sale el aviso (así funcionaba ya).
const sinPlan = cheque(model({ overdueMonths: 2 }), "2026-12-12");
assert.equal(sinPlan.due, 600, "sin plan: se apartan los dos meses de atraso");
assert.ok(sinPlan.warnings.some((w) => w.includes("Auto lleva 2 meses atrasado")), "sin plan: aviso de atraso");

// Con plan y atraso: atraso + la cuota del 10 dic hasta el cobro del 12.
const conPlan = cheque(model({ overdueMonths: 2, plan }), "2026-12-12");
assert.equal(conPlan.due, 750, "con plan: el atraso ($600.00) más la cuota del 10 dic ($150.00)");
assert.ok(conPlan.warnings.some((w) => w.includes("Auto lleva 2 meses atrasado")), "con plan: el aviso de atraso no se pierde");

// Hasta fin de mes: atraso + las dos cuotas del ciclo, como sin plan.
{
  const mes = reservedFor(model({ overdueMonths: 2, plan }), "2026-12-31");
  const mesSinPlan = reservedFor(model({ overdueMonths: 2 }), "2026-12-31");
  assert.equal(mes, 900, "con plan: $900.00 hasta el 31 dic");
  assert.equal(mes, mesSinPlan, "con y sin plan apartan lo mismo en el mes");
}

// Sin atraso, el plan aparta solo sus cuotas, como antes.
const alDia = cheque(model({ overdueMonths: 0, plan }), "2026-12-12");
assert.equal(alDia.due, 150, "al día: solo la cuota del 10 dic");
assert.ok(!alDia.warnings.some((w) => w.includes("atrasado")), "al día: sin aviso");

// Un pago anotado no se descuenta dos veces: $100.00 el 3 dic baja el total una sola vez.
const pago = [{ id: 1, monthId: 1, week: 1, section: "deuda", name: "Auto", amount: 100, date: "2026-12-03", accountId: 1, sortOrder: 1 }];
const conPago = cheque(model({ overdueMonths: 2, plan }, pago), "2026-12-12");
const sinPlanConPago = cheque(model({ overdueMonths: 2 }, pago), "2026-12-12");
assert.equal(sinPlanConPago.due, 500, "sin plan: el pago baja el atraso una vez");
assert.equal(conPago.due, 650, "con plan: el pago baja el atraso una vez y la cuota del 10 dic sigue");

// Atraso manual: se respeta el restante anotado.
const manual = cheque(model({ overdueMonths: 2, overdueOverride: 75, plan }), "2026-12-12");
assert.equal(manual.due, 225, "con plan: atraso manual $75.00 más la cuota del 10 dic");

// El ciclo del mes ya vencido no se aparta dos veces (revisión de #747): el
// 26 dic, con el mínimo del 25 sin pagar, el atraso del ciclo es el mismo
// dinero que las cuotas de diciembre del plan.
const dia26 = new Date(2026, 11, 26);
const cheque26 = (debt) => {
  const s = compute(model(debt), dia26);
  return planPaycheck(s, { ...paycheckDefaults(s), payday: "2026-12-31", net: "0", essentials: "0", weekly: "0", floor: "0", extra: "0" });
};
assert.equal(cheque26({}).due, 300, "sin plan: el ciclo vencido se aparta una vez");
assert.equal(cheque26({ plan }).due, 300, "con plan: las dos cuotas de diciembre, sin contar el ciclo otra vez como atraso");
assert.equal(cheque26({ overdueMonths: 2 }).due, 600, "sin plan: dos meses de atraso, el de diciembre incluido");
assert.equal(cheque26({ overdueMonths: 2, plan }).due, 600, "con plan: noviembre como atraso y las cuotas de diciembre");

console.log("ok  verify-fase2-atraso-cuotas");
