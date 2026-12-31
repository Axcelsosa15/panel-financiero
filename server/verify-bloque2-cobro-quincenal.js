// AUD-025 (bloque 2): con cobro quincenal, cada cheque se reparte en sus dos
// semanas (decisión de Axcel del 30 de diciembre). Antes, la semana sin
// cheque contaba «sin ingreso» y el gasto semanal y las semanas de fondo
// quedaban en «Sin datos» para siempre.
import assert from "node:assert/strict";
import { closedWeeks, financialStages } from "../src/etapas.js";

const DAY = 86400000;
const shift = (iso, days) => new Date(Date.parse(iso + "T00:00:00Z") + days * DAY).toISOString().slice(0, 10);
const base = { today: "2026-12-30", ledger: [], debts: { rows: [] }, settings: { emergencyFund: 5200 } };
const four = closedWeeks(base);
assert.equal(four.length, 4);
const starts = [shift(four[0].start, -7), ...four.map(w => w.start)];

const withIncome = (incomeWeeks, amount) => ({
  ...base,
  ledger: [{ transactions: [
    ...incomeWeeks.map(i => ({ date: starts[i], section: "ingreso", amount })),
    ...starts.slice(1).map(start => ({ date: shift(start, 2), section: "variable", amount: 400 })),
  ] }],
});

// Cheque de $800 cada dos viernes: la semana anterior, la 2 y la 4.
const quincena = financialStages(withIncome([0, 2, 4], 800));
assert.equal(quincena.recorded, 4, "las 4 semanas tienen ingreso: la mitad del cheque cubre la semana siguiente");
assert.deepEqual(quincena.weeks.map(w => w.income), [400, 400, 400, 400]);
assert.deepEqual(quincena.weeks.map(w => w.flow), [0, 0, 0, 0]);
assert.equal(quincena.weeklySpend, 400);
const proteccion = quincena.stages.find(s => s.name === "Protección").criteria[0];
assert.equal(proteccion.result, "ok", "$5,200 de fondo son 13 semanas de $400");

// Con el cheque en las semanas 1 y 3 también se reparte.
const impar = financialStages(withIncome([1, 3], 800));
assert.equal(impar.recorded, 4);
assert.deepEqual(impar.weeks.map(w => w.income), [400, 400, 400, 400]);

// Quien cobra cada semana no cambia, y un cheque semanal que falta sigue faltando.
const semanal = financialStages(withIncome([0, 1, 2, 3, 4], 400));
assert.deepEqual(semanal.weeks.map(w => w.income), [400, 400, 400, 400]);
assert.ok(semanal.weeks.every(w => !w.cheque));
const falta = financialStages(withIncome([0, 1, 2, 4], 400));
assert.equal(falta.recorded, 3, "un cheque semanal que falta no lo tapa el de al lado");
assert.equal(falta.weeklySpend, null);

console.log("PASS bloque 2 cobro quincenal: cada cheque cubre sus dos semanas; el cobro semanal no cambia");
