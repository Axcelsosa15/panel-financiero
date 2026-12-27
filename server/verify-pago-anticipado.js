/**
 * Pagar unos días antes de que cambie el mes cubre el vencimiento que sigue,
 * sin esconder un mes que de verdad falta.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { pagosFijos } from "../src/simple/pagosFijos.js";
import { planPaycheck } from "../src/paycheck.js";

const base = seedToModel(initialData(new Date(2026, 11, 24)));
const mesDe = (date) => base.months.find((m) => m.year === Number(date.slice(0, 4)) && m.month === Number(date.slice(5, 7))).id;
const dia = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
const semana = (date) => Math.min(4, Math.ceil(Number(date.slice(8)) / 7));

/** pagos: [fecha, monto] */
function deuda(hoy, pagos, extra = {}) {
  const m = structuredClone(base);
  m.accounts = [{ id: 1, name: "Banco", kind: "banco", openingBalance: 5000, sortOrder: 1 }];
  m.debts = [{ id: 1, name: "Tarjeta X", currentBalance: 1000, minPayment: 50, apr: 0.2, dueDay: 1, sortOrder: 1, ...extra }];
  m.txns = pagos.map(([date, amount], i) => ({ id: i + 1, monthId: mesDe(date), week: semana(date), section: "deuda", name: "Tarjeta X", date, amount, paid: 1, accountId: 1, sortOrder: i + 1 }));
  return compute(m, dia(hoy));
}
const fila = (s) => s.debts.rows[0];

// Lo que falló: pagó el 29 dic lo del 1 ene y el 2 ene salía atrasada.
{
  const antes = deuda("2026-12-30", [["2026-12-29", 50]]);
  assert.equal(fila(antes).paymentStatus, "Pagado ✓", "el 1 ene ya está pagado");
  assert.equal(fila(antes).overdue, false);
  assert.equal(antes.upcoming.rows.find((r) => r.date === "2027-01-01").status, "Pagado ✓");
  const despues = deuda("2027-01-02", [["2026-12-29", 50]]);
  assert.equal(fila(despues).overdue, false);
  assert.equal(fila(despues).paidInCycle, 50);
  assert.equal(fila(despues).paymentThisMonth, 0, "el gasto sigue siendo de diciembre");
}
// Quien siempre paga antes: cada pago cubre un solo mes, y el que falta se ve.
{
  const pagos = [["2026-12-29", 50], ["2027-01-29", 50], ["2027-02-26", 50]];
  assert.equal(fila(deuda("2027-02-02", pagos)).overdue, false);
  assert.equal(fila(deuda("2027-03-02", pagos)).overdue, false);
  assert.equal(fila(deuda("2027-04-02", pagos)).overdue, true, "abril no se pagó");
  assert.equal(fila(deuda("2027-04-02", pagos)).overdueAmount, 50);
}
// Un pago atrasado cubre su mes, no el siguiente.
{
  const pagos = [["2026-12-01", 50], ["2027-01-29", 50]];
  assert.equal(fila(deuda("2027-01-30", pagos)).overdue, false);
  assert.equal(fila(deuda("2027-02-02", pagos)).overdue, true, "el 29 ene pagó enero; febrero falta");
}
// Primero completa su mes; solo lo que sobra se adelanta.
{
  const pagos = [["2026-12-01", 50], ["2027-01-05", 30], ["2027-01-29", 50]];
  const s = deuda("2027-02-02", pagos);
  assert.equal(fila(s).paidInCycle, 30);
  assert.equal(fila(s).overdueAmount, 20);
}
// Fuera de los 7 días no se adelanta.
assert.equal(fila(deuda("2027-01-02", [["2026-12-01", 50], ["2026-12-20", 50]])).overdue, true);
// Día 5: el 29 dic está a 7 días, el 28 a 8.
assert.equal(fila(deuda("2027-01-06", [["2026-12-05", 50], ["2026-12-29", 50]], { dueDay: 5 })).overdue, false);
assert.equal(fila(deuda("2027-01-06", [["2026-12-05", 50], ["2026-12-28", 50]], { dueDay: 5 })).overdue, true);
// Con meses de atraso anotados, el pago va al atraso.
{
  const s = deuda("2027-01-02", [["2026-12-29", 50]], { overdueMonths: 2 });
  assert.equal(fila(s).overdueAmount, 100);
}

