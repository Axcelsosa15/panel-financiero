/**
 * Deudas saldadas y plazo por acreedor (revisión de Pasivos, 25 dic):
 *  - Una deuda saldada (saldo anotado en 0 o a favor) no tiene turno en
 *    avalancha ni en bola de nieve, ni sale como «Mayor APR» o «Menor saldo».
 *  - El héroe usa el mínimo de las deudas activas (L2-23), igual que activeTotalMin.
 *  - El plazo y el interés proyectado de cada deuda usan lo pagado este mes;
 *    si aún no hay pago, el mínimo (antes salían en «—»).
 */
import assert from "node:assert/strict";
import { compute, monthsIfConstantPayment } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { encabezadoDeudas } from "../src/simple/deudasEncabezado.js";

const today = new Date(2026, 11, 20);
const base = seedToModel(initialData(today));
const month = base.months[0];
const m = structuredClone(base);
m.accounts = [{ id: 1, kind: "banco", name: "Banco QA", openingBalance: 5000, sortOrder: 1 }];
m.debts = [
  { id: 1, name: "Tarjeta cara", currentBalance: 900, minPayment: 40, apr: 0.29, dueDay: 10, sortOrder: 1 },
  { id: 2, name: "Préstamo", currentBalance: 3000, minPayment: 120, apr: 0.08, dueDay: 12, sortOrder: 2 },
  { id: 3, name: "Saldada cara", currentBalance: 0, minPayment: 50, apr: 0.36, dueDay: 5, sortOrder: 3 },
  { id: 4, name: "A favor", currentBalance: -15, minPayment: 25, apr: 0.2, dueDay: 7, sortOrder: 4 },
  { id: 5, name: "Sin saldo", currentBalance: null, minPayment: 30, apr: 0.5, dueDay: 9, sortOrder: 5 },
];
m.txns = [{ id: 1, monthId: month.id, week: 1, section: "deuda", name: "Préstamo", amount: 300, date: "2026-12-04", accountId: 1, sortOrder: 1 }];
const state = compute(m, today);
const { debts } = state;
const row = (name) => debts.rows.find((d) => d.name === name);

// Turnos: solo las dos que deben.
assert.deepEqual(["Tarjeta cara", "Préstamo", "Saldada cara", "A favor", "Sin saldo"].map((n) => row(n).avalancheRank), [1, 2, null, null, null]);
assert.deepEqual(["Tarjeta cara", "Préstamo", "Saldada cara", "A favor", "Sin saldo"].map((n) => row(n).snowballRank), [1, 2, null, null, null]);
assert.equal(debts.highest.name, "Tarjeta cara", "la saldada al 36% no es la de mayor APR");
assert.equal(debts.smallest.name, "Tarjeta cara", "la de $0 y la de saldo a favor no son «Menor saldo»");

// Mínimos (L2-23): el héroe y activeTotalMin dejan fuera saldadas y sin saldo; totalMin sigue con todas.
assert.equal(debts.activeTotalMin, 40 + 120);
assert.equal(debts.totalMin, 40 + 120 + 50 + 25 + 30);
const heroe = encabezadoDeudas({ ...state, settings: { strategy: "Avalancha" }, today: "2026-12-20" });
assert.equal(heroe.minimo, debts.activeTotalMin, "el héroe y la página dicen el mismo mínimo");

// Plazo: con el mínimo si no hay pago este mes; con el pago si lo hay.
assert.equal(row("Tarjeta cara").paymentThisMonth, 0);
assert.equal(row("Tarjeta cara").monthsToPayoff, monthsIfConstantPayment(900, 0.29, 40));
assert.equal(row("Tarjeta cara").payoffBasis, "mínimo");
assert.ok(row("Tarjeta cara").projectedInterest > 0);
assert.equal(row("Préstamo").monthsToPayoff, monthsIfConstantPayment(3000, 0.08, 300));
assert.equal(row("Préstamo").payoffBasis, "pago del mes");
assert.equal(row("Sin saldo").monthsToPayoff, null, "sin saldo no hay plazo");
assert.equal(row("Sin saldo").payoffBasis, null);

// Sin mínimo ni pago: sigue sin plazo, como antes.
const sinMinimo = structuredClone(m);
sinMinimo.debts = [{ id: 9, name: "Sin mínimo", currentBalance: 500, minPayment: null, apr: 0.2, dueDay: 10, sortOrder: 1 }];
sinMinimo.txns = [];
assert.equal(compute(sinMinimo, today).debts.rows[0].monthsToPayoff, null);

console.log("PASS deudas saldadas sin turno; mínimo del héroe = activeTotalMin; plazo con el mínimo cuando no hay pago del mes");

// Saldo a favor (negativo): no resta del saldo total ni del patrimonio, y no da interés negativo.
assert.equal(debts.totalBalance, 900 + 3000, "el saldo a favor no resta del saldo total");
assert.equal(row("A favor").monthlyInterest, 0, "un saldo a favor no genera interés");
assert.equal(row("A favor").monthsToPayoff, 0, "nada que pagar: plazo 0");
assert.equal(row("A favor").projectedInterest, 0);
assert.ok(Math.abs(debts.interestMonth - (900 * 0.29 + 3000 * 0.08) / 12) < 1e-9, "interés del mes sin el saldo a favor");
assert.ok(Math.abs(debts.weightedApr - (900 * 0.29 + 3000 * 0.08) / 3900) < 1e-9);
assert.equal(state.balance.debts, 3900, "el patrimonio resta solo lo que se debe");
assert.equal(row("A favor").currentBalance, -15, "el saldo anotado se muestra tal cual");
console.log("PASS saldo a favor cuenta como 0 en totales, interés y patrimonio");

// APR ponderado: una deuda sin APR no cuenta como 0% (no saber la tasa no es pagar 0%).
const sinApr = structuredClone(m);
sinApr.debts = [
  { id: 1, name: "Con APR", currentBalance: 1000, minPayment: 40, apr: 0.24, dueDay: 10, sortOrder: 1 },
  { id: 2, name: "Sin APR", currentBalance: 3000, minPayment: 60, apr: null, dueDay: 12, sortOrder: 2 },
  { id: 3, name: "Cero anotado", currentBalance: 1000, minPayment: 20, apr: 0, dueDay: 14, sortOrder: 3 },
  { id: 4, name: "Saldada sin APR", currentBalance: 0, minPayment: 20, apr: null, dueDay: 14, sortOrder: 4 },
];
const sa = compute(sinApr, today).debts;
assert.ok(Math.abs(sa.weightedApr - 0.12) < 1e-9, `solo promedia las que tienen APR (0% anotado sí cuenta): ${sa.weightedApr}`);
assert.equal(sa.weightedAprMissing, 1, "una deuda con saldo no tiene APR; la saldada no cuenta");
const ninguna = structuredClone(m);
ninguna.debts = [{ id: 1, name: "Sin APR", currentBalance: 500, minPayment: 20, apr: null, dueDay: 10, sortOrder: 1 }];
assert.equal(compute(ninguna, today).debts.weightedApr, null, "sin ningún APR no hay promedio");
console.log("PASS APR ponderado sin contar deudas sin APR como 0%");
