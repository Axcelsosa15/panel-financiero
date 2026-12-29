/**
 * Plan de salida de deudas: calendario mes a mes por acreedor, mismas
 * fechas que simulate(), deudas saldadas fuera y pagos menores al interés.
 * Goldens de la semilla: total pagado $745 y libre de deudas Jul-2029.
 */
import assert from "node:assert/strict";
import { compute, simulate } from "./finance.js";
import { seedToModel } from "../src/clientStore.js";
import seed from "./seed-data.json" with { type: "json" };
import { payoffCalendar, payoffPlans, PAYOFF_STRATEGIES } from "../src/debtScenarios.js";
import { extraPayoffCompare } from "../src/simuladorScenarios.js";
import { buildStrategicPlan } from "../src/strategicPlan.js";
import { verifyStrategicAllocation } from "./strategicAllocationCases.mjs";

const today = new Date(2026, 11, 16);
const start = new Date(2027, 0, 1);
const model = seedToModel(seed);
const state = compute(model, today);

assert.equal(state.debts.totalPaid, 745);
assert.equal(state.simulator.freeLabel, "Jul-2029");

const extra = Number(model.settings.extraPayment) || 0;
const strategy = model.settings.strategy === "Bola de nieve" ? "Bola de nieve" : "Avalancha";
const seedPlan = payoffCalendar(state.debts.rows, { strategy, extra, today: state.today });
assert.equal(seedPlan.matchesEngine, true, "el calendario de la semilla cuadra con simulate");
assert.equal(seedPlan.freeLabel, "Jul-2029");
assert.equal(seedPlan.freeLabel, state.simulator.freeLabel);
assert.equal(seedPlan.monthsCount, state.simulator.months);
assert.equal(seedPlan.months.at(-1).label, "Jul-2029");
assert.equal(seedPlan.months.at(-1).totalBalance, 0);
for (const row of seedPlan.creditors) {
  const simRow = state.simulator.rows.find((item) => item.name === row.name);
  assert.ok(simRow, row.name);
  assert.equal(row.payoff, simRow.payoff, `${row.name} se salda el mismo mes que el Simulador`);
  assert.equal(row.payoffLabel, simRow.payoffLabel);
}
assert.ok(seedPlan.timeline.length >= 1);
assert.equal(seedPlan.timeline.at(-1).payoff, seedPlan.monthsCount);

const settled = [
  { id: 1, name: "Viva", currentBalance: 400, apr: 0.18, minPayment: 40 },
  { id: 2, name: "Saldada", currentBalance: 0, apr: 0.3, minPayment: 25 },
  { id: 3, name: "A favor", currentBalance: -12, apr: 0.2, minPayment: 20 },
];
const settledPlan = payoffCalendar(settled, { strategy: "Avalancha", extra: 10, start });
assert.deepEqual(settledPlan.creditors.map((row) => row.name), ["Viva"]);
assert.equal(settledPlan.matchesEngine, true);
assert.ok(settledPlan.months.every((month) => month.rows.every((row) => row.name === "Viva")));
assert.equal(settledPlan.months.at(-1).rows[0].balance, 0);
assert.equal(settledPlan.months.at(-1).rows[0].paidOff, true);

const underwater = [
  { id: 1, name: "Cara", currentBalance: 2000, apr: 0.36, minPayment: 10 },
];
const underwaterSim = simulate({ debts: underwater, strategy: "Avalancha", extra: 0, start });
const underwaterPlan = payoffCalendar(underwater, { strategy: "Avalancha", extra: 0, start });
assert.equal(underwaterSim.months, null, "el mínimo no cubre el interés");
assert.equal(underwaterPlan.monthsCount, null);
assert.equal(underwaterPlan.matchesEngine, true);
assert.equal(underwaterPlan.months.length, 360);
assert.ok(underwaterPlan.months[0].rows[0].interest > underwaterPlan.months[0].rows[0].payment);
assert.ok(underwaterPlan.months.at(-1).totalBalance > underwater[0].currentBalance);
assert.equal(underwaterPlan.creditors[0].payoff, null);
assert.equal(underwaterPlan.creditors[0].payoffLabel, "Más de 30 años");

