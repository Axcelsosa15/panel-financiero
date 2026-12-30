/**
 * Sprint I (30 dic 2026): topes de saldo y centavos en deudas.
 * Cada bloque fija un hallazgo de docs/audit/master-audit-100.md con su
 * cálculo independiente. Datos sintéticos, sin tocar localStorage.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { montoSugerido } from "../src/debtPayment.js";
import { paycheckCashSchedule } from "../src/paycheck.js";

const today = new Date(2026, 11, 20);
function model({ txns = [], debts = [], accounts = [{ id: 1, kind: "banco", name: "Banco", openingBalance: 1000, sortOrder: 1 }] } = {}) {
  return {
    household: { id: 1, name: "QA" },
    settings: { monthChoice: "AUTO", extraPayment: null, strategy: "Avalancha", windowDays: 30, emergencyFund: null },
    months: [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic-2026", sortOrder: 1 }],
    accounts, budgetLines: [], debts, debtPayments: [], manualPayments: [], categories: [], txns, plans: [],
  };
}
const txn = (id, section, name, amount, extra = {}) => ({ id, monthId: 1, week: 1, section, name, amount, date: "2026-12-04", sortOrder: id, ...extra });

// AUD-003: gasto == ingreso en centavos no es «gasto por encima del ingreso».
for (const [income, fijo, variable, expected] of [[1500.11, 1000, 500.11, 0], [0.3, 0.1, 0.2, 0], [1500.11, 1000, 500.12, 1]]) {
  const state = compute(model({ txns: [txn(1, "ingreso", "Pago", income), txn(2, "fijo", "Renta", fijo), txn(3, "variable", "Comida", variable)] }), today);
  const alert = state.alerts.find((row) => row.title === "Gasto del mes por encima del ingreso");
  assert.equal(alert.count, expected, `${fijo}+${variable} vs ${income}`);
  if (expected) assert.match(alert.detail, /\$1,500\.12 vs ingreso \$1,500\.11/, "un exceso menor a $1 muestra centavos");
}

// AUD-002: el mínimo de una deuda saldada no cuenta en ratio ni alerta del 36 %.
{
  const state = compute(model({
    txns: [txn(1, "ingreso", "Pago", 1000)],
    debts: [
      { id: 1, name: "Saldada", currentBalance: 0, minPayment: 320, apr: 0.2, dueDay: 15, sortOrder: 1 },
      { id: 2, name: "Viva", currentBalance: 500, minPayment: 50, apr: 0.2, dueDay: 15, sortOrder: 2 },
    ],
  }), today);
  assert.equal(state.dashboard.totalMin, 50);
  assert.equal(state.debts.totalMin, 370, "la fila «todas» conserva el mínimo general");
  assert.ok(!state.suggestions.some((s) => s.includes("36%")), "sin alerta falsa del 36 %");
}

// AUD-007: atraso y pago sugerido nunca pasan de lo que se debe.
{
  const state = compute(model({
    debts: [
      { id: 1, name: "Vieja", currentBalance: 30, minPayment: 50, apr: 0, dueDay: 10, overdueMonths: 4, sortOrder: 1 },
      { id: 2, name: "Casi", currentBalance: 30, minPayment: 50, apr: 0, dueDay: 25, sortOrder: 2 },
    ],
  }), today);
  const vieja = state.debts.rows.find((d) => d.name === "Vieja"), casi = state.debts.rows.find((d) => d.name === "Casi");
  assert.equal(vieja.overdueAmount, 30, "4 × $50 sobre un saldo de $30 es un atraso de $30");
  assert.equal(montoSugerido(vieja), "30");
  assert.equal(montoSugerido(casi), "30");
  // Con un pago de $20 en el ciclo, queda $10 por pagar.
  const pagado = compute(model({
    txns: [txn(1, "deuda", "Vieja", 20, { accountId: 1, date: "2026-12-12", week: 2 })],
    debts: [{ id: 1, name: "Vieja", currentBalance: 30, minPayment: 50, apr: 0, dueDay: 10, overdueMonths: 4, sortOrder: 1 }],
  }), today).debts.rows[0];
  assert.ok(pagado.overdueAmount <= 10, `atraso tras pagar $20 de $30: ${pagado.overdueAmount}`);
  assert.ok(Number(montoSugerido(pagado) || 0) <= 10);
}

// AUD-008: Cheque / pronóstico no apartan 13 mínimos de una deuda de $60.
{
  const state = compute(model({
    debts: [{ id: 1, name: "Tienda", currentBalance: 60, minPayment: 50, apr: 0.2, dueDay: 25, sortOrder: 1 }],
  }), today);
  const { slots } = paycheckCashSchedule(state);
  const tienda = slots.filter((slot) => slot.ref?.tipo === "deuda" && slot.ref.id === 1);
  const total = tienda.reduce((sum, slot) => sum + slot.cents, 0);
  // Independiente: $60 → pago $50 (+$1.00 de interés al 20 %/12) → $11 → $11.18.
  assert.ok(total >= 6000 && total <= 6200, `reserva total ${total / 100}`);
  assert.equal(tienda.length, 2, "se para al cubrir el saldo");
}

// AUD-010: con APR empatado, «Mayor APR» es la deuda que ataca el simulador.
{
  const state = compute(model({
    debts: [
      { id: 1, name: "Grande", currentBalance: 5000, minPayment: 100, apr: 0.25, dueDay: 15, sortOrder: 1 },
      { id: 2, name: "Chica", currentBalance: 300, minPayment: 25, apr: 0.25, dueDay: 15, sortOrder: 2 },
    ],
  }), today);
  assert.equal(state.debts.highest.name, "Chica");
  assert.equal(state.simulator.rows[0].name, "Chica");
}

console.log("PASS sprint I deudas: centavos en la alerta de ingreso, mínimos de saldadas, atraso y pago sugerido con tope de saldo, reserva de Cheque que se detiene, desempate de APR");
