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
  balance: { netWorth: 1000 }, investments: { rows: [{currentValue:100}], totalValue: 100 },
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

// A legacy negative or sub-cent amount must not make incomplete records look
// like a reliable week or improve the emergency-fund coverage.
const monetaryEvidence = {
  ...state, kpis: { emergencyFund: 100.01 },
  ledger: [{ transactions: closed.flatMap(w => [
    {date:w.start,section:"ingreso",amount:200.03},
    {date:w.end,section:"variable",amount:100.01}
  ]) }]
};
monetaryEvidence.ledger[0].transactions.push({date:closed[2].start,section:"variable",amount:-100.01});
const legacy = financialStages(monetaryEvidence, 300);
assert.equal(legacy.weeks[2].spent,100.01,"a negative legacy amount cannot erase a real expense");
assert.equal(legacy.weeklySpend,null,"inexact week cannot support a reserve recommendation");
assert.equal(legacy.reserveWeeks,null);
assert.equal(legacy.current.name,"Estabilidad");
assert.equal(legacy.weeks[2].unverified,1);
assert.equal(legacy.positive,3);
assert.equal(legacy.recorded,4);
assert.equal(legacy.current.criteria[1].result,"unknown");
assert.match(legacy.current.criteria[1].detail,/1 movimiento con importe por revisar/);

for (const amount of [null, "", true, "1e3", "12.34", 1.005, -0.01, 100000000.01, Infinity, NaN]) {
  const m=structuredClone(monetaryEvidence);
  m.ledger[0].transactions.at(-1).amount=amount;
  const snapshot=JSON.stringify(m);
  const observed=financialStages(m,300);
  assert.equal(observed.weeks[2].spent,100.01);
  assert.equal(observed.unverified,1);
  assert.equal(observed.weeklySpend,null);
  assert.equal(observed.reserveWeeks,null);
  assert.equal(observed.positive,3);
  assert.equal(JSON.stringify(m),snapshot);
}
const correctedAmount=structuredClone(monetaryEvidence);
correctedAmount.ledger[0].transactions.at(-1).amount=0.01;
correctedAmount.ledger[0].transactions.push({date:closed[2].start,section:"variable",amount:1.005,transferGroupId:123});
correctedAmount.ledger[0].transactions.push({date:state.today,section:"variable",amount:1.005});
const correction=financialStages(correctedAmount,300);
assert.equal(correction.unverified,0);
assert.equal(correction.weeks[2].spent,100.02);
assert.equal(correction.weeklySpend,100.0125);
assert.equal(correction.positive,4);

const doubtfulIncome=structuredClone(correctedAmount);
doubtfulIncome.ledger[0].transactions.find(row=>row.date===closed[2].start&&row.section==="ingreso").amount=1.005;
const doubtful=financialStages(doubtfulIncome,300);
assert.equal(doubtful.recorded,3);
assert.equal(doubtful.weeks[2].hasIncome,false);
assert.equal(doubtful.current.criteria[0].result,"unknown");
assert.equal(doubtful.weeklySpend,null);
console.log("PASS etapas: exact positive ledger cents, partial weeks do not certify progress or reserve");

// A readiness stage is a criterion, not permission to certify cash or
// payoff evidence that the ledger itself marks provisional.
const stageReady = {
  ...structuredClone(monetaryEvidence),
  debts:{rows:[{currentBalance:0,incomplete:false}],overdueCount:0,collections:{count:0}},
  accounts:{rows:[{id:1,name:"Débito QA",kind:"banco",openingBalance:300,balanceToday:300}],withoutAccount:0},
  upcoming:{sum7:100,horizonRows:[{days:2,date:"2026-12-18",amount:100,remaining:100,status:"Pendiente"}]},
  kpis:{emergencyFund:2600},
  balance:{netWorthToday:400,netWorth:400},
  investments:{rows:[{currentValue:100}],totalValue:100},
};
stageReady.ledger=[{transactions:closed.flatMap(w=>[
  {date:w.start,section:"ingreso",amount:200},
  {date:w.end,section:"variable",amount:100},
])}];
assert.equal(financialStages(stageReady,300).complete,5);
const testStage=(s,index,label)=>financialStages(s,300).stages[index].criteria.find(c=>c.label.includes(label));
for (const bad of ["0",true,[],.005,100_000_000.01]) {
  const s=structuredClone(stageReady);
  s.debts.rows[0].currentBalance=bad;
  assert.equal(testStage(s,0,"Inventario").result,"unknown");
  assert.equal(testStage(s,2,"Sin saldo").result,"unknown");
}
for (const bad of ["300",true,300.005]) {
  const s=structuredClone(stageReady);
  s.accounts.rows[0].openingBalance=bad;
  assert.equal(testStage(s,0,"Saldo para").result,"unknown");
}
const orphan=structuredClone(stageReady);
orphan.ledger[0].transactions.push({id:55,date:"2026-12-14",section:"transferencia",transferGroupId:42,transferLeg:"in",accountId:1,amount:250});
assert.equal(testStage(orphan,0,"Saldo para").result,"unknown");
const undated=structuredClone(stageReady);
undated.ledger[0].transactions.push({id:56,date:null,section:"ingreso",accountId:1,amount:250});
assert.equal(testStage(undated,0,"Saldo para").result,"unknown");
for (const bad of [null, "50", false, -1, 1.005]) {
  const s=structuredClone(stageReady);
  s.upcoming.horizonRows[0].remaining=bad;
  assert.equal(testStage(s,0,"Saldo para").result,"unknown","the open amount is not confirmed: "+bad);
}
for (const bad of [null, "2600", true, -1, 2600.005]) {
  const s=structuredClone(stageReady);s.kpis.emergencyFund=bad;
  assert.equal(testStage(s,3,"Fondo").result,"unknown");
}
const invalidHolding=structuredClone(stageReady);
invalidHolding.investments.rows.push({currentValue:null});
assert.equal(testStage(invalidHolding,4,"Patrimonio").result,"unknown");
assert.equal(testStage(invalidHolding,4,"Capital").result,"unknown");
const projectedOnly=structuredClone(stageReady);
projectedOnly.balance.netWorthToday=null;
assert.equal(testStage(projectedOnly,4,"Patrimonio").result,"unknown");
console.log("PASS etapas: readiness cannot certify provisional cash, debts, pending payments or capital");
const unlinkedCard=structuredClone(stageReady);
unlinkedCard.accounts.rows.push({id:2,name:"Tarjeta QA",kind:"tarjeta",openingBalance:.01,balanceToday:.01});
assert.equal(testStage(unlinkedCard,2,"Sin saldo").result,"unknown","one unlinked cent cannot certify freedom from debt");
assert.equal(testStage(unlinkedCard,4,"Patrimonio").result,"unknown","provisional card cannot certify net worth");
const linkedCard=structuredClone(unlinkedCard);
linkedCard.debts.rows[0]={id:1,accountId:2,currentBalance:.01,incomplete:false};
assert.equal(testStage(linkedCard,2,"Sin saldo").result,"pending","linked one-cent liability counted once");
assert.equal(testStage(linkedCard,4,"Patrimonio").result,"ok");
