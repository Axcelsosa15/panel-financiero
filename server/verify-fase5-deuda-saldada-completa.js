/**
 * PF-AUDIT-107: una deuda ya saldada (saldo anotado en 0 o a favor) no
 * cuenta como «Deuda incompleta» en Salud de los datos solo porque no
 * tiene APR o día límite. Es la misma regla que «Por completar»
 * (obligacionesIncompletas: «certainly closed, not unknown»).
 * Una deuda con saldo y sin APR sigue incompleta; un saldo vacío también.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { collectDataHealth } from "../src/dataHealth.js";

const today = new Date(2026, 11, 31);

function model(debts) {
  return {
    household: { id: 1, name: "QA" },
    settings: { monthChoice: "AUTO", extraPayment: null, strategy: "Avalancha", windowDays: 30, emergencyFund: 100 },
    months: [{ id: 1, year: 2026, month: 12, label: "Dic-2026", kind: "plan", sortOrder: 1 }],
    accounts: [{ id: 1, name: "Banco", kind: "banco", openingBalance: 500, sortOrder: 1 }],
    categories: [{ id: 1, group: "ingreso", name: "Sueldo", sortOrder: 1 }],
    budgetLines: [{ id: 1, group: "ingreso", name: "Sueldo", monthlyAmount: 1000, week: null, sortOrder: 1 }],
    debts,
    debtPayments: [],
    manualPayments: [],
    txns: [],
    plans: [],
    investments: [],
    investmentAccounts: [],
    investmentGoals: [],
    savings: [],
    propFirms: [],
  };
}

const saldada = { id: 1, name: "Tienda (saldada)", currentBalance: 0, apr: null, minPayment: 0, dueDay: null, sortOrder: 1 };
const aFavor = { id: 2, name: "Tarjeta a favor", currentBalance: -15, apr: null, minPayment: null, dueDay: null, sortOrder: 2 };
const conSaldo = { id: 3, name: "Préstamo", currentBalance: 100, apr: null, minPayment: 20, dueDay: 10, sortOrder: 3 };
const sinSaldo = { id: 4, name: "Carro", currentBalance: null, apr: 0.1, minPayment: 50, dueDay: 5, sortOrder: 4 };

const grupo = (state) => collectDataHealth(state).groups.find((g) => g.id === "deudas-incompletas");

// 1. Solo deudas saldadas: el grupo no sale.
{
  const state = compute(model([saldada, aFavor]), today);
  const rows = state.debts.rows;
  assert.equal(rows.find((d) => d.id === 1).incomplete, false, "saldo $0 sin APR ni día no es incompleta");
  assert.equal(rows.find((d) => d.id === 2).incomplete, false, "saldo a favor no es incompleta");
  assert.equal(grupo(state), undefined, "sin grupo «Deudas incompletas» con solo deudas saldadas");
}

// 2. Con saldo y sin APR, o con saldo vacío: siguen incompletas.
{
  const state = compute(model([saldada, conSaldo, sinSaldo]), today);
  const rows = state.debts.rows;
  assert.equal(rows.find((d) => d.id === 1).incomplete, false);
  assert.equal(rows.find((d) => d.id === 3).incomplete, true, "saldo $100 sin APR sigue incompleta");
  assert.equal(rows.find((d) => d.id === 4).incomplete, true, "saldo vacío sigue incompleta");
  const g = grupo(state);
  assert.ok(g, "el grupo sale cuando hay deudas con saldo por completar");
  assert.deepEqual(g.items.map((i) => i.text).sort(), ["Carro", "Préstamo"]);
}

console.log("✓ PF-AUDIT-107: una deuda saldada no cuenta como incompleta");
