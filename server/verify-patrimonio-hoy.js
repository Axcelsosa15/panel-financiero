/**
 * Patrimonio: lo anotado con fecha futura no baja el dinero de hoy, la tasa
 * media de ahorros solo promedia cuentas con tasa y Fondeo suma en centavos.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { accountTotals } from "../src/cuentasStats.js";
import { projectAccounts } from "../src/financialMap.js";
import { liquidCashToday } from "../src/paycheck.js";
import { patrimonialSummary } from "../src/master/patrimonialSummary.js";
import { byFirm } from "../src/propFirmsStats.js";
import { resumenPatrimonio } from "../src/simple/patrimonioResumen.js";

const today = new Date(2026, 11, 24);
const base = seedToModel(initialData(today));
const mes = (year, month) => base.months.find((row) => row.year === year && row.month === month).id;
const DIC = mes(2026, 12), JUN = mes(2027, 6);
function model(patch = {}) {
  return {
    ...structuredClone(base), debts: [], txns: [], savings: [], propEvals: [], investments: [],
    accounts: [
      { id: 1, kind: "banco", name: "Banco QA", openingBalance: 2000, sortOrder: 1 },
      { id: 2, kind: "tarjeta", name: "Tarjeta QA", openingBalance: 100, sortOrder: 2 },
    ],
    ...patch,
  };
}
let id = 0;
const txn = (row) => ({ id: ++id, sortOrder: id, week: 1, name: "x", section: "variable", accountId: 1, paid: null, ...row });

// 1 · Saldo de hoy y saldo previsto.
{
  const state = compute(model({ txns: [
    txn({ monthId: DIC, amount: 50, date: "2026-12-24" }), // hoy cuenta hoy
    txn({ monthId: DIC, amount: 10, date: null }), // sin fecha: no se puede decir que sea futuro
    txn({ monthId: JUN, amount: 300, date: "2027-06-10" }),
    txn({ monthId: JUN, amount: 40, date: "2027-06-11", accountId: 2 }), // compra futura con tarjeta
    txn({ monthId: JUN, amount: 25, date: "2027-06-12", section: "transferencia", transferGroupId: "g", transferLeg: "out" }),
    txn({ monthId: JUN, amount: 25, date: "2027-06-12", section: "transferencia", transferGroupId: "g", transferLeg: "in", accountId: 2 }),
  ] }), today);
  const [banco, tarjeta] = state.accounts.rows;
  assert.equal(banco.balanceToday, 1940);
  assert.equal(banco.balance, 1615, "balance sigue siendo el previsto: Cheque y el Mapa parten de él");
  assert.equal(tarjeta.balanceToday, 100);
  assert.equal(tarjeta.balance, 115);
  assert.equal(state.accounts.totalLiquidToday, 1940);
  assert.equal(state.accounts.totalLiquid, 1615);
  assert.equal(state.accounts.futureCount, 2, "gasto + transferencia; la compra con tarjeta no toca el efectivo");
  assert.equal(state.balance.netWorthToday, 1940);

  // Las tres pantallas que dicen cuánto hay hoy coinciden.
  assert.equal(projectAccounts(state, "2027-06-30").currentLiquid, 1940);
  assert.equal(liquidCashToday(state), "1940");
  assert.equal(accountTotals(state.accounts.rows).liquid, 1940);
  assert.equal(accountTotals(state.accounts.rows).cards, 100);

  const pat = patrimonialSummary(state);
  assert.equal(pat.liquid, 1940);
  assert.equal(pat.net, 1940);
  assert.equal(pat.assets, 1940);
  assert.equal(pat.liquidExpected, 1615);
  const card = Object.fromEntries(resumenPatrimonio(state).map((row) => [row.id, row]));
  assert.equal(card.efectivo.value, 1940);
  assert.equal(card.neto.value, 1940);
  assert.match(card.efectivo.note, /\$1,615.* con 2 movimientos futuros/);
  assert.equal(card.efectivo.compactNote, "Provisional · Previsto $1,615", "la tarjeta conserva cifra de futuro sin repetir el recuento");
  assert.match(card.efectivo.note, /2 movimientos futuros/, "el detalle conserva el recuento exacto");
}
{
  const state = compute(model({ txns: [txn({ monthId: DIC, amount: 50, date: "2026-12-01" })] }), today);
  assert.equal(state.accounts.totalLiquidToday, state.accounts.totalLiquid);
  assert.equal(state.accounts.futureCount, 0);
  assert.equal(patrimonialSummary(state).liquidExpected, null, "sin futuros no se menciona un previsto");
  assert.equal(resumenPatrimonio(state).find((row) => row.id === "efectivo").note, "Cuenta por cuenta, abajo");
}

// 2 · Tasa media de ahorros.
{
  const savings = (rows) => compute(model({ savings: rows.map((row, i) => ({ id: i + 1, name: `A${i}`, sortOrder: i, ...row })) }), today).savings;
  const mixed = savings([{ balance: 1000, apr: 0.04 }, { balance: 1000, apr: null }]);
  assert.equal(mixed.weightedApr, 0.04, "sin tasa no es 0%");
  assert.equal(mixed.totalBalance, 2000);
  assert.equal(mixed.withoutApr, 1);
  assert.equal(savings([{ balance: 1000, apr: 0.04 }, { balance: 1000, apr: 0 }]).weightedApr, 0.02, "un 0% anotado sí cuenta");
  assert.equal(savings([{ balance: 1000, apr: null }]).weightedApr, null);
  assert.equal(savings([{ balance: 0, apr: 0.04 }, { balance: 500, apr: null }]).weightedApr, null, "sin saldo con tasa no hay promedio");
}

// 3 · Fondeo en centavos exactos.
for (let i = 1; i <= 200; i++) {
  const rows = Array.from({ length: 3 + (i % 9) }, (_, j) => {
    const cost = 1 + ((i * 293 + j * 101) % 30000), payout = 1 + ((i * 577 + j * 211) % 90000);
    return { id: j + 1, firmName: "Firma QA", status: j % 2 ? "pagada" : "quemada", cost: cost / 100, payoutAmount: payout / 100, sortOrder: j, c: cost, p: j % 2 ? payout : 0 };
  });
  const spent = rows.reduce((n, row) => n + row.c, 0), payouts = rows.reduce((n, row) => n + row.p, 0);
  const prop = compute(model({ propEvals: rows }), today).propFirms;
  assert.deepEqual([prop.spent, prop.payouts, prop.net], [spent / 100, payouts / 100, (payouts - spent) / 100]);
  const [firm] = byFirm(rows);
  assert.deepEqual([firm.spent, firm.payouts, firm.net], [spent / 100, payouts / 100, (payouts - spent) / 100]);
}
console.log("PASS patrimonio de hoy, tasa de ahorros y fondeo en centavos");
