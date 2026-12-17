import assert from "node:assert/strict";
import { applyDuplicateReview, pairKey } from "./reconciliationReviews.js";
import { compute } from "./finance.js";
import { paycheckDefaults, planPaycheck } from "../src/paycheck.js";
import { emergencyPlan, auditPanel } from "../src/financialHealth.js";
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
  const { Review } = await server.ssrLoadModule("/src/Review.jsx");
  // React SSR inserts HTML comments between adjacent dynamic text nodes.
  const review = renderToString(createElement(Review, { state: mixed, anchor: "duplicados", save: () => {} })).replaceAll("<!-- -->", "");
  assert.match(review, /Pares similares \(3\)/);
  assert.match(review, /Coincidencia con cuenta por resolver/);
  assert.match(review, /Asignar cuenta a 4/);
  assert.match(review, /Editar #4/);
  const unassigned = renderToString(createElement(Review, { state: mixed, anchor: "sin-cuenta", save: () => {} })).replaceAll("<!-- -->", "");
  assert.match(unassigned, /Sin cuenta \(2\)/);
  assert.match(unassigned, /Comparar coincidencia antes de asignar/);
  assert.match(review, /Son distintos/);
  applyDuplicateReview(model, {action:"distinct", ids:[1,4], key:pairKey(model.txns[0],model.txns[3])}, message=>{throw Error(message)});
  const resolved = compute(model,today);
  assert.equal(auditPanel(resolved).find(x=>x.label.includes("duplicados")).count,2);
  const reviewed = renderToString(createElement(Review, {state:resolved,anchor:"revisados",save:()=>{}})).replaceAll("<!-- -->","");
  assert.match(reviewed, /Son distintos \(1\)/);
  assert.match(reviewed, /Reabrir revisión/);
  assert.match(review, /Conservar #1 y excluir #4/);
  // The known-account copy can be kept without losing the original unknown-account row.
  applyDuplicateReview(model,{action:"reopen",ids:[1,4],key:pairKey(model.txns[0],model.txns[3])},message=>{throw Error(message)});
  applyDuplicateReview(model,{action:"exclude",ids:[1,4],keepId:1,excludeId:4,key:pairKey(model.txns[0],model.txns[3]),reason:"Comprobante repetido"},message=>{throw Error(message)});
  const excluded=compute(model,today);
  const exclusions=renderToString(createElement(Review,{state:excluded,anchor:"excluidos",save:()=>{}})).replaceAll("<!-- -->","");
  assert.match(exclusions,/Excluido de los totales/);
  assert.match(exclusions,/Restaurar movimiento/);
  assert.match(exclusions,/Comprobante repetido/);
  assert.equal(auditPanel(excluded).find(x=>x.label.includes("sin cuenta")).count,1);
} finally {
  await server.close();
}
console.log("ok  emergency coverage, separate reserve, net income ratios, audit and rendering");
