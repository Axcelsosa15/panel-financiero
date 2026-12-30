/**
 * Fase 1 · PF-AUDIT-004: pagar la tarjeta con «Transferir» (banco → cuenta
 * tarjeta) cuenta como pago de la deuda ligada a esa tarjeta. Antes la deuda
 * salía atrasada, Próximos volvía a pedir el mínimo y el patrimonio bajaba en
 * lo pagado. Si además anotaste el mismo pago con «Pagar deuda», cuenta una
 * sola vez y sigue el aviso. Datos inventados; no toca datos reales.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { debtPaymentView } from "./ledgerRules.js";
import { stampBalanceAnchor } from "../src/debtBalanceAnchor.js";

const hoy = new Date(2026, 11, 20);
const HEX = (c) => c.repeat(32);
const deuda = (extra = {}) => ({ id: 1, name: "Visa", debtType: "Tarjeta", originalBalance: 300, currentBalance: 200, apr: 0.2, minPayment: 25, dueDay: 15, status: null, notes: null, overdueOverride: null, overdueMonths: null, plan: null, sortOrder: 1, ...extra });
const transferencia = (grupo, monto, fecha, hacia = 2, extra = {}) => [
  { id: grupo * 10, creationId: HEX(String(grupo % 10)), monthId: 1, week: 1, section: "transferencia", name: "→ Visa", date: fecha, amount: monto, accountId: 1, transferGroupId: grupo, transferLeg: "out", sortOrder: grupo * 10 },
  { id: grupo * 10 + 1, creationId: HEX("abcdef"[grupo % 6]), monthId: 1, week: 1, section: "transferencia", name: "← Banco", date: fecha, amount: monto, accountId: hacia, transferGroupId: grupo, transferLeg: "in", sortOrder: grupo * 10 + 1, ...extra },
];
function hogar({ txns, debts = [deuda()], accounts } = {}) {
  return {
    household: { id: 1, name: "QA" },
    settings: { monthChoice: "AUTO", extraPayment: null, strategy: "Avalancha", windowDays: 30, emergencyFund: null },
    months: [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic-2026", sortOrder: 1 }],
    accounts: accounts || [
      { id: 1, kind: "banco", name: "Banco", openingBalance: 1000, sortOrder: 1 },
      { id: 2, kind: "tarjeta", name: "Visa", openingBalance: 200, sortOrder: 2 },
    ],
    budgetLines: [], debtPayments: [], manualPayments: [], categories: [], plans: [], savings: [],
    debts, txns,
  };
}
const fila = (state) => state.debts.rows.find((row) => row.name === "Visa");
const pideMinimo = (state) => state.upcoming.rows.some((row) => row.name === "Visa" && row.status !== "Pagado ✓" && Number(row.remaining) > 0 && String(row.dueDate || row.date || "").startsWith("2026-12"));

// 1. El caso del informe: tarjeta y deuda «Visa» con el mismo nombre, transferencia de $150 el 5 dic.
{
  const state = compute(hogar({ txns: transferencia(1, 150, "2026-12-05") }), hoy);
  const visa = fila(state);
  assert.equal(state.accounts.rows.find((a) => a.name === "Visa").balance, 50, "Cuentas: la tarjeta debe $50, como antes");
  assert.equal(visa.overdue, false, "la deuda no sale atrasada");
  assert.equal(visa.actualPaymentThisMonth, 150, "la transferencia cuenta como pago");
  assert.equal(visa.balanceAfter, 50, "saldo tras el pago");
  assert.equal(state.balance.liquidToday, 850);
  assert.equal(state.balance.netWorthToday, 800, "el patrimonio no baja por pagar la tarjeta");
  assert.equal(pideMinimo(state), false, "Próximos no vuelve a pedir el mínimo del ciclo cubierto");
  console.log("ok  transferir $150 a la tarjeta paga la deuda «Visa»: sin atraso, saldo $50, neto $800");
}

// 2. Liga explícita (deuda ligada a la tarjeta con otro nombre) también cuenta.
{
  const state = compute(hogar({ txns: transferencia(1, 150, "2026-12-05"), debts: [deuda({ name: "Tarjeta Visa", accountId: 2 })] }), hoy);
  const visa = state.debts.rows.find((row) => row.name === "Tarjeta Visa");
  assert.equal(visa.actualPaymentThisMonth, 150);
  assert.equal(visa.overdue, false);
  assert.equal(state.balance.netWorthToday, 800);
  console.log("ok  la deuda ligada a la tarjeta con otro nombre recibe el pago");
}

// 3. Transferencia y «Pagar deuda» por lo mismo: se cuenta una sola vez y queda el aviso.
{
  const doble = [...transferencia(1, 150, "2026-12-05"), { id: 99, creationId: HEX("9"), monthId: 1, week: 1, section: "deuda", name: "Visa", date: "2026-12-05", amount: 150, accountId: 1, sortOrder: 99 }];
  const state = compute(hogar({ txns: doble }), hoy);
  const visa = fila(state);
  assert.equal(visa.actualPaymentThisMonth, 150, "el mismo pago por dos caminos cuenta una vez");
  const riesgos = Object.values(state).find((v) => v && typeof v === "object" && Array.isArray(v.transferPayoffRisks))?.transferPayoffRisks;
  assert.equal(riesgos?.length, 1, "sigue el aviso de pago anotado dos veces");
  console.log("ok  transferencia + «Pagar deuda» del mismo monto: un solo pago y aviso");
}

// 4. Lo que no es pagar esa deuda no cambia.
{
  const otraCuenta = [{ id: 3, kind: "banco", name: "Ahorro", openingBalance: 0, sortOrder: 3 }];
  const accounts = [{ id: 1, kind: "banco", name: "Banco", openingBalance: 1000, sortOrder: 1 }, { id: 2, kind: "tarjeta", name: "Visa", openingBalance: 200, sortOrder: 2 }, ...otraCuenta];
  const aBanco = compute(hogar({ txns: transferencia(1, 150, "2026-12-05", 3), accounts }), hoy);
  assert.equal(fila(aBanco).actualPaymentThisMonth, 0, "una transferencia entre bancos no paga la deuda");
  const dosDeudas = compute(hogar({ txns: transferencia(1, 150, "2026-12-05"), debts: [deuda(), deuda({ id: 2, sortOrder: 2 })] }), hoy);
  assert.ok(dosDeudas.debts.rows.every((row) => row.actualPaymentThisMonth === 0), "con dos deudas «Visa» no se adivina a cuál va");
  const ligadaOtra = compute(hogar({ txns: transferencia(1, 150, "2026-12-05"), debts: [deuda(), deuda({ id: 2, name: "Otra", accountId: 2, sortOrder: 2 })] }), hoy);
  assert.equal(fila(ligadaOtra).actualPaymentThisMonth, 0, "si la tarjeta está ligada a otra deuda, el pago es de esa");
  assert.equal(ligadaOtra.debts.rows.find((row) => row.name === "Otra").actualPaymentThisMonth, 150);
  const futura = compute(hogar({ txns: transferencia(1, 150, "2026-12-28") }), hoy);
  assert.equal(fila(futura).actualPaymentThisMonth, 0, "una transferencia con fecha futura todavía no es un pago hecho");
  const huerfana = compute(hogar({ txns: [transferencia(1, 150, "2026-12-05")[1]] }), hoy);
  assert.equal(fila(huerfana).actualPaymentThisMonth, 0, "una pata «entra» sin su salida no se toma como pago");
  console.log("ok  entre bancos, deuda ambigua, liga a otra deuda, fecha futura y pata suelta no cuentan");
}

// 5. La vista no toca los movimientos guardados ni las cuentas.
{
  const txns = transferencia(1, 150, "2026-12-05");
  const copia = structuredClone(txns);
  const vista = debtPaymentView(txns, { debts: [deuda()], accounts: hogar({ txns }).accounts });
  assert.deepEqual(txns, copia, "no muta los movimientos");
  const pago = vista.find((t) => t.id === 11);
  assert.equal(pago.section, "deuda");
  assert.equal(pago.name, "Visa");
  assert.equal(pago.transferGroupId, undefined);
  assert.equal(pago.creationId, txns[1].creationId, "conserva la identidad para el ancla del saldo");
  assert.equal(vista.find((t) => t.id === 10), txns[0], "la salida del banco queda igual");
  console.log("ok  la vista de pagos no muta lo guardado");
}
// 6. Reescribir el saldo de la deuda después de la transferencia no resta el pago otra vez.
{
  const model = hogar({ txns: transferencia(1, 150, "2026-12-05") });
  model.debts[0].currentBalance = 50;
  stampBalanceAnchor(model.debts[0], model, "2026-12-20");
  const state = compute(model, hoy);
  assert.equal(fila(state).balanceAfter, 50, "el saldo de $50 ya incluye el pago por transferencia");
  assert.equal(state.balance.netWorthToday, 800);
  console.log("ok  el ancla del saldo reconoce el pago por transferencia");
}
console.log("PASS fase 1 · PF-AUDIT-004: pagar la tarjeta con «Transferir» paga su deuda una sola vez");
