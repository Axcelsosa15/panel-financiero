import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { compute, monthsIfConstantPayment, roundHalfAway } from "./finance.js";
import { openDb, loadModel } from "./db.js";
import { makeCheck } from "./verify-check.js";

const dbFile = path.join(os.tmpdir(), `panel-verify-${process.pid}.db`);
fs.rmSync(dbFile, { force: true });
process.env.DB_PATH = dbFile;

const failures = [];
const check = makeCheck(failures);

const db = openDb(dbFile);
const model = loadModel(db);
const today = new Date(2026, 11, 16);
const state = compute(model, today);

check("active month", state.activeMonth?.label, "Dic-2026");
check("debt total", state.debts.totalBalance, 21235.5);
check("debt total rounded", roundHalfAway(state.debts.totalBalance, 0), 21236);
check("minimums", state.debts.totalMin, 862);
check("minimums rounded", roundHalfAway(state.debts.totalMin, 0), 862);
check("apr rounded", roundHalfAway(state.debts.weightedApr * 100, 1), 16.5);
check("interest month rounded", roundHalfAway(state.debts.interestMonth, 0), 293);
// AUD-032 (decided by Axcel, Dec 30): only the «deuda» section pays a debt.
// The seed records Carro's $220 + $350 as «fijo», so they no longer count;
// Pasivos points at them instead of hiding the difference.
check("total paid", state.debts.totalPaid, 175);
check("carro paid", state.debts.rows.find((d) => d.name === "Carro").totalPaid, 0);
check("carro fijo rows flagged", JSON.stringify(state.debts.rows.find((d) => d.name === "Carro").otherSectionPayments), JSON.stringify({ count: 2, amount: 570 }));
check("incomplete", state.debts.incomplete, 6);
check("overdue count", state.debts.overdueCount, 6);
check("overdue total", state.debts.overdueTotal, 682);
const carro = state.debts.rows.find((d) => d.name === "Carro");
check("carro overdue", carro.overdue, true);
check("carro days overdue", carro.daysOverdue, 11);
check("carro overdue amount", carro.overdueAmount, 455);
check("carro cycle due", carro.cycleDue, "2026-12-05");
const seguroAuto = state.debts.rows.find((d) => d.name === "Seguro auto");
check("seguro auto not overdue (no due day)", seguroAuto.overdue, false);
// Plazos 2 y 3 empatan en APR: «Mayor APR» usa el mismo desempate que el simulador (menor saldo), que ataca primero Plazos 3 (ver «order» abajo).
check("highest apr", state.debts.highest.name, "Plazos 3");
check("smallest", state.debts.smallest.name, "Plazos 3");
check("collections", state.debts.collections.count, 0);
check("sim months", state.simulator.months, 31);
check("sim free", state.simulator.freeLabel, "Jul-2029");
check("sim interest", roundHalfAway(state.simulator.interest, 0), 5018);
check("min interest", roundHalfAway(state.simulator.minimumInterest, 0), 7154);
check("savings", roundHalfAway(state.simulator.savings, 0), 2136);
check("min months label", state.simulator.minimumMonthsLabel, "No se liquida (30+ años)");
check("months saved blank", state.simulator.monthsSaved, null);
check("start", state.simulator.startLabel, "Ene-2027");
check("simulated count", state.simulator.count, 8);
check("without balance", state.simulator.withoutBalance.length, 4);
check("upcoming sum", state.upcoming.sumAll, 682);
check("upcoming 15", state.upcoming.sum15, 0);
check("upcoming 7", state.upcoming.count7, 0);
check("upcoming rows", state.upcoming.rows.length, 6);
check("first upcoming", state.upcoming.rows[0].name, "Carro");
check("income zero", state.dashboard.income, 0);
check("budget fixed", state.budget.fijo.amount, 1625);
check("budget ingreso group", state.budget.ingreso.amount, 0);
check("budget income kpi", state.budgetIncome, 0);
check("budget weeks buckets", state.budgetWeeks.length, 5);
check("budget mes lines", state.budgetWeeks.find((row) => row.week == null).groups.fijo.lines.length, state.budget.fijo.lines.length);
check("budget total excludes ingreso", state.budgetTotal, 1625);
check("no income alert", state.alerts[6].count, 1);
check("incomplete alert", state.alerts[5].count, 6);
check("over income alert", state.alerts[7].count, 0);
check("flow alert detail", state.alerts[7].detail, "Gastas menos de lo que entra");

