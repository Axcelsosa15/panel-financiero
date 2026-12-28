import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { seedToModel } from "../src/clientStore.js";
import { initialData } from "./initial.js";
import seed from "./seed-data.json" with { type: "json" };
import { paycheckDefaults, planPaycheck } from "../src/paycheck.js";
import { buildCashForecast, forecastUntilPayday } from "../src/cashForecast.js";
import { liquidityCashForecast } from "../src/liquidityTimeline.js";
import { forecastWindow } from "../src/financialMap.js";

const today = new Date(2026, 11, 16, 12);
const isoToday = "2026-12-16";

function baseModel(extra = {}) {
  const model = seedToModel(initialData(today));
  model.accounts = [{ id: 1, name: "Banco QA", kind: "banco", openingBalance: 800, sortOrder: 1 }];
  model.budgetLines = [];
  model.debts = [];
  model.txns = [];
  model.plans = [];
  return Object.assign(model, extra);
}

function stateOf(extra) {
  const model = baseModel(extra);
  return { ...compute(model, today), settings: model.settings };
}

const goldenModel = seedToModel(seed);
const golden = { ...compute(goldenModel, new Date(2026, 11, 16)), settings: goldenModel.settings };
assert.equal(golden.debts.totalPaid, 745);
assert.equal(golden.simulator.freeLabel, "Jul-2029");
const goldenForecast = buildCashForecast(golden, { days: 90 });
assert.equal(golden.debts.totalPaid, 745);
assert.equal(golden.simulator.freeLabel, "Jul-2029");
assert.equal(goldenForecast.horizons.map((row) => row.days).join(","), "30,60,90");
assert.ok(goldenForecast.readOnly);

assert.deepEqual(forecastWindow(isoToday, 30), { from: isoToday, to: "2027-01-14", days: 30 });

// Months without income: cash only falls with dated obligations.
const dry = stateOf({
  budgetLines: [{ id: 1, name: "Renta", group: "fijo", monthlyAmount: 250, dueDay: 20, sortOrder: 1 }],
});
const dryBefore = JSON.stringify(dry);
const dryForecast = buildCashForecast(dry, { days: 30, weekly: "0" });
assert.equal(JSON.stringify(dry), dryBefore, "el pronóstico no muta el estado");
assert.equal(dryForecast.start, 800);
assert.equal(dryForecast.net, 0);
assert.ok(dryForecast.rows.every((row) => !row.payday));
assert.ok(dryForecast.minimum < dryForecast.start);
assert.equal(dryForecast.minimumDate, "2026-12-20");
assert.equal(dryForecast.minimum, 550);
assert.equal(liquidityCashForecast(dry, 30, "0").minimum, dryForecast.minimum);

// Paycheck on the same day as a due date: bills clear before the deposit.
const sameDay = stateOf({
  accounts: [{ id: 1, name: "Banco QA", kind: "banco", openingBalance: 400, sortOrder: 1 }],
  budgetLines: [{ id: 1, name: "Renta", group: "fijo", monthlyAmount: 300, dueDay: 18, sortOrder: 1 }],
  settings: { ...baseModel().settings, paycheck: { net: 500, weekly: 0, floor: 50, essentials: 0, extra: 0, hourlyNet: 0 } },
});
const sameForecast = buildCashForecast(sameDay, { days: 30, weekly: "0" });
const paydayRow = sameForecast.rows.find((row) => row.date === "2026-12-18");
assert.equal(sameForecast.payday, "2026-12-18");
assert.ok(paydayRow.payday);
assert.equal(paydayRow.low, 100, "el mínimo del día de cobro es después de la renta y antes o igual al cierre");
assert.equal(paydayRow.closing, 600);
assert.equal(sameForecast.minimum, 100);
assert.equal(sameForecast.minimumDate, "2026-12-18");
assert.equal(sameForecast.firstBelowFloor, null);

