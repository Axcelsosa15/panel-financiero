import assert from "node:assert/strict";
import "./verify-simulador.js"; // Simulador: escenarios de pago extra (va junto a Etapas para no tocar package.json).
import "./verify-categorias.js"; // Categorías: uso de cada nombre y nombres sin lista.
import { closedWeeks, financialStages } from "../src/etapas.js";
const empty = { today: "2026-12-16", ledger: [], debts: { rows: [], overdueCount: 0, collections: { count: 0 } } };
assert.equal(financialStages(empty, null).complete, 0);
assert.equal(financialStages(empty).total, null);
assert.deepEqual(closedWeeks(empty).map(w => [w.start, w.end]), [
  ["2026-11-13", "2026-11-19"], ["2026-11-20", "2026-11-26"], ["2026-11-27", "2026-12-03"], ["2026-12-04", "2026-12-10"],
]);
const rows = closedWeeks(empty).flatMap(w => [
  { date: w.start, section: "ingreso", amount: 500 },
  { date: w.end, section: "variable", amount: 200 },
  { date: w.end, section: "ahorro", amount: 50 },
]);
rows.push({ date: "2026-12-11", section: "ingreso", amount: 9999 });
rows.push({ date: "2026-12-01", section: "ingreso", amount: 900, transferGroupId: 1 });
const state = { ...empty, ledger: [{ transactions: rows }], budgetTotal: 800,
  debts: { rows: [{ currentBalance: 500, incomplete: false }], overdueCount: 0, collections: { count: 0 } },
  upcoming: { sum7: 100 }, kpis: { emergencyFund: 200 },
  balance: { netWorth: 1000 }, investments: { rows: [{}], totalValue: 100 },
};
let plan = financialStages(state, 300);
assert.deepEqual(plan.weeks.map(w => w.flow), [250, 250, 250, 250]);
assert.equal(plan.weeklySpend, 200);
assert.equal(plan.reserveWeeks, 1);
assert.equal(plan.current.name, "Liberación de deuda");
assert.equal(plan.complete, 2);
state.debts.rows[0].currentBalance = 0;
assert.equal(financialStages(state, 300).current.name, "Protección");
state.kpis.emergencyFund = 2600;
assert.equal(financialStages(state, 300).complete, 5);
state.debts.overdueCount = 1;
assert.equal(financialStages(state, 300).complete, 0);
state.debts.overdueCount = 0;
state.debts.rows[0].currentBalance = null;
assert.equal(financialStages(state, 300).complete, 0);
state.debts.rows[0].currentBalance = 0;
state.ledger[0].transactions = rows.filter(t => t.date !== "2026-11-13");
assert.equal(financialStages(state, 300).current.name, "Estabilidad");
const incompleteCash = {...state, accounts:{rows:[{kind:"banco",balance:300,openingBalance:null}],withoutAccount:0}};
assert.equal(financialStages(incompleteCash,300).current.criteria.find(c=>c.label.includes("Saldo para")).result,"unknown","un saldo inicial vacío no demuestra cobertura");
const missingAmount = {...state, accounts:{rows:[{kind:"banco",balance:300,openingBalance:300}],withoutAccount:0},
 upcoming:{sum7:0,horizonRows:[{days:2,amount:null,remaining:null,status:"Pendiente"}]}};
assert.equal(financialStages(missingAmount,300).current.criteria.find(c=>c.label.includes("Saldo para")).result,"unknown","importe pendiente desconocido no equivale a cero");
console.log("PASS etapas: weeks, missing data, transfers, future dates, gates and regression");