const byName = Object.fromEntries(state.simulator.rows.map((row) => [row.name, row]));
check("plazos3 month", byName["Plazos 3"].payoff, 8);
check("plazos3 interest", roundHalfAway(byName["Plazos 3"].interest, 0), 11);
check("plazos2 interest", roundHalfAway(byName["Plazos 2"].interest, 0), 34);
check("plazos1 month", byName["Plazos 1"].payoff, 12);
check("plazos1 interest", roundHalfAway(byName["Plazos 1"].interest, 0), 113);
check("tarjetaA month", byName["Tarjeta A"].payoff, 9);
check("carro month", byName.Carro.payoff, 30);
check("carro interest", roundHalfAway(byName.Carro.interest, 0), 4703);
check("carro min month", byName.Carro.minimumPayoff, 49);
check("carro min interest", roundHalfAway(byName.Carro.minimumInterest, 0), 6799);
check("carro min label", byName.Carro.minimumPayoffLabel, "Ene-2031");
check("seguro auto min", byName["Seguro auto"].minimumPayoff, null);
check("estudiantil month", byName["Préstamo estudiantil"].payoff, 18);
check("estudiantil label", byName["Préstamo estudiantil"].payoffLabel, "Jun-2028");
check("order", state.simulator.rows.map((row) => row.name).join("|"), "Plazos 3|Plazos 2|Plazos 1|Tarjeta A|Tarjeta B|Carro|Seguro auto|Préstamo estudiantil");

const sep = state.annual.history.find((row) => row.label === "Hist Sep-2026");
const oct = state.annual.history.find((row) => row.label === "Hist Oct-2026");
check("sep income", sep.ingreso, 1820);
check("sep fixed via flow parts", sep.spent, 735 + 295 + 175);
check("sep savings", sep.ahorro, 110);
check("sep flow", sep.flow, 505);
check("oct income", oct.ingreso, 480);
check("oct flow", oct.flow, 130);
check("plan months", state.annual.rows.length, 12);
check("plan with data", state.annual.average.months, 0);
check("ytd income", state.annual.ytd.ingreso, 0);
check("elapsed", state.kpis.elapsed, 16);
check("remaining", state.kpis.remaining, 16);
check("daily budget", state.kpis.dailyBudget, 1625 / 16);
// Mes sin movimientos: no se acusa de gastar de más ni de no ahorrar; se pide empezar por el ingreso.
check("suggestions", state.suggestions.length, 2);
check("empty month suggestion", state.suggestions[0].startsWith("Todavía no anotas movimientos"), true);
check("empty month traffic", state.traffic.flow, "Sin movimientos todavía");
check("days in month", state.kpis.daysInMonth, 31);

const snow = compute({ ...model, settings: { ...model.settings, strategy: "Bola de nieve" } }, today);
check("snow months", snow.simulator.months, 31);
check("snow interest", roundHalfAway(snow.simulator.interest, 0), 5227);

const carroDebt = model.debts.find((d) => d.name === "Carro");
const paidCarro = compute({
  ...model,
  txns: [
    ...model.txns,
    {
      id: 91001,
      monthId: model.months.find((month) => month.label === "Dic-2026").id,
      week: 1,
      section: "deuda",
      name: "Carro",
      date: "2026-12-04",
      amount: carroDebt.minPayment,
      notes: null,
      paid: null,
      method: null,
      sortOrder: 1,
      accountId: null,
      transferGroupId: null,
      transferLeg: null,
    },
  ],
}, today);
const carroPaidRow = paidCarro.debts.rows.find((d) => d.name === "Carro");
check("carro paid clears overdue", carroPaidRow.overdue, false);
check("overdue count after carro pay", paidCarro.debts.overdueCount, 5);