// Evidencia por acreedor: solo pagos efectivos, importe atribuido, origen y vencimiento.
for (const hoy of ["2026-12-30", "2027-01-02"]) {
  const s = deuda(hoy, [["2026-12-01", 50], ["2026-12-29", 50.01]]);
  assert.deepEqual(fila(s).earlyPaymentEvidence, [{
    txnId: 2, monthId: mesDe("2026-12-29"), date: "2026-12-29", due: "2027-01-01", amount: 50.01,
  }]);
  assert.equal(fila(s).actualPaid, 100.01, "no se duplica el pago en importes reales");
}
const partial = deuda("2027-02-02", [["2026-12-01", 50], ["2027-01-05", 30.01], ["2027-01-29", 50]]);
assert.equal(fila(partial).earlyPaymentEvidence[0].amount, 30.01);
assert.equal(fila(partial).paidInCycle, 30.01);
assert.equal(fila(partial).overdueAmount, 19.99);
for (const day of [28, 29, 30]) {
  const s = deuda("2027-01-06", [["2026-12-05", 50], [`2026-12-${day}`, 50]], { dueDay: 5 });
  assert.equal(fila(s).earlyPaymentEvidence.length, day === 28 ? 0 : 1, "8/7/6 días");
}
assert.deepEqual(fila(deuda("2026-12-28", [["2026-12-29", 50]])).earlyPaymentEvidence, [], "futuro no es pago confirmado");
assert.deepEqual(fila(deuda("2027-01-02", [["2026-12-29", 50]], { overdueMonths: 2 })).earlyPaymentEvidence, []);
assert.deepEqual(fila(deuda("2027-01-02", [["2026-12-29", 50]], { plan: { installments: [] } })).earlyPaymentEvidence, []);

// Fijos: la renta pagada el 29 dic no sale vencida el 2 ene.
function renta(hoy, pagos) {
  const m = structuredClone(base);
  m.debts = [];
  m.accounts = [{ id: 1, name: "Banco", kind: "banco", openingBalance: 5000, sortOrder: 1 }];
  m.budgetLines = [{ id: 1, group: "fijo", name: "Renta", monthlyAmount: 900, dueDay: 1, week: null, sortOrder: 1 }];
  m.txns = pagos.map(([date, amount], i) => ({ id: i + 1, monthId: mesDe(date), week: semana(date), section: "fijo", name: "Renta", date, amount, paid: 1, accountId: 1, sortOrder: i + 1 }));
  return compute(m, dia(hoy));
}
{
  const pagos = [["2026-12-29", 900]];
  assert.equal(pagosFijos(renta("2026-12-30", pagos)).vencidos, 0);
  assert.equal(pagosFijos(renta("2027-01-02", pagos)).items[0].estado, "pagado");
  assert.equal(pagosFijos(renta("2027-02-02", pagos)).items[0].estado, "vencido");
  assert.equal(renta("2026-12-30", pagos).upcoming.rows.find((r) => r.date === "2027-01-01").status, "Pagado ✓");
}

// Cheque no vuelve a reservar lo que ya se pagó por adelantado.
const input = (payday) => ({ payday, cash: "4000", net: "1000", essentials: "0", weekly: "0", floor: "0", extra: "0", hours: "0", hourlyNet: "0" });
const salidas = (plan, nombre) => {
  assert.equal(plan.error, undefined, plan.error);
  return (plan.events || plan.timeline || []).flatMap((e) => (e.items || []).filter((i) => i.name.includes(nombre)).map((i) => [e.date, i.amount]));
};
for (const [hacer, nombre] of [[renta, "Renta"], [deuda, "Tarjeta X"]]) {
  const monto = nombre === "Renta" ? 900 : 50;
  const vistas = [["2026-12-30", "2027-01-04"], ["2027-01-02", "2027-01-08"]];
  for (const [hoy, cobro] of vistas) {
    const fechas = salidas(planPaycheck(hacer(hoy, [["2026-12-29", monto]]), input(cobro)), nombre).map(([d]) => d);
    assert.ok(!fechas.some((d) => d <= "2027-01-31"), `${nombre} visto el ${hoy}: ${fechas}`);
  }
}
console.log("PASS pago anticipado: cubre el vencimiento que sigue y no esconde un mes sin pagar");
