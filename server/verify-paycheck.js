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

// P2 · same-name fixed bills — payment credited by due-date proximity, not earliest name.
const sameName = compute(
  {
    ...fixture(),
    settings: { ...fixture().settings, windowDays: 30 },
    months: [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic-2026", sortOrder: 1 }],
    accounts: [{ id: 1, kind: "banco", openingBalance: 200, name: "Banco", sortOrder: 1 }],
    debts: [],
    budgetLines: [
      { id: 1, group: "fijo", name: "Internet", monthlyAmount: 40, dueDay: 5, sortOrder: 1 },
      { id: 2, group: "fijo", name: "Internet", monthlyAmount: 60, dueDay: 25, sortOrder: 2 },
    ],
    txns: [
      {
        id: 1,
        monthId: 1,
        week: 4,
        name: "Internet",
        section: "fijo",
        amount: 60,
        date: "2026-12-25",
        accountId: 1,
      },
    ],
  },
  new Date(2026, 11, 1),
);
const samePlan = planPaycheck(sameName, {
  ...paycheckDefaults(sameName),
  net: "500",
  essentials: "0",
  weekly: "0",
  floor: "0",
  payday: "2026-12-04",
});
// Payday 12-04 is before the day-5 bill, so "due until payday" stays 0; assert calendar attribution.
assert.equal(samePlan.due, 0);
assert.equal(paycheckDefaults(sameName).cash, "200");
const day5 = samePlan.timeline.find((row) => row.date === "2026-12-05");
assert.equal(day5.items.find((i) => i.name === "Internet").amount, 40);
assert.ok(!samePlan.timeline.some((row) => row.date === "2026-12-25" && row.items.some((i) => i.name === "Internet")));

// P2 · future non-fijo ledger hit must not double-count against calendar rent.
const futureHit = compute(
  {
    ...fixture(),
    accounts: [{ id: 1, kind: "banco", openingBalance: 1000, name: "Banco", sortOrder: 1 }],
    debts: [],
    budgetLines: [{ id: 1, group: "fijo", name: "Renta", monthlyAmount: 500, dueDay: 20, sortOrder: 1 }],
    txns: [
      {
        id: 1,
        monthId: 1,
        week: 3,
        name: "Misc",
        section: "variable",
        amount: 500,
        date: "2026-12-20",
        accountId: 1,
      },
    ],
  },
  new Date(2026, 11, 16),
);
assert.equal(paycheckDefaults(futureHit).cash, "1000");
const futurePlan = planPaycheck(futureHit, {
  ...paycheckDefaults(futureHit),
  net: "0",
  essentials: "0",
  weekly: "0",
  floor: "0",
  payday: "2026-12-18",
});
assert.equal(futurePlan.horizons[0].balance, 500);
assert.ok(futurePlan.warnings.some((w) => w.includes("movimientos futuros")));

// Control: future fijo payment credits the bill and cash suggestion stays reconciled-to-today.
const futureFijo = compute(
  {
    ...fixture(),
    accounts: [{ id: 1, kind: "banco", openingBalance: 1000, name: "Banco", sortOrder: 1 }],
    debts: [],
    budgetLines: [{ id: 1, group: "fijo", name: "Renta", monthlyAmount: 500, dueDay: 20, sortOrder: 1 }],
    txns: [
      {
        id: 1,
        monthId: 1,
        week: 3,
        name: "Renta",
        section: "fijo",
        amount: 500,
        date: "2026-12-20",
        accountId: 1,
      },
    ],
  },
  new Date(2026, 11, 16),
);
assert.equal(paycheckDefaults(futureFijo).cash, "1000");
const paidPlan = planPaycheck(futureFijo, {
  ...paycheckDefaults(futureFijo),
  net: "0",
  essentials: "0",
  weekly: "0",
  floor: "0",
  payday: "2026-12-18",
});
assert.equal(paidPlan.due, 0);
assert.ok(!paidPlan.timeline.some((row) => row.date === "2026-12-20" && row.items.length));

// P3 · exact duplicate fixed lines warn instead of silent-only merge.
const dups = compute(
  {
    ...fixture(),
    accounts: [{ id: 1, kind: "banco", openingBalance: 0, name: "Banco", sortOrder: 1 }],
    debts: [],
    budgetLines: [
      { id: 1, group: "fijo", name: "Gym", monthlyAmount: 30, dueDay: 10, sortOrder: 1 },
      { id: 2, group: "fijo", name: "Gym", monthlyAmount: 30, dueDay: 10, sortOrder: 2 },
    ],
    txns: [],
  },
  new Date(2026, 11, 16),
);
const dupPlan = planPaycheck(dups, {
  ...paycheckDefaults(dups),
  cash: "0",
  net: "100",
  essentials: "0",
  weekly: "0",
  floor: "0",
  payday: "2026-12-18",
});
assert.ok(dupPlan.warnings.some((w) => w.includes("posible duplicado")));
// After the 16th, next Gym due is Jan 10 (merged $60).
assert.equal(dupPlan.timeline.find((row) => row.date === "2027-01-10").items[0].amount, 60);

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

