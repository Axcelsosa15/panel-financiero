/**
 * Salud de los datos: un hogar con cada tipo de problema y otro limpio.
 * Cada problema sale una sola vez. Los casos comunes coinciden con
 * panel_data_issues. No toca los goldens $175 (AUD-032: los pagos del Carro en «fijo» ya no cuentan) / Jul-2029.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { seedToModel } from "../src/clientStore.js";
import seed from "./seed-data.json" with { type: "json" };
import { collectDataHealth, dataHealthIssueKeys } from "../src/dataHealth.js";
import { dataHealthCount } from "../src/ayudaStats.js";
import { reconciliationHealth } from "../src/reconciliation.js";

const today = new Date(2026, 11, 16);

function month() {
  return { id: 1, year: 2026, month: 12, label: "Dic-2026", kind: "plan", sortOrder: 1 };
}

function cleanModel() {
  return {
    household: { id: 1, name: "Limpio" },
    settings: { monthChoice: "AUTO", extraPayment: null, strategy: "Avalancha", windowDays: 30, emergencyFund: 100 },
    months: [month()],
    accounts: [{ id: 1, name: "Banco", kind: "banco", openingBalance: 500, sortOrder: 1 }],
    categories: [
      { id: 1, group: "ingreso", name: "Sueldo", sortOrder: 1 },
      { id: 2, group: "fijo", name: "Luz", sortOrder: 1 },
      { id: 3, group: "variable", name: "Comida", sortOrder: 1 },
      { id: 4, group: "ahorro", name: "Fondo", sortOrder: 1 },
    ],
    budgetLines: [
      { id: 1, group: "ingreso", name: "Sueldo", monthlyAmount: 1000, week: null, sortOrder: 1 },
      { id: 2, group: "fijo", name: "Luz", monthlyAmount: 80, dueDay: 5, week: null, sortOrder: 1 },
      { id: 3, group: "variable", name: "Comida", monthlyAmount: 200, week: null, sortOrder: 1 },
      { id: 4, group: "ahorro", name: "Fondo", monthlyAmount: 50, week: null, sortOrder: 1 },
      { id: 5, group: "deuda", name: "Tarjeta", monthlyAmount: 100, week: null, sortOrder: 1 },
    ],
    debts: [{ id: 1, name: "Tarjeta", currentBalance: 400, apr: 0.18, minPayment: 40, dueDay: 12, sortOrder: 1 }],
    debtPayments: [],
    manualPayments: [],
    txns: [
      { id: 1, monthId: 1, week: 2, section: "ingreso", name: "Sueldo", date: "2026-12-10", amount: 1000, accountId: 1, sortOrder: 1 },
      { id: 2, monthId: 1, week: 2, section: "variable", name: "Comida", date: "2026-12-11", amount: 25, accountId: 1, sortOrder: 2 },
      { id: 3, monthId: 1, week: 2, section: "deuda", name: "Tarjeta", date: "2026-12-12", amount: 40, accountId: 1, sortOrder: 3 },
    ],
    plans: [{ id: 1, name: "Cena", amount: 30, dueDate: "2026-12-20", saved: 0, section: "variable", category: "Comida", paidTxnId: 2, paidDate: "2026-12-11", sortOrder: 1 }],
    investments: [],
    investmentAccounts: [],
    investmentGoals: [],
    savings: [],
    propFirms: [],
  };
}

function dirtyModel() {
  const model = cleanModel();
  model.household.name = "Sucio";
  model.debts.push({ id: 2, name: "Carro", currentBalance: null, apr: null, minPayment: null, dueDay: null, sortOrder: 2 });
  model.txns.push(
    { id: 10, monthId: 1, week: 2, section: "variable", name: "Comida", date: "2026-12-11", amount: 25, accountId: 1, sortOrder: 10 },
    { id: 11, monthId: 1, week: 2, section: "variable", name: "Farmacia", date: "2026-12-13", amount: 18, accountId: null, sortOrder: 11 },
    { id: 12, monthId: 1, week: 2, section: "variable", name: "Comida", date: null, amount: 9, accountId: 1, sortOrder: 12 },
    { id: 13, monthId: 1, week: 2, section: "variable", name: "NombreViejo", date: "2026-12-14", amount: 7, accountId: 1, sortOrder: 13 },
  );
  model.budgetLines.push(
    { id: 20, group: "variable", name: "Comida", monthlyAmount: 40, week: null, sortOrder: 20 },
    { id: 21, group: "variable", name: "CategoriaBorrada", monthlyAmount: 15, week: null, sortOrder: 21 },
  );
  model.manualPayments.push(
    { id: 1, debtName: "Tarjeta", date: "2026-12-12", amount: 40, notes: "", sortOrder: 1 },
    { id: 2, debtName: "DeudaBorrada", date: "2026-12-08", amount: 12, notes: "", sortOrder: 2 },
  );
  model.plans.push(
    { id: 2, name: "Plan roto", amount: 20, dueDate: "2026-12-18", saved: 20, section: "variable", category: "Comida", paidTxnId: 999, paidDate: "2026-12-09", sortOrder: 2 },
    { id: 3, name: "Plan huérfano", amount: 10, dueDate: "2026-12-19", saved: 0, section: "variable", category: "CategoriaBorrada", paidTxnId: null, paidDate: null, sortOrder: 3 },
  );
  return model;
}

function stateOf(model) {
  const state = compute(model, today);
  state.storedPlans = model.plans;
  state.manualPayments = model.manualPayments;
  return state;
}

function keysOf(health) {
  return health.groups.flatMap((group) => group.items.map((item) => item.key));
}

function group(health, id) {
  return health.groups.find((row) => row.id === id);
}

/** Réplica de los códigos comunes de panel_data_issues sobre el modelo guardado. */
function commonPanelIssues(model) {
  const accounts = new Set(model.accounts.map((row) => row.id));
  const months = new Set(model.months.map((row) => row.id));
  const liveTxns = new Set(model.txns.map((row) => row.id));
  const issues = [];
  for (const txn of model.txns) {
    if (txn.accountId == null && txn.amount != null) issues.push(["missing_account", String(txn.id)]);
    if (txn.accountId != null && !accounts.has(txn.accountId)) issues.push(["invalid_account", String(txn.id)]);
    if (!months.has(txn.monthId)) issues.push(["invalid_month", String(txn.id)]);
  }
  const eligible = model.txns.filter((txn) =>
    txn.section !== "transferencia" && txn.transferGroupId == null && txn.amount != null && txn.date
    && String(txn.name || "").trim());
  for (let i = 0; i < eligible.length; i++) {
    for (let j = i + 1; j < eligible.length; j++) {
      const a = eligible[i], b = eligible[j];
      const same = a.date === b.date && a.amount === b.amount && a.section === b.section
        && String(a.name || "").trim().toLowerCase() === String(b.name || "").trim().toLowerCase();
      const accountOk = a.accountId == null || b.accountId == null || !accounts.has(a.accountId) || !accounts.has(b.accountId) || a.accountId === b.accountId;
      if (same && accountOk) {
        issues.push(["possible_duplicate", String(a.id)]);
        issues.push(["possible_duplicate", String(b.id)]);
      }
    }
  }
  for (const txn of model.txns) {
    if (txn.section !== "deuda" || txn.amount == null || !txn.date) continue;
    if (model.manualPayments.some((payment) => payment.debtName === txn.name && payment.date === txn.date && Number(payment.amount) === Number(txn.amount))) {
      issues.push(["possible_duplicate_debt_payment", String(txn.id)]);
    }
  }
  for (const plan of model.plans || []) {
    if (plan.paidTxnId != null && !liveTxns.has(plan.paidTxnId)) issues.push(["invalid_plan_payment", String(plan.id)]);
  }
  return issues;
}