const beforeDue = compute(model, new Date(2026, 11, 3));
check("before due day not overdue", beforeDue.debts.rows.find((d) => d.name === "Carro").overdue, false);
check("before due overdue count", beforeDue.debts.overdueCount, 0);

const overrideModel = {
  ...model,
  debts: model.debts.map((debt) => (debt.name === "Carro" ? { ...debt, overdueOverride: 100 } : debt)),
};
const overridden = compute(overrideModel, today);
const carroOverride = overridden.debts.rows.find((d) => d.name === "Carro");
check("carro overdue override amount", carroOverride.overdueAmount, 100);
check("carro overdue override flag", carroOverride.overdue, true);
check("overdue total with override", overridden.debts.overdueTotal, 682 - 455 + 100);
check("override keeps total paid", overridden.debts.totalPaid, 175);
const clearedOverride = compute({
  ...model,
  debts: model.debts.map((debt) => (debt.name === "Carro" ? { ...debt, overdueOverride: null } : debt)),
}, today);
check("clear override restores amount", clearedOverride.debts.rows.find((d) => d.name === "Carro").overdueAmount, 455);

const closed = monthsIfConstantPayment(15420.5, 0.189, 455);
// La fórmula continua daba 48.83 meses; el plazo ahora es el número entero de
// pagos, el mismo del Simulador (PF-AUDIT-027): 49.
check("carro: 49 pagos, como el Simulador", closed, 49);

const extra = compute({ ...model, settings: { ...model.settings, extraPayment: 200 } }, today);
if (!(extra.simulator.months < 31)) failures.push(`extra payment should shorten payoff, got ${extra.simulator.months}`);
else console.log(`ok  extra 200 months ${extra.simulator.months}`);

const dic = model.months.find((month) => month.label === "Dic-2026");
const transferModel = {
  ...model,
  accounts: [
    { id: 1, name: "Banco", kind: "banco", openingBalance: 1000, sortOrder: 1 },
    { id: 2, name: "Efectivo", kind: "efectivo", openingBalance: 100, sortOrder: 2 },
  ],
  txns: [
    ...model.txns,
    {
      id: 90001, monthId: dic.id, week: 3, section: "transferencia", name: "→ Efectivo", date: "2026-12-16",
      amount: 50, notes: null, paid: null, method: null, sortOrder: 1,
      accountId: 1, transferGroupId: 1, transferLeg: "out",
    },
    {
      id: 90002, monthId: dic.id, week: 3, section: "transferencia", name: "← Banco", date: "2026-12-16",
      amount: 50, notes: null, paid: null, method: null, sortOrder: 2,
      accountId: 2, transferGroupId: 1, transferLeg: "in",
    },
  ],
};
const transferState = compute(transferModel, today);
check("transfer keeps income", transferState.dashboard.income, state.dashboard.income);
check("transfer keeps flow", transferState.dashboard.flow, state.dashboard.flow);
check("transfer keeps total paid", transferState.debts.totalPaid, 175);
check("transfer banco balance", transferState.accounts.rows.find((row) => row.name === "Banco").balance, 950);
check("transfer cash balance", transferState.accounts.rows.find((row) => row.name === "Efectivo").balance, 150);
check("transfer group count", transferState.transfers.length, 1);

