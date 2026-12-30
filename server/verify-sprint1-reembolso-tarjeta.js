/**
 * Sprint I (30 dic 2026) · AUD-014: un ingreso (reembolso, devolución,
 * cashback) anotado en una cuenta tarjeta baja lo que se debe, no lo sube.
 * Cuentas (accountEffect), Mapa/Liquidez (accountDelta) y el patrimonio.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { accountEffect } from "./financeBalances.js";
import { accountDelta } from "../src/financialMap.js";

const reembolso = { section: "ingreso", amount: 50, accountId: 2 };
assert.equal(accountEffect(reembolso, true), -5000, "tarjeta: el reembolso es un abono");
assert.equal(accountEffect(reembolso, false), 5000, "banco: el ingreso suma");
assert.equal(accountDelta({ kind: "tarjeta" }, reembolso), -5000);
assert.equal(accountDelta({ kind: "banco" }, reembolso), 5000);
assert.equal(accountEffect({ section: "variable", amount: 20 }, true), 2000, "una compra con tarjeta sigue subiendo lo debido");

const model = {
  household: { id: 1, name: "QA" },
  settings: { monthChoice: "AUTO", extraPayment: null, strategy: "Avalancha", windowDays: 30, emergencyFund: null },
  months: [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic-2026", sortOrder: 1 }],
  accounts: [
    { id: 1, kind: "banco", name: "Banco", openingBalance: 1000, sortOrder: 1 },
    { id: 2, kind: "tarjeta", name: "Visa", openingBalance: 200, sortOrder: 2 },
  ],
  budgetLines: [], debts: [], debtPayments: [], manualPayments: [], categories: [], plans: [],
  txns: [{ id: 1, monthId: 1, week: 2, section: "ingreso", name: "Reembolso tienda", amount: 50, date: "2026-12-10", accountId: 2, sortOrder: 1 }],
};
const state = compute(model, new Date(2026, 11, 20));
const visa = state.accounts.rows.find((a) => a.name === "Visa");
assert.equal(visa.balance, 150, "Visa debía $200 y un reembolso de $50 la deja en $150");
assert.equal(visa.balanceToday, 150);
console.log("PASS sprint I reembolso en tarjeta: baja lo que se debe en Cuentas y en el Mapa");