const clean = collectDataHealth(stateOf(cleanModel()));
assert.equal(clean.total, 0, "el hogar limpio no tiene problemas");
assert.deepEqual(clean.groups, []);
assert.equal(dataHealthCount(stateOf(cleanModel())), 0);

const dirtyState = stateOf(dirtyModel());
const dirty = collectDataHealth(dirtyState);
const keys = keysOf(dirty);
assert.equal(new Set(keys).size, keys.length, "cada problema aparece una sola vez");
assert.deepEqual(dataHealthIssueKeys(dirtyState), keys);

assert.ok(group(dirty, "deudas-incompletas")?.count >= 1, "faltan deudas incompletas");
assert.ok(group(dirty, "duplicados")?.count >= 1, "faltan duplicados");
assert.ok(group(dirty, "sin-cuenta")?.count >= 1, "faltan movimientos sin cuenta");
assert.ok(group(dirty, "sin-fecha")?.count >= 1, "faltan movimientos sin fecha");
assert.ok(group(dirty, "nombres")?.count >= 1, "faltan nombres que no coinciden");
assert.ok(group(dirty, "presupuesto-duplicado")?.count >= 1, "faltan líneas de presupuesto duplicadas");
assert.ok(group(dirty, "pagos-sueltos")?.count >= 1, "faltan pagos sueltos repetidos");
assert.ok(group(dirty, "huerfanos")?.count >= 1, "faltan huérfanos");
assert.ok(group(dirty, "planes-rotos")?.count >= 1, "faltan planes con enlace roto");