// Paid plans are already in the ledger and must not be subtracted again.
const unpaid = stateOf({
  plans: [{ id: 1, name: "Reparación QA", section: "variable", amount: 120, saved: 0, dueDate: "2026-12-19", accountId: 1, sortOrder: 1 }],
});
const paid = stateOf({
  txns: [{ id: 9, monthId: unpaid.activeMonth.id, week: 3, name: "Reparación QA", section: "variable", amount: 120, date: isoToday, accountId: 1, sortOrder: 1 }],
  plans: [{ id: 1, name: "Reparación QA", section: "variable", amount: 120, saved: 0, dueDate: "2026-12-19", accountId: 1, paidTxnId: 9, paidDate: isoToday, sortOrder: 1 }],
});
const unpaidForecast = buildCashForecast(unpaid, { days: 30, weekly: "0" });
const paidForecast = buildCashForecast(paid, { days: 30, weekly: "0" });
assert.equal(unpaidForecast.start, 800);
assert.equal(unpaidForecast.minimum, 680);
assert.equal(paidForecast.start, 680);
assert.equal(paidForecast.minimum, 680, "el plan pagado no se resta otra vez");
assert.ok(!paidForecast.rows.some((row) => row.items.some((item) => item.kind === "expense-plan")));

// Income plans count once; a plan on payday is skipped when the net paycheck is set.
const incomePlan = stateOf({
  plans: [{ id: 2, name: "Bono", section: "ingreso", amount: 90, dueDate: "2026-12-22", accountId: 1, sortOrder: 1 }],
});
const incomeForecast = buildCashForecast(incomePlan, { days: 30, weekly: "0" });
assert.equal(incomeForecast.closing, 890);
assert.ok(incomeForecast.rows.find((row) => row.date === "2026-12-22").items.some((item) => item.kind === "income-plan"));

// Match Cheque on the 7-day horizon through the next payday.
const chequeState = compute({
  household: { id: 1, name: "Demo" },
  settings: { monthChoice: "AUTO", extraPayment: null, strategy: "Avalancha", windowDays: 1, emergencyFund: null },
  months: [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic-2026", sortOrder: 1 }],
  accounts: [
    { id: 1, kind: "banco", openingBalance: 470, name: "Banco", sortOrder: 1 },
    { id: 2, kind: "efectivo", openingBalance: 50, name: "Efectivo", sortOrder: 2 },
  ],
  budgetLines: [{ id: 1, group: "fijo", name: "Renta", monthlyAmount: 320, dueDay: 18, sortOrder: 1 }],
  debts: [{ id: 1, name: "Equipo", currentBalance: 900, minPayment: 80, dueDay: 17, apr: 0, sortOrder: 1 }],
  debtPayments: [],
  manualPayments: [],
  txns: [{ id: 1, monthId: 1, week: 3, name: "Renta", section: "fijo", amount: 20, date: isoToday, accountId: 1 }],
  categories: [], investments: [], investmentAccounts: [], investmentGoals: [], savings: [], propFirms: [],
}, today);
const chequeInput = { ...paycheckDefaults(chequeState), net: "500", essentials: "50", weekly: "150", floor: "100" };
const chequePlan = planPaycheck(chequeState, chequeInput);
const matched = forecastUntilPayday(chequeState, chequeInput);
assert.equal(chequePlan.horizons[0].low, 70);
assert.equal(matched.forecastLow, chequePlan.horizons[0].low);
assert.equal(matched.match, true);
const cheque30 = buildCashForecast(chequeState, { days: 30, matchPaycheck: true, paycheckInput: chequeInput, weekly: chequeInput.weekly });
assert.equal(cheque30.horizons[0].low, chequePlan.horizons[1].low);
assert.equal(cheque30.closing, chequePlan.horizons[1].balance);

// Weekly what-if is local: more weekly spend lowers the projected minimum.
const weeklyBase = buildCashForecast(sameDay, { days: 60, weekly: "0" });
const weeklyHigh = buildCashForecast(sameDay, { days: 60, weekly: "80" });
assert.equal(weeklyHigh.minimum, weeklyBase.minimum, "el mínimo del día de cobro ocurre antes del depósito y de la reserva semanal");
assert.ok(weeklyHigh.closing < weeklyBase.closing);
assert.equal(weeklyHigh.readOnly, true);
assert.deepEqual(weeklyHigh.horizons.map((row) => row.days), [30, 60, 90]);
const dryWeekly = buildCashForecast(dry, { days: 30, weekly: "40" });
assert.ok(dryWeekly.minimum < dryForecast.minimum);

console.log("PASS cash forecast: goldens, dry months, payday+due, paid plans once, income plans, Cheque match, weekly scenario");