const propModel = {
  ...model,
  propEvals: [
    { id: 1, firmName: "FTMO", label: "50k", cost: 300, purchaseDate: "2026-01-10", status: "quemada", payoutAmount: null, payoutDate: null, notes: null, sortOrder: 1 },
    { id: 2, firmName: "FTMO", label: "50k #2", cost: 300, purchaseDate: "2026-03-01", status: "pagada", payoutAmount: 1200, payoutDate: "2026-06-01", notes: null, sortOrder: 2 },
    { id: 3, firmName: "Topstep", label: null, cost: 150, purchaseDate: "2026-08-01", status: "aprobada", payoutAmount: null, payoutDate: null, notes: null, sortOrder: 3 },
  ],
};
const propState = compute(propModel, today);
check("prop spent", propState.propFirms.spent, 750);
check("prop quemadas", propState.propFirms.quemada, 1);
check("prop passed", propState.propFirms.passed, 2);
check("prop payouts", propState.propFirms.payouts, 1200);
check("prop net", propState.propFirms.net, 450);
check("prop keeps total paid", propState.debts.totalPaid, 175);
check("prop empty default", state.propFirms.count, 0);

const invModel = {
  ...model,
  investmentAccounts: [
    { id: 1, name: "Vault", notes: null, sortOrder: 1 },
    { id: 2, name: "Robinhood", notes: null, sortOrder: 2 },
  ],
  investments: [
    { id: 1, name: "VOO", assetClass: "fondos", currentValue: 5000, costBasis: 4500, notes: null, sortOrder: 1, investmentAccountId: 1 },
    { id: 2, name: "BTC", assetClass: "crypto", currentValue: 2000, costBasis: 2500, notes: null, sortOrder: 2, investmentAccountId: 2 },
  ],
  investmentGoals: [
    { id: 1, name: "Meta Vault", targetAmount: 10000, targetDate: "2027-12-31", investmentAccountId: 1, notes: null, sortOrder: 1 },
    { id: 2, name: "Meta total", targetAmount: 7000, targetDate: null, investmentAccountId: null, notes: null, sortOrder: 2 },
  ],
};
const invState = compute(invModel, today);
check("inv total value", invState.investments.totalValue, 7000);
check("inv total gain", invState.investments.totalGain, 0);
check("inv keeps income", invState.dashboard.income, state.dashboard.income);
check("inv empty default", state.investments.count, 0);
check("inv accounts empty default", state.investments.accounts.count, 0);
check("inv goals empty default", state.investments.goals.count, 0);
check("inv account vault value", invState.investments.accounts.rows.find((row) => row.name === "Vault").totalValue, 5000);
check("inv account tag", invState.investments.rows.find((row) => row.name === "VOO").accountName, "Vault");
check("inv goal vault progress", invState.investments.goals.rows.find((row) => row.name === "Meta Vault").progressPct, 0.5);
check("inv goal vault remaining", invState.investments.goals.rows.find((row) => row.name === "Meta Vault").remaining, 5000);
check("inv goal portfolio progress", invState.investments.goals.rows.find((row) => row.name === "Meta total").progressPct, 1);
check("inv untagged still sums", compute({
  ...model,
  investments: [
    { id: 1, name: "Cash", assetClass: "efectivo_broker", currentValue: 100, costBasis: null, notes: null, sortOrder: 1 },
  ],
}, today).investments.totalValue, 100);

check("savings empty default", state.savings.count, 0);
check("equity productive default", state.equity.productive, 0);
const saveModel = {
  ...invModel,
  savings: [
    { id: 1, name: "HYSA", balance: 3000, apr: 0.045, notes: null, sortOrder: 1 },
    { id: 2, name: "CD", balance: 2000, apr: 0.05, notes: null, sortOrder: 2 },
  ],
};
const saveState = compute(saveModel, today);
check("savings total", saveState.savings.totalBalance, 5000);
check("savings annual yield", roundHalfAway(saveState.savings.totalAnnualYield, 2), 235);
check("savings best yield name", saveState.savings.bestYield.name, "CD");
check("equity productive", saveState.equity.productive, 12000);
check("equity savings slice", saveState.equity.savings, 5000);
check("balance includes savings", saveState.balance.savings, 5000);
check("balance net with savings", saveState.balance.netWorth, saveState.balance.liquid + saveState.balance.investments + saveState.balance.savings - saveState.balance.debts);

