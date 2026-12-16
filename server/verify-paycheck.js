import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { paycheckDefaults, planPaycheck } from "../src/paycheck.js";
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
      windowDays: 1,
      emergencyFund: null,
    },
    months: [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic-2026", sortOrder: 1 }],
    accounts: [
      { id: 1, kind: "banco", openingBalance: 450, name: "Banco", sortOrder: 1 },
      { id: 2, kind: "efectivo", openingBalance: 50, name: "Efectivo", sortOrder: 2 },
      { id: 3, kind: "tarjeta", openingBalance: 7000, name: "Tarjeta", sortOrder: 3 },
    ],
    budgetLines: [{ id: 1, group: "fijo", name: "Renta", monthlyAmount: 320, dueDay: 18, sortOrder: 1 }],
    debts: [{ id: 1, name: "Equipo", currentBalance: 900, minPayment: 80, dueDay: 17, apr: 0, sortOrder: 1 }],
    debtPayments: [],
    manualPayments: [],
    txns: [{ id: 1, monthId: 1, week: 3, name: "Renta", section: "fijo", amount: 20, date: "2026-12-16" }],
    categories: [],
    investments: [],
    investmentAccounts: [],
    investmentGoals: [],
    savings: [],
    propFirms: [],
  };
}

const model = fixture();
const state = compute(model, new Date(2026, 11, 16));
const snapshot = JSON.stringify(state);
const defaults = paycheckDefaults(state);
assert.equal(defaults.cash, "500");
assert.equal(defaults.payday, "2026-12-18");
assert.ok(planPaycheck(state, defaults).error);
const input = { ...defaults, net: "500", essentials: "50", weekly: "150", floor: "100" };
const plan = planPaycheck(state, input);
assert.equal(plan.due, 380);
assert.equal(plan.shortfall, 30);
assert.equal(plan.available, 0);
assert.equal(plan.horizons[0].gap, "2026-12-18");
assert.equal(plan.horizons[0].low, 70);
assert.equal(plan.horizons[0].balance, 420);
assert.deepEqual(plan.horizons.map((h) => h.days), [7, 30, 90, 365]);
assert.equal(plan.timeline.filter((e) => e.payday).length, 52);
assert.equal(planPaycheck(state, { ...input, cash: "600.25", extra: "20.15" }).available, 50.1);
assert.ok(planPaycheck(state, { ...input, payday: "2026-12-24" }).error);
assert.ok(planPaycheck(state, { ...input, weekly: "-1" }).error);
assert.equal(JSON.stringify(state), snapshot);
const friday = compute(
  { ...model, debts: [], txns: [], budgetLines: [{ ...model.budgetLines[0], dueDay: 31 }] },
  new Date(2027, 0, 29),
);
assert.equal(paycheckDefaults(friday).payday, "2027-02-05");
const bills = planPaycheck(friday, { ...input, payday: "2027-02-05" }).timeline.filter((row) => row.items.length);
assert.deepEqual(bills.slice(0, 3).map((row) => row.date), ["2027-01-31", "2027-02-28", "2027-03-31"]);
assert.equal(planPaycheck({ ...state, debts: { rows: [{ name: "Missing" }] } }, input).warnings.length, 1);
const server = await createServer({
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false },
  appType: "custom",
});
try {
  const Page = (await server.ssrLoadModule("/src/pages/Paycheck.jsx")).default;
  const html = renderToString(createElement(Page, { state }));
  assert.match(html, /Mi cheque/);
  assert.match(html, /2026-12-18/);
} finally {
  await server.close();
}
console.log("ok  paycheck projection, payment timing, scenarios, month ends and page rendering");
