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

// Invalid civil dates cannot become a Friday/Thursday observation by string
// sorting. Nov 31 would otherwise invent the fourth paycheck and a completed
// stability criterion, despite there being only three valid income weeks.
const closed = closedWeeks(empty);
const invalidEvidence = {
  ...state,
  ledger: [{ transactions: [
    ...closed.filter((_,i)=>i!==2).map(w=>({date:w.start,section:"ingreso",amount:200.03})),
    ...closed.map(w=>({date:w.end,section:"variable",amount:100.01})),
    {date:"2026-11-31",section:"ingreso",amount:200.03},
    {date:"2026-11-30x",section:"variable",amount:100.07},
    {date:"2026-11-30",section:"ingreso",amount:200.03,transfer_group_id:77},
  ]}],
};
const checked=financialStages(invalidEvidence,300);
assert.equal(checked.recorded,3,"invalid income and legacy transfer are not paycheck evidence");
assert.equal(checked.weeks[2].income,0);
assert.equal(checked.weeks[2].spent,100.01,"invalid date expense is not an observed weekly amount");
assert.equal(checked.weeklySpend,null,"no four-week recommendation with only three valid paychecks");
assert.equal(checked.reserveWeeks,null);
assert.equal(checked.current.name,"Estabilidad");
const validIncome=structuredClone(invalidEvidence);
validIncome.ledger[0].transactions.push({date:"2026-11-30",section:"ingreso",amount:200.03});
const verified=financialStages(validIncome,300);
assert.equal(verified.recorded,4);
assert.equal(verified.weeklySpend,100.01);
assert.equal(verified.weeks[2].flow,100.02);
console.log("PASS etapas: invalid civil dates and legacy transfer cannot fabricate weekly evidence");