const weeklyBudgetModel = {
  ...model,
  budgetLines: [
    ...model.budgetLines,
    { id: 9001, group: "ingreso", name: "Nómina", monthlyAmount: 1000, dueDay: null, week: 1, sortOrder: 100 },
    { id: 9002, group: "variable", name: "Comida", monthlyAmount: 200, dueDay: null, week: 1, sortOrder: 101 },
    { id: 9003, group: "variable", name: "Comida", monthlyAmount: 150, dueDay: null, week: 2, sortOrder: 102 },
  ],
  txns: [
    ...model.txns,
    {
      id: 91001, monthId: dic.id, week: 1, section: "ingreso", name: "Nómina", date: "2026-12-03",
      amount: 1000, notes: null, paid: null, method: null, sortOrder: 1,
      accountId: null, transferGroupId: null, transferLeg: null,
    },
    {
      id: 91002, monthId: dic.id, week: 1, section: "variable", name: "Comida", date: "2026-12-04",
      amount: 80, notes: null, paid: null, method: null, sortOrder: 2,
      accountId: null, transferGroupId: null, transferLeg: null,
    },
    {
      id: 91003, monthId: dic.id, week: 2, section: "variable", name: "Comida", date: "2026-12-10",
      amount: 40, notes: null, paid: null, method: null, sortOrder: 3,
      accountId: null, transferGroupId: null, transferLeg: null,
    },
  ],
};
const weeklyBudget = compute(weeklyBudgetModel, today);
const week1 = weeklyBudget.budgetWeeks.find((row) => row.week === 1);
const week2 = weeklyBudget.budgetWeeks.find((row) => row.week === 2);
const comidaW1 = week1.groups.variable.lines.find((line) => line.name === "Comida");
const comidaW2 = week2.groups.variable.lines.find((line) => line.name === "Comida");
const nomina = week1.groups.ingreso.lines.find((line) => line.name === "Nómina");
check("week ingreso planned", week1.income, 1000);
check("week ingreso actual", week1.incomeActual, 1000);
check("week ingreso status", nomina.status, "OK");
check("week1 comida spent", comidaW1.spent, 80);
check("week2 comida spent", comidaW2.spent, 40);
check("week budget total still expenses only", weeklyBudget.budgetTotal, 1625 + 200 + 150);
check("week keeps debt paid", weeklyBudget.debts.totalPaid, 175);

check("balance debts", state.balance.debts, state.debts.totalBalance);
check("balance savings default", state.balance.savings, 0);
check("balance net worth", state.balance.netWorth, state.balance.liquid + state.balance.investments + state.balance.savings - state.balance.debts);
const richBalance = compute({
  ...invModel,
  accounts: [
    { id: 1, name: "Banco", kind: "banco", openingBalance: 1000, sortOrder: 1 },
  ],
  propEvals: propModel.propEvals,
}, today);
check("balance liquid", richBalance.balance.liquid, 1000);
check("balance with inv", richBalance.balance.investments, 7000);
check("balance net", richBalance.balance.netWorth, 1000 + 7000 + richBalance.balance.savings - richBalance.debts.totalBalance);

function cleanupTempDb() {
  try {
    db.close();
  } catch {
    // already closed
  }
  fs.rmSync(dbFile, { force: true });
  fs.rmSync(`${dbFile}-wal`, { force: true });
  fs.rmSync(`${dbFile}-shm`, { force: true });
}

if (failures.length) {
  console.error("\nFAILED");
  for (const failure of failures) console.error("  " + failure);
  cleanupTempDb();
  process.exit(1);
}
console.log("\nAll checks passed");
cleanupTempDb();
