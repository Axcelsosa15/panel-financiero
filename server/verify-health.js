import assert from "node:assert/strict";
import { applyDuplicateReview, pairKey } from "./reconciliationReviews.js";
import { compute } from "./finance.js";
import { paycheckDefaults, planPaycheck } from "../src/paycheck.js";
import * as financialHealth from "../src/financialHealth.js";
const { emergencyPlan, auditPanel, reserveProtection } = financialHealth;
import { createServer } from "vite";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

/** Isolated fixture — does not touch localStorage or seed goldens. */
function fixture() {
  return {
    household: { id: 1, name: "Demo" },
    settings: {
      monthChoice: "AUTO",
      extraPayment: null,
      strategy: "Avalancha",
      windowDays: 30,
      emergencyFund: 250,
    },
    months: [{ id: 1, year: 2026, month: 12, label: "Dic-2026", kind: "plan", sortOrder: 1 }],
    accounts: [],
    budgetLines: [],
    debts: [{ name: "A", id: 1, currentBalance: 1500, apr: 0.12, minPayment: 100, dueDay: 18, sortOrder: 1 }],
    debtPayments: [],
    manualPayments: [],
    txns: [],
    categories: [],
    investments: [],
    investmentAccounts: [],
    investmentGoals: [],
    savings: [],
    propFirms: [],
  };
}

const model = fixture();
const today = new Date(2026, 11, 16);
const state = compute(model, today);
const input = { ...paycheckDefaults(state), cash: "250", floor: "200", net: "500", essentials: "50", weekly: "100" };
const plan = planPaycheck(state, input);
const health = emergencyPlan(state, input, plan, 4);
assert.equal(health.target, 550);
assert.equal(health.missing, 300);
assert.equal(health.gap, "2026-12-25");
assert.equal(health.cashDays, 9);
assert.equal(health.fundDays, 9);
assert.equal(health.debtRatio, 1200 / 26000);
assert.equal(health.annualMargin, 26000 - 50 - 5200 - 1200);
assert.equal(emergencyPlan(state, input, plan, 8).target, 1050);
const ot = { ...input, hours: "10", hourlyNet: "25" };
assert.deepEqual(emergencyPlan(state, ot, planPaycheck(state, ot), 4), health);
const extra = { ...input, extra: "100" };
assert.equal(emergencyPlan(state, extra, planPaycheck(state, extra), 4).cashDays, 2);
assert.equal(emergencyPlan(state, input, plan, 2), null);
assert.equal(emergencyPlan(state, input, { error: "invalid" }, 4), null);
assert.deepEqual(auditPanel(state), []);
// The manual fund is not a bank hold or an automatic deduction. Alert only
// on the known mismatch; uncertainty about account overlap is preserved.
const beforeProtection=JSON.stringify(state);
assert.deepEqual(reserveProtection(state,"200"),{fund:250,floor:200,review:true});
assert.deepEqual(reserveProtection(state,"250.00"),{fund:250,floor:250,review:false});
assert.deepEqual(reserveProtection(state,300),{fund:250,floor:300,review:false});
assert.deepEqual(reserveProtection(state,0),{fund:250,floor:0,review:true});
for(const floor of ["",null,"0.005","-1","500,00"])assert.equal(reserveProtection(state,floor),null);
for(const fund of [null,0,-1,1.005,"250.00"]){
  assert.equal(reserveProtection({settings:{emergencyFund:fund},kpis:{}},0),null);
}
assert.equal(reserveProtection({settings:{emergencyFund:250},kpis:{emergencyFundProvisional:true}},0),null);
assert.equal(JSON.stringify(state),beforeProtection,"comparison is read-only");
const otherFund=compute({...model,settings:{...model.settings,emergencyFund:500}},today);
assert.deepEqual(planPaycheck(otherFund,input),plan,"manual reserve never deducts cash without verified overlap");
for(const invalid of [-5,0.005,"250.00"]){
  const badState=compute({...model,settings:{...model.settings,emergencyFund:invalid}},today);
  assert.equal(badState.kpis.emergencyFund,null);
  assert.equal(badState.kpis.emergencyFundProvisional,true);
  assert.equal(badState.kpis.emergencyMonths,null);
  const badHealth=emergencyPlan(badState,input,plan,4);
  assert.equal(badHealth.reserve,null,"unverified manual reserve cannot certify emergency coverage");
  assert.equal(badHealth.fundDays,null);
  assert.equal(badHealth.missing,null);
  assert.ok(auditPanel(badState).some(entry=>entry.label==="Fondo por confirmar"));
}
const zeroState=compute({...model,settings:{...model.settings,emergencyFund:0}},today);
assert.equal(emergencyPlan(zeroState,input,plan,4).reserve,0,"known zero is distinct from unknown");
assert.equal(emergencyPlan(zeroState,input,plan,4).fundDays,0);

