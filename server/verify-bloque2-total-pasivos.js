// Total de Pasivos (bloque 2): usa el saldo tras los pagos ya anotados, la
// misma cifra que el patrimonio desde #713 (decisión de Axcel del 30 de
// diciembre). Antes, «Saldo total» de Pasivos y el héroe sumaban el saldo
// guardado: tras pagar $300, Pasivos decía $3,900 y el patrimonio $3,600.
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { encabezadoDeudas } from "../src/simple/deudasEncabezado.js";

const today = new Date(2026, 11, 20);
const m = structuredClone(seedToModel(initialData(today)));
const month = m.months[0];
m.accounts = [{ id: 1, kind: "banco", name: "Banco QA", openingBalance: 5000, sortOrder: 1 }];
m.debts = [
  { id: 1, name: "Tarjeta", currentBalance: 900, minPayment: 40, apr: 0.29, dueDay: 10, sortOrder: 1 },
  { id: 2, name: "Préstamo", currentBalance: 3000, minPayment: 120, apr: 0.08, dueDay: 12, sortOrder: 2 },
  { id: 3, name: "Saldada", currentBalance: 0, minPayment: 0, apr: 0.2, dueDay: 5, sortOrder: 3 },
];
m.txns = [{ id: 1, monthId: month.id, week: 1, section: "deuda", name: "Préstamo", amount: 300, date: "2026-12-04", accountId: 1, sortOrder: 1 }];
const state = compute(m, today);
const { debts, balance } = state;

assert.equal(debts.rows.find(d => d.name === "Préstamo").owedAfterPayments, 2700);
assert.equal(balance.debts, 3600, "el patrimonio ya resta el pago");
assert.equal(debts.totalBalance, 3600, "«Saldo total» de Pasivos: $900 + $2,700, no el saldo guardado");
assert.equal(debts.activeTotalBalance, 3600);
const heroe = encabezadoDeudas({ ...state, settings: { strategy: "Avalancha" }, today: "2026-12-20" });
assert.equal(heroe.total, 3600, "el héroe de Pasivos dice lo mismo que el patrimonio");

// Si el motor no puede afirmar el saldo tras el pago (sin pagos), queda el guardado.
const sinPagos = structuredClone(m);
sinPagos.txns = [];
assert.equal(compute(sinPagos, today).debts.totalBalance, 3900);

console.log("PASS bloque 2 total de Pasivos: saldo tras el pago, igual que el patrimonio");
