/** Deudas en centavos exactos (B9 / TD20) y sin «-$0» en pantalla. */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { money, moneyWhole, pct } from "../src/format.js";
import { money as moneyDiario } from "../src/simple/simpleModel.js";

const today = new Date(2026, 11, 20);
const base = seedToModel(initialData(today));
const month = base.months[0];
const suma = (lista) => lista.reduce((total, n) => total + n, 0);

let casos = 0;
for (let i = 1; i <= 300; i += 1) {
  const n = 3 + (i % 5);
  const serie = (a, b, piso, tope) => Array.from({ length: n }, (_, j) => piso + ((i * a + j * b) % tope));
  // Todo en centavos enteros: el resultado esperado se calcula sin decimales.
  const saldo = serie(293, 1013, 20000, 90000), original = serie(157, 2111, 120000, 90000);
  const minimo = serie(71, 307, 2000, 9000), oferta = serie(89, 401, 1000, 9000);
  const pagado = serie(53, 211, 1, 1900), suelto = serie(37, 97, 1, 5000);
  const m = structuredClone(base);
  m.accounts = [{ id: 1, kind: "banco", name: "Banco QA", openingBalance: 5000, sortOrder: 1 }];
  m.debts = saldo.map((_, j) => ({ id: j + 1, name: `Deuda ${j}`, currentBalance: saldo[j] / 100, originalBalance: original[j] / 100, minPayment: minimo[j] / 100, settlementOffer: oferta[j] / 100, inCollection: j % 2 ? "Sí" : "", apr: 0.2, dueDay: 10, sortOrder: j }));
  m.txns = pagado.map((c, j) => ({ id: j + 1, monthId: month.id, week: 1, section: "deuda", name: `Deuda ${j}`, amount: c / 100, date: "2026-12-04", accountId: 1, sortOrder: j }));
  // Dos pagos sueltos por deuda, para que también se sume dentro de cada fila.
  m.manualPayments = [...suelto, ...suelto].map((c, j) => ({ id: j + 1, debtName: `Deuda ${j % n}`, amount: c / 100, date: "2026-11-04" }));
  const { debts } = compute(m, today);
  const cobranza = (lista) => suma(lista.filter((_, j) => j % 2));
  assert.equal(debts.totalMin, suma(minimo) / 100, "mínimos");
  assert.equal(debts.totalOriginal, suma(original) / 100, "saldo original");
  assert.equal(debts.paymentThisMonth, suma(pagado) / 100, "pagado este mes");
  assert.equal(debts.totalPaid, (suma(pagado) + 2 * suma(suelto)) / 100, "pagado total");
  assert.equal(debts.collections.balance, cobranza(saldo) / 100, "en cobranza");
  assert.equal(debts.collections.offers, cobranza(oferta) / 100, "ofertas");
  const atrasadas = debts.rows.filter((row) => row.overdue);
  assert.ok(atrasadas.length > 0, "el caso trae atrasos");
  assert.equal(debts.overdueTotal, suma(atrasadas.map((row) => Math.round(row.overdueAmount * 100))) / 100, "atrasado");
  for (const [j, row] of debts.rows.entries()) {
    assert.equal(row.totalPaid, (pagado[j] + 2 * suelto[j]) / 100);
    assert.equal(row.balanceAfter, (saldo[j] - pagado[j]) / 100);
  }
  casos += 1;
}

// Sin saldo no hay «después del pago»: no se inventa un cero.
const vacia = structuredClone(base);
vacia.debts = [{ id: 1, name: "Sin saldo", currentBalance: null, minPayment: null, sortOrder: 1 }];
assert.equal(compute(vacia, today).debts.rows[0].balanceAfter, null);
assert.equal(compute(vacia, today).debts.totalMin, 0);

assert.equal(money(-4e-17), "$0");
assert.equal(money(-0.001), "$0");
assert.equal(moneyWhole(-0.4), "$0");
assert.equal(pct(-0.0001), "0.0%");
assert.equal(money(-0.5), "-$0.50");
assert.equal(moneyWhole(-0.6), "-$1");
assert.equal(moneyDiario(-4e-17), "$0", "modo diario");
assert.equal(moneyDiario(-0.01), "−$0.01");
assert.equal(moneyDiario(-21), "−$21");
console.log(`PASS deudas en centavos: ${casos} casos exactos; un cero nunca sale como «-$0»`);
