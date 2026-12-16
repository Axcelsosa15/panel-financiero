import { initialData } from "./initial.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { compute, monthsIfConstantPayment, roundHalfAway } from "./finance.js";
import { openDb, loadModel } from "./db.js";

const dbFile = path.join(os.tmpdir(), `panel-verify-${process.pid}.db`);
fs.rmSync(dbFile, { force: true });
process.env.DB_PATH = dbFile;

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected) || (typeof expected === "number" && typeof actual === "number" && Math.abs(actual - expected) < 1e-6);
  if (!ok) failures.push(`${name}: expected ${expected}, got ${actual}`);
  else console.log(`ok  ${name}`);
}

const db = openDb(dbFile);
const model = loadModel(db);
const today = new Date(2026, 11, 16);
check("empty SQLite debts", model.debts.length, 0);
check("empty SQLite transactions", model.txns.length, 0);
model.months = initialData(today).months.map((row,i) => ({...row,id:i+1}));
model.months.push({ id: 13, kind: "history", year: 2026, month: 9, label: "Hist Sep-2026", sortOrder: 13 });
model.debts = [
  {id:1,name:"A",currentBalance:2000,apr:0.12,minPayment:100,dueDay:20},
  {id:2,name:"B",currentBalance:500,apr:0.06,minPayment:50,dueDay:25},
  {id:3,name:"C",currentBalance:null,apr:null,minPayment:null,dueDay:null}
];
model.budgetLines = [{id:1,group:"fijo",name:"Casa",monthlyAmount:1000,dueDay:27}];
model.txns = [
  {id:1,monthId:13,week:1,section:"deuda",name:"A",amount:100},
  {id:2,monthId:13,week:1,section:"ingreso",name:"A",amount:700},
  {id:3,monthId:13,week:1,section:"ahorro",name:"Fondo",amount:50}
];
const state = compute(model, today);
check("active month", state.activeMonth.label, "Dic-2026");
check("debt total", state.debts.totalBalance, 2500);
check("minimums", state.debts.totalMin, 150);
check("weighted APR", state.debts.weightedApr, .108);
check("interest month", state.debts.interestMonth, 22.5);
check("income is not payment", state.debts.totalPaid, 100);
check("incomplete", state.debts.incomplete, 1);
check("highest apr", state.debts.highest.name, "A");
check("smallest", state.debts.smallest.name, "B");
check("collections", state.debts.collections.count, 0);
check("start", state.simulator.startLabel, "Ene-2027");
check("simulated count", state.simulator.count, 2);
check("without balance", state.simulator.withoutBalance.length, 1);
check("upcoming sum", state.upcoming.sumAll, 1150);
check("upcoming 15", state.upcoming.sum15, 1150);
check("upcoming 7", state.upcoming.count7, 1);
check("upcoming rows", state.upcoming.rows.length, 3);
check("first upcoming", state.upcoming.rows[0].name, "A");
check("income zero", state.dashboard.income, 0);
check("budget fixed", state.budget.fijo.amount, 1000);
check("budget income kpi", state.budgetIncome, 0);
check("budget weeks buckets", state.budgetWeeks.length, 5);
check("budget mes lines", state.budgetWeeks.find(row => row.week == null).groups.fijo.lines.length, 1);
check("no income alert", state.alerts[6].count, 1);
check("incomplete alert", state.alerts[5].count, 1);
const sep = state.annual.history[0];
check("sep income", sep.ingreso, 700);
check("sep fixed via flow parts", sep.spent, 100);
check("sep savings", sep.ahorro, 50);
check("sep flow", sep.flow, 550);
check("plan months", state.annual.rows.length, 12);
check("plan with data", state.annual.average.months, 0);
check("ytd income", state.annual.ytd.ingreso, 0);
check("elapsed", state.kpis.elapsed, 16);
check("remaining", state.kpis.remaining, 16);
check("daily budget", state.kpis.dailyBudget, 1000 / 16);
check("sim months", state.simulator.months, 19);
check("sim interest", roundHalfAway(state.simulator.interest, 2), 232.12);
check("sim free", state.simulator.freeLabel, "Jul-2028");
check("minimum A", state.simulator.rows.find(row=>row.name==="A").minimumPayoff, 23);
check("payoff B", state.simulator.rows.find(row=>row.name==="B").payoff, 11);
const snow = compute({ ...model, settings: { ...model.settings, strategy: "Bola de nieve" } }, today);
check("snow cheaper or equal to minimum", snow.simulator.interest <= snow.simulator.minimumInterest, true);
check("constant payments", monthsIfConstantPayment(1000, 0, 50), 20);
check("negative tie", roundHalfAway(-2.5,0), -3);
const extra = compute({ ...model, settings: { ...model.settings, extraPayment: 200 } }, today);
check("extra money shortens payoff", extra.simulator.months < state.simulator.months, true);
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
check("transfer keeps total paid", transferState.debts.totalPaid, 100);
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
check("prop keeps total paid", propState.debts.totalPaid, 100);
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
check("week budget total still expenses only", weeklyBudget.budgetTotal, 1000 + 200 + 150);
check("week keeps debt paid", weeklyBudget.debts.totalPaid, 100);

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