model.settings.emergencyFund = null;
const t = { name: "Demo", date: "2026-12-23", section: "variable", amount: 12, monthId: 1, week: 4, accountId: 1 };
model.accounts = [{ id: 1, name: "A", kind: "banco", openingBalance: 100, sortOrder: 1 }];
model.txns = [{ ...t, id: 1 }, { ...t, id: 2 }, { ...t, id: 3, date: null, accountId: null }];
const dirty = compute(model, today);
const audit = auditPanel(dirty);
assert.equal(audit.find((x) => x.label.includes("duplicados")).count, 1);
assert.equal(audit.find((x) => x.label.includes("futuros")).count, 2);
assert.equal(audit.find((x) => x.label.includes("sin fecha")).count, 1);
assert.equal(audit.find((x) => x.label.includes("sin cuenta")).count, 1);
assert.equal(emergencyPlan(dirty, input, plan, 4).missing, null);
// A movement lacking an account can duplicate one that is already assigned.
model.txns.push({ ...t, id: 4, accountId: null });
const mixed = compute(model, today);
assert.equal(auditPanel(mixed).find(x => x.label.includes("duplicados")).count, 3);
assert.equal(auditPanel(mixed).find(x => x.label.includes("sin cuenta")).count, 2);
assert.equal(mixed.accounts.withoutAccount, 2);
const orphaned = compute({ ...model, txns: [...model.txns, { ...t, id: 5, accountId: 999, date: "2026-12-24" }] }, today);
assert.equal(orphaned.accounts.withoutAccount, 3);
assert.equal(auditPanel(orphaned).find(x => x.label.includes("sin cuenta")).count, 3);
const server = await createServer({
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false },
  appType: "custom",
});
try {
  const { Emergency, Audit } = await server.ssrLoadModule("/src/FinancialHealth.jsx");
  assert.match(renderToString(createElement(Emergency, { state, input, plan, weeks: 4 })), /25\/12\/2026/);
  assert.match(renderToString(createElement(Audit, { state: dirty })), /duplicados/);
  const { default: SinglePart } = await server.ssrLoadModule("/src/SinglePart.jsx");
  const installment = renderToString(createElement(SinglePart, {
    row:{source:"fijo",id:1,cycle:"2026-12",index:0,origin:0,date:"2026-12-28",originalDate:"2026-12-28",contractualDate:"2026-12-28",amount:300,paid:100,remaining:200,name:"Demo",count:1},
    item:{id:1,monthlyAmount:300,dueDay:28,plan:null}, save:()=>{},history:{}
  })).replaceAll("<!-- -->","");
  assert.match(installment,/Solo esta cuota/);
  assert.match(installment,/ya abonados/);
  assert.match(installment,/Dividir saldo/);
  assert.match(installment,/Guardar solo este ciclo/);
  assert.match(installment,/<input\b(?=[^>]*type="number")(?=[^>]*inputMode="decimal")(?=[^>]*step="0\.01")[^>]*>/i,"partial payment requests decimal keyboard while preserving cents");
  const { Review } = await server.ssrLoadModule("/src/Review.jsx");
  // React SSR inserts HTML comments between adjacent dynamic text nodes.
  const review = renderToString(createElement(Review, { state: mixed, anchor: "duplicados", save: () => {} })).replaceAll("<!-- -->", "");
  assert.match(review, /Pares similares <b>3<\/b>/);
  assert.match(review, /Coincidencia con cuenta por resolver/);
  assert.match(review, /Asignar cuenta a 4/);
  assert.match(review, /Editar #4/);
  const unassigned = renderToString(createElement(Review, { state: mixed, anchor: "sin-cuenta", save: () => {} })).replaceAll("<!-- -->", "");
  assert.match(unassigned, /Sin cuenta <b>2<\/b>/);
  assert.match(unassigned, /Comparar coincidencia antes de asignar/);
  assert.match(review, /Son distintos/);
  applyDuplicateReview(model, {action:"distinct", ids:[1,4], key:pairKey(model.txns[0],model.txns[3])}, message=>{throw Error(message)});
  const resolved = compute(model,today);
  assert.equal(auditPanel(resolved).find(x=>x.label.includes("duplicados")).count,2);
  const reviewed = renderToString(createElement(Review, {state:resolved,anchor:"revisados",save:()=>{}})).replaceAll("<!-- -->","");
  assert.match(reviewed, /Son distintos <b>1<\/b>/);
  assert.match(reviewed, /Reabrir revisión/);
} finally {
  await server.close();
}
console.log("ok  emergency coverage, separate reserve, net income ratios, audit and rendering");