for (const item of dirty.groups.flatMap((row) => row.items)) {
  assert.ok(item.href.startsWith("#/"), item.key);
  assert.ok(item.link, item.key);
  assert.ok(item.text, item.key);
}

const recon = reconciliationHealth(dirtyState);
assert.equal(group(dirty, "duplicados").count, recon.duplicateCount);
assert.equal(group(dirty, "sin-cuenta").count, recon.withoutAccount.length);
assert.equal(group(dirty, "sin-fecha").count, recon.withoutDate.length);

const panel = commonPanelIssues(dirtyModel());
const healthText = JSON.stringify(dirty);
assert.ok(panel.some(([code]) => code === "missing_account"));
assert.ok(group(dirty, "sin-cuenta").items.some((item) => item.key === "missing-account:11"));
assert.ok(panel.filter(([code]) => code === "possible_duplicate").length >= 2);
assert.ok(group(dirty, "duplicados").count >= 1);
assert.ok(panel.some(([code, id]) => code === "possible_duplicate_debt_payment" && id === "3"));
assert.ok(group(dirty, "pagos-sueltos").items.some((item) => item.key === "loose-payment:1"));
assert.ok(panel.some(([code, id]) => code === "invalid_plan_payment" && id === "2"));
assert.ok(group(dirty, "planes-rotos").items.some((item) => item.key === "broken-plan:2"));
assert.ok(healthText.includes("Farmacia") || group(dirty, "sin-cuenta").count >= 1);

const golden = compute(seedToModel(seed), today);
assert.equal(golden.debts.totalPaid, 175);
assert.equal(golden.simulator.freeLabel, "Jul-2029");

// A compressed duplicate index is essential for a household with many small
// identical purchases. The exact count stays, but the guide is a bounded preview.
for (const n of [512,3000]) {
  const rows=Array.from({length:n},(_,i)=>({id:i+1,monthId:1,section:"variable",name:"Comida",date:"2026-12-11",amount:0.01,accountId:1,week:2}));
  const st={...stateOf(cleanModel()),ledger:[{month:month(),transactions:rows}]};
  const before=JSON.stringify(st);
  const summary=collectDataHealth(st),duplicates=group(summary,"duplicados");
  assert.equal(duplicates.count,n*(n-1)/2);
  assert.equal(duplicates.items.length,24,"Guía no materializa todas las combinaciones");
  assert.equal(summary.total,dataHealthCount(st));
  assert.equal(duplicates.items.at(-1).key,"duplicate:1:25");
  assert.equal(duplicates.items[0].href,"#/detalle#duplicados");
  assert.equal(JSON.stringify(st),before);
}
console.log("PASS data-health");

// Old local data may be malformed even when the current entry forms enforce
// valid amounts and dates. A clean bill of health must not hide those rows.
const untrusted=stateOf(cleanModel());
const originalLedger=untrusted.ledger[0];
originalLedger.transactions.push(
 {...originalLedger.transactions[1],id:21,name:"Comida",amount:"7.25"},
 {...originalLedger.transactions[1],id:22,name:"Comida",amount:1.005},
 {...originalLedger.transactions[1],id:27,name:"Comida",amount:-0.01},
 {...originalLedger.transactions[1],id:28,name:"Comida",amount:100000001},
 {...originalLedger.transactions[1],id:23,name:"Comida",date:"2026-12-32"},
 {...originalLedger.transactions[1],id:24,name:"Comida",date:"2026-11-30"},
 {...originalLedger.transactions[1],id:25,name:"Comida",amount:0},
 {...originalLedger.transactions[1],id:26,name:"Comida",amount:null},
 {...originalLedger.transactions[1],id:"01",name:"Comida",amount:2},
 {...originalLedger.transactions[1],id:0,name:"Comida",amount:3}
);
const rawUntrusted=JSON.stringify(untrusted);
const report=collectDataHealth(untrusted);
assert.equal(group(report,"importes-invalidos")?.count,4,"text, subcent, negative and oversized amounts need repair, not valid zero/null");
assert.equal(group(report,"fechas-inconsistentes")?.count,2,"impossible and misfiled dates must be surfaced separately from missing date");
assert.equal(group(report,"identidades-movimiento")?.count,3,"canonical #1 and alias 01 plus non-positive ID need attention");
assert.ok(group(report,"identidades-movimiento").items.every(t=>t.href==="#/detalle"),"ambiguous identity cannot deep-link to an arbitrary row");
assert.equal(JSON.stringify(untrusted),rawUntrusted);
assert.equal(dataHealthCount(untrusted),report.total);
const truncated=collectDataHealth(untrusted,{reviewLimit:1});
assert.equal(group(truncated,"importes-invalidos").href,"#/detalle","show all reviews navigates to Movimientos, not the first individual row");
console.log("PASS malformed amount/date/identity reviews remain visible without modifying records");
