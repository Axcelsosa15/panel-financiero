/**
 * Sprint I (30 dic 2026): una sola cifra de «lo que debes» tras los pagos
 * anotados (AUD-001, AUD-005, AUD-006, AUD-080). Datos sintéticos.
 */
import assert from "node:assert/strict";
import { compute, monthsIfConstantPayment } from "./finance.js";
import { trazaPatrimonio } from "../src/trazaCuentas.js";

function model({ txns = [], debts = [], opening = 1000 } = {}) {
  return {
    household: { id: 1, name: "QA" },
    settings: { monthChoice: "AUTO", extraPayment: null, strategy: "Avalancha", windowDays: 30, emergencyFund: null },
    months: [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic-2026", sortOrder: 1 }],
    accounts: [{ id: 1, kind: "banco", name: "Banco", openingBalance: opening, sortOrder: 1 }],
    budgetLines: [], debts, debtPayments: [], manualPayments: [], categories: [], txns, plans: [],
  };
}
const pago = (id, name, amount, date = "2026-12-05") => ({ id, monthId: 1, week: 1, section: "deuda", name, amount, date, accountId: 1, sortOrder: id });

// AUD-001: banco $1,000 y deuda $200; pagar $150 deja el neto en $800.
{
  const debts = [{ id: 1, name: "Prestamo", currentBalance: 200, minPayment: 25, apr: 0.1, dueDay: 28, sortOrder: 1 }];
  const antes = compute(model({ debts }), new Date(2026, 11, 20));
  const despues = compute(model({ debts, txns: [pago(1, "Prestamo", 150)] }), new Date(2026, 11, 20));
  assert.equal(antes.balance.netWorthToday, 800);
  assert.equal(despues.balance.netWorthToday, 800, "pagar una deuda es neutro para el patrimonio");
  assert.equal(despues.balance.debts, 50);
  assert.equal(despues.debts.rows[0].owedAfterPayments, despues.debts.rows[0].balanceAfter);
  const traza = trazaPatrimonio(despues);
  assert.ok(!traza.filas.some((row) => row.diferencia), "sin «Diferencia sin explicar»");
  assert.equal(traza.cuadra, true, "la traza del patrimonio cuadra con la tarjeta");
  assert.equal(traza.total, 800);
}

// Invariante: cualquier pago (≤ saldo) deja el neto igual, al centavo.
for (let i = 1; i <= 200; i += 1) {
  const saldo = 1000 + (i * 7919) % 900000, pagado = 1 + (i * 104729) % saldo;
  const debts = [{ id: 1, name: "D", currentBalance: saldo / 100, minPayment: 10, apr: 0.2, dueDay: 28, sortOrder: 1 }];
  const antes = compute(model({ debts, opening: 20000 }), new Date(2026, 11, 20)).balance.netWorthToday;
  const despues = compute(model({ debts, opening: 20000, txns: [pago(1, "D", pagado / 100)] }), new Date(2026, 11, 20)).balance.netWorthToday;
  assert.equal(despues, antes, `saldo ${saldo / 100}, pago ${pagado / 100}`);
}

// AUD-005/006: un abono de $900 sobre $1,000 mueve la fecha de salida.
{
  const state = compute(model({
    debts: [{ id: 1, name: "Visa", currentBalance: 1000, minPayment: 50, apr: 0.24, dueDay: 20, sortOrder: 1 }],
    txns: [pago(1, "Visa", 900, "2026-12-10")],
  }), new Date(2026, 11, 16));
  const visa = state.debts.rows[0];
  assert.equal(visa.balanceAfter, 100);
  assert.equal(state.simulator.rows[0].balance, 100, "el simulador arranca del saldo tras el pago");
  assert.equal(state.simulator.months, 3, "independiente: $100 al 2 %/mes con $50 → 3 pagos");
  assert.equal(visa.monthlyInterest, 2, "interés sobre $100, no sobre $1,000");
  assert.equal(visa.monthsToPayoff, monthsIfConstantPayment(100, 0.24, 50), "el abono no se repite cada mes");
  assert.equal(visa.payoffBasis, "mínimo");
}

console.log("PASS sprint I saldo tras pago: patrimonio neutro al pagar (200 casos), traza que cuadra, simulador e interés desde el saldo tras el pago, plazo con el mínimo");