// Saldo que, al capitalizar, supera el entero seguro de JavaScript en centavos.
// El interés tiene que seguir sumándose: no puede caer a cero a mitad del plazo.
const huge = [
  { id: 1, name: "Capitaliza", currentBalance: 100000, apr: 1, minPayment: 10 },
];
const hugePlan = payoffCalendar(huge, { strategy: "Avalancha", extra: 0, start });
assert.equal(hugePlan.matchesEngine, true);
assert.equal(hugePlan.months.length, 360);
assert.ok(hugePlan.months[258].rows[0].interest > 0, "el interés sigue después de perder precisión de Number");
assert.ok(hugePlan.months[258].totalBalance > hugePlan.months[257].totalBalance);
assert.ok(hugePlan.months.at(-1).totalBalance > hugePlan.months[258].totalBalance);
assert.equal(hugePlan.creditors[0].payoff, null);
let exact = 10_000_000n;
for(const month of hugePlan.months){
  const fee=(exact*2n+12n)/24n;
  exact += fee - 1000n;
  assert.equal(month.rows[0].balanceExactCents,exact.toString());
  assert.equal(month.rows[0].interestExactCents,fee.toString());
  assert.equal(month.rows[0].paymentExactCents,"1000");
}
assert.ok(exact>BigInt(Number.MAX_SAFE_INTEGER));
assert.equal(hugePlan.months.at(-1).totalBalanceExactCents,exact.toString());
assert.equal(hugePlan.sim.centPrecisionLimited,true);


const two = [
  { id: 1, name: "Chica", currentBalance: 200, apr: 0.1, minPayment: 25 },
  { id: 2, name: "Cara", currentBalance: 800, apr: 0.29, minPayment: 40 },
];
for (const plan of payoffPlans(two, { extra: 30, start })) {
  const sim = simulate({ debts: two, strategy: plan.strategy, extra: 30, start });
  assert.equal(plan.matchesEngine, true, plan.strategy);
  assert.equal(plan.freeLabel, sim.freeLabel, plan.strategy);
  assert.equal(plan.monthsCount, sim.months, plan.strategy);
  assert.deepEqual(plan.creditors.map((row) => row.payoff), sim.rows.map((row) => row.payoff));
}
assert.deepEqual(PAYOFF_STRATEGIES, ["Avalancha", "Bola de nieve", "Híbrida"]);
assert.equal(payoffCalendar(two, { strategy: "Híbrida", extra: 30, start }).creditors[0].name, "Chica");
assert.equal(payoffCalendar(two, { strategy: "Avalancha", extra: 30, start }).creditors[0].name, "Cara");

const compare = extraPayoffCompare(state.debts.rows, { strategy, extra, today: state.today });

assert.equal(compare.length, 3);
assert.equal(compare[0].step, 0);
assert.equal(compare[0].freeLabel, "Jul-2029");
assert.equal(compare[1].step, 50);
assert.equal(compare[2].step, 100);
assert.ok(compare[1].monthsSooner >= 0);
assert.ok(compare[2].monthsSooner >= compare[1].monthsSooner);
assert.ok(compare[2].interestSaved >= compare[1].interestSaved);
const plus50 = simulate({ debts: state.debts.rows, strategy, extra: extra + 50, start: new Date(asStart(state.today)) });
assert.equal(compare[1].months, plus50.months);
assert.equal(compare[1].freeLabel, plus50.freeLabel);

function asStart(value) {
  const date = value instanceof Date ? value : new Date(value);
  return new Date(date.getFullYear(), date.getMonth() + 1, 1).getTime();
}

assert.deepEqual(extraPayoffCompare([], { strategy: "Avalancha", extra: 0, today }), []);
assert.equal(payoffCalendar([], { strategy: "Avalancha", extra: 0, start }).empty, true);

console.log("PASS plan-salida-deudas");

 // Join debt and goal proposals on one fictitious cash forecast: no separate
 // envelope can spend the same dollar a second time.
verifyStrategicAllocation();
const jointModel=structuredClone(model);
Object.assign(jointModel,{accounts:[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000,sortOrder:1}],
  debts:[],budgetLines:[],txns:[],plans:[],manualPayments:[],
  settings:{...jointModel.settings,paycheck:{net:0,weekly:0,floor:0,essentials:0,extra:0}}});
const jointState={...compute(jointModel,today),settings:jointModel.settings};
const beforeJoint=JSON.stringify(jointState);
const joint=buildStrategicPlan(jointState,[
  {id:"deuda-extra-qa",kind:"debt-extra",date:"2026-12-17",amount:700,priority:20,incremental:true,allowPartial:true},
  {id:"meta-qa",kind:"goal-reserve",date:"2026-12-17",amount:500,priority:10,incremental:true,allowPartial:true}
],{days:30,allowProvisionalPreview:true});
assert.equal(joint.allocatedTotal,1000);
assert.deepEqual(joint.allocations.map(r=>r.allocated),[700,300]);
assert.equal(joint.projectedMinimum,0);
assert.equal(JSON.stringify(jointState),beforeJoint);
console.log("PASS shared cash capacity: debt and goal proposals");
