/**
 * Verifies the Pages/client seed path (same workbook seed + finance math)
 * without SQLite — mirrors what first-run localStorage gets on github.io.
 */
import { compute } from "./finance.js";
import seed from "./seed-data.json" with { type: "json" };

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected) || (typeof expected === "number" && typeof actual === "number" && Math.abs(actual - expected) < 1e-6);
  if (!ok) failures.push(`${name}: expected ${expected}, got ${actual}`);
  else console.log(`ok  ${name}`);
}

function seedToModel(data) {
  const household = { id: 1, name: data.settings.householdName || "Mi hogar" };
  const settings = {
    monthChoice: data.settings.monthChoice || "AUTO",
    extraPayment: data.settings.extraPayment ?? null,
    strategy: data.settings.strategy || "Avalancha",
    windowDays: data.settings.windowDays || 30,
    emergencyFund: data.settings.emergencyFund ?? null,
  };
  const categories = data.categories.map((category, index) => ({
    id: index + 1,
    group: category.group,
    name: category.name,
    sortOrder: category.sortOrder,
  }));
  const debts = data.debts.map((debt, index) => ({
    id: index + 1,
    name: debt.name,
    debtType: debt.debtType ?? null,
    originalBalance: debt.originalBalance ?? null,
    currentBalance: debt.currentBalance ?? null,
    apr: debt.apr ?? null,
    minPayment: debt.minPayment ?? null,
    dueDay: debt.dueDay ?? null,
    status: debt.status ?? null,
    notes: debt.notes ?? null,
    inCollection: debt.inCollection ?? null,
    collector: debt.collector ?? null,
    collectionDate: debt.collectionDate ?? null,
    settlementOffer: debt.settlementOffer ?? null,
    settlementDeadline: debt.settlementDeadline ?? null,
    decision: debt.decision ?? null,
    overdueOverride: debt.overdueOverride ?? null,
    sourceRow: debt.sourceRow,
    sortOrder: debt.sortOrder,
  }));
  const budgetLines = data.budget.map((line, index) => ({
    id: index + 1,
    group: line.group,
    name: line.name,
    monthlyAmount: line.monthlyAmount ?? null,
    dueDay: line.dueDay ?? null,
    week: line.week == null ? null : Number(line.week),
    sortOrder: line.sortOrder,
  }));
  const months = data.months.map((month, index) => ({
    id: index + 1,
    label: month.label,
    year: month.year,
    month: month.month,
    kind: month.kind,
    sortOrder: month.sortOrder,
  }));
  const monthIds = new Map(months.map((month) => [month.label, month.id]));
  const txns = data.transactions.map((txn, index) => ({
    id: index + 1,
    monthId: monthIds.get(txn.monthLabel),
    week: txn.week,
    section: txn.section,
    name: txn.name ?? null,
    date: txn.date ?? null,
    amount: txn.amount ?? null,
    notes: txn.notes ?? null,
    paid: txn.paid ? 1 : null,
    method: txn.method ?? null,
    sortOrder: txn.sortOrder,
    accountId: null,
    transferGroupId: null,
    transferLeg: null,
  }));
  const manualPayments = data.manualPayments.map((payment, index) => ({
    id: index + 1,
    debtName: payment.debtName ?? null,
    date: payment.date ?? null,
    amount: payment.amount ?? null,
    notes: payment.notes ?? null,
    sortOrder: index + 1,
  }));
  return {
    household,
    settings,
    categories,
    debts,
    budgetLines,
    months,
    accounts: [],
    propEvals: [],
    investmentAccounts: [],
    investments: [],
    investmentGoals: [],
    savings: [],
    txns,
    manualPayments,
  };
}

const model = seedToModel(seed);
const today = new Date(2026, 11, 16);
const state = compute(model, today);

check("client seed total paid", state.debts.totalPaid, 845);
check("client seed debt-free", state.simulator.freeLabel, "Jun-2029");
check("client seed sim months", state.simulator.months, 30);
check("client seed debt total", state.debts.totalBalance, 30129.16);

if (failures.length) {
  console.error("\nFAILED client seed");
  for (const failure of failures) console.error("  " + failure);
  process.exit(1);
}
console.log("\nClient seed checks passed ($845, Jun-2029)");
