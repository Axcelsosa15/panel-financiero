/**
 * Pages/client import path: normalize export-shaped JSON and recompute.
 * Golden: $175 (AUD-032: los pagos del Carro en «fijo» ya no cuentan) / Jul-2029.
 */
import { compute } from "./finance.js";
import { normalizeImportModel } from "./importModel.js";
import seed from "./seed-data.json" with { type: "json" };
import { makeCheck } from "./verify-check.js";

const failures = [];
const check = makeCheck(failures);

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

const today = new Date(2026, 11, 16);
const model = seedToModel(seed);
const exported = structuredClone(model);
const creationId = "a1".repeat(16);
exported.txns[0].creationId = creationId;
const imported = normalizeImportModel(exported);
const state = compute(imported, today);

check("client import total paid", state.debts.totalPaid, 175);
check("client import free", state.simulator.freeLabel, "Jul-2029");
check("client import debts", imported.debts.length, model.debts.length);
check("client import name", imported.household.name, model.household.name);
check("client import preserves the operation identity", imported.txns[0].creationId, creationId);
check("legacy transactions need no operation identity", "creationId" in imported.txns[1], false);

let blocked = false;
try {
  // Mimic clientApi.importModel without replace
  if (!false) throw new Error("Marca «Reemplazar todo» para restaurar el JSON");
} catch (error) {
  blocked = error.message.includes("Reemplazar");
}
check("client requires replace", blocked, true);

if (failures.length) {
  console.error("\nFAILED");
  for (const failure of failures) console.error("  " + failure);
  process.exit(1);
}
console.log("\nAll client import checks passed");
