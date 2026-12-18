/**
 * Normalize / validate JSON that matches GET /api/export.json (loadModel shape).
 * Shared by Pages clientStore and Express POST /api/import.
 */

const STRATEGIES = new Set(["Avalancha", "Bola de nieve"]);

import { optionalTime } from "./fieldParsers.js";
import { validatePlan, normalizeInstallmentHistory } from "./installments.js";
import { normalizeJournalEntry, normalizePlan } from "./plansJournal.js";
import { normalizeReviewEvents } from "./reconciliationReviews.js";
import { normalizePaycheck } from "./paycheckSettings.js";
import { normalizeRetos } from "./retosSettings.js";
import { optionalMood } from "./txnMood.js";
function fail(message) {
  const error = new Error(message);
  error.status = 400;
  throw error;
}

function asArray(value, label) {
  if (value == null) return [];
  if (!Array.isArray(value)) fail(`${label} debe ser una lista`);
  return value;
}

function asObject(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${label} no válido`);
  return value;
}

function optionalId(value) {
  if (value == null || value === "") return null;
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) fail("Id no válido");
  return id;
}

function requireId(value, fallback) {
  const id = optionalId(value);
  if (id != null) return id;
  if (fallback != null) return fallback;
  fail("Falta un id en el JSON");
}

/** @param {unknown} raw @returns {object} normalized loadModel-shaped model */
export function normalizeImportModel(raw) {
  const data = asObject(raw, "JSON");
  const householdIn = asObject(data.household ?? { name: data.settings?.householdName }, "household");
  const settingsIn = asObject(data.settings, "settings");

  const name = String(householdIn.name || settingsIn.householdName || "").trim();
  if (!name) fail("El hogar necesita un nombre");

  const monthChoice = String(settingsIn.monthChoice || "AUTO");
  const strategy = String(settingsIn.strategy || "Avalancha");
  if (!STRATEGIES.has(strategy)) fail("Estrategia no válida");
  const windowDays = Number(settingsIn.windowDays ?? 30);
  if (!Number.isInteger(windowDays) || windowDays < 1 || windowDays > 366) {
    fail("La ventana tiene que estar entre 1 y 366 días");
  }

  const household = {
    id: requireId(householdIn.id, 1),
    name,
  };
  const settings = {
    monthChoice,
    extraPayment: settingsIn.extraPayment == null || settingsIn.extraPayment === "" ? null : Number(settingsIn.extraPayment),
    strategy,
    windowDays,
    emergencyFund: settingsIn.emergencyFund == null || settingsIn.emergencyFund === "" ? null : Number(settingsIn.emergencyFund),
    paycheck: normalizePaycheck(settingsIn.paycheck, fail),
    ...(normalizeRetos(settingsIn.retos, fail) ? { retos: normalizeRetos(settingsIn.retos, fail) } : {}),
    ...(settingsIn.installmentHistory != null ? { installmentHistory: normalizeInstallmentHistory(settingsIn.installmentHistory, fail) } : {}),
    ...(settingsIn.reconciliationReviews != null ? { reconciliationReviews: normalizeReviewEvents(settingsIn.reconciliationReviews, fail) } : {}),
  };
  if (settings.extraPayment != null && !Number.isFinite(settings.extraPayment)) fail("Pago extra no válido");
  if (settings.emergencyFund != null && !Number.isFinite(settings.emergencyFund)) fail("Fondo de emergencia no válido");

  const categories = asArray(data.categories, "categories").map((row, index) => {
    const item = asObject(row, "categoría");
    return {
      id: requireId(item.id, index + 1),
      group: String(item.group || ""),
      name: String(item.name || "").trim(),
      sortOrder: Number(item.sortOrder ?? index + 1),
    };
  });

  const debts = asArray(data.debts, "debts").map((row, index) => {
    const item = asObject(row, "deuda");
    return {
      id: requireId(item.id, index + 1),
      name: String(item.name || "").trim(),
      debtType: item.debtType ?? null,
      originalBalance: item.originalBalance ?? null,
      currentBalance: item.currentBalance ?? null,
      apr: item.apr ?? null,
      minPayment: item.minPayment ?? null,
      plan: validatePlan(item.plan, item.minPayment, fail),
      dueDay: item.dueDay ?? null,
      status: item.status ?? null,
      notes: item.notes ?? null,
      inCollection: item.inCollection ?? null,
      collector: item.collector ?? null,
      collectionDate: item.collectionDate ?? null,
      settlementOffer: item.settlementOffer ?? null,
      settlementDeadline: item.settlementDeadline ?? null,
      decision: item.decision ?? null,
      overdueOverride: item.overdueOverride ?? null,
      overdueMonths: item.overdueMonths ?? null,
      sourceRow: Number(item.sourceRow ?? index + 17),
      sortOrder: Number(item.sortOrder ?? index + 1),
    };
  });

  const budgetLines = asArray(data.budgetLines ?? data.budget, "budgetLines").map((row, index) => {
    const item = asObject(row, "presupuesto");
    return {
      id: requireId(item.id, index + 1),
      group: String(item.group || ""),
      name: String(item.name || "").trim(),
      plan: validatePlan(item.plan, item.monthlyAmount, fail),
      monthlyAmount: item.monthlyAmount ?? null,
      dueDay: item.dueDay ?? null,
      week: item.week == null || item.week === "" ? null : Number(item.week),
      sortOrder: Number(item.sortOrder ?? index + 1),
    };
  });

  const months = asArray(data.months, "months").map((row, index) => {
    const item = asObject(row, "mes");
    return {
      id: requireId(item.id, index + 1),
      label: String(item.label || "").trim(),
      year: Number(item.year),
      month: Number(item.month),
      kind: String(item.kind || "plan"),
      sortOrder: Number(item.sortOrder ?? index + 1),
    };
  });

  const accounts = asArray(data.accounts, "accounts").map((row, index) => {
    const item = asObject(row, "cuenta");
    return {
      id: requireId(item.id, index + 1),
      name: String(item.name || "").trim(),
      kind: String(item.kind || "otro"),
      openingBalance: item.openingBalance ?? null,
      sortOrder: Number(item.sortOrder ?? index + 1),
    };
  });

  const propEvals = asArray(data.propEvals, "propEvals").map((row, index) => {
    const item = asObject(row, "prop");
    return {
      id: requireId(item.id, index + 1),
      firmName: String(item.firmName || "").trim(),
      label: item.label ?? null,
      cost: item.cost ?? null,
      purchaseDate: item.purchaseDate ?? null,
      status: String(item.status || "activa"),
      payoutAmount: item.payoutAmount ?? null,
      payoutDate: item.payoutDate ?? null,
      notes: item.notes ?? null,
      sortOrder: Number(item.sortOrder ?? index + 1),
    };
  });

  const investmentAccounts = asArray(data.investmentAccounts, "investmentAccounts").map((row, index) => {
    const item = asObject(row, "cuenta de inversión");
    return {
      id: requireId(item.id, index + 1),
      name: String(item.name || "").trim(),
      notes: item.notes ?? null,
      sortOrder: Number(item.sortOrder ?? index + 1),
    };
  });

  const investments = asArray(data.investments, "investments").map((row, index) => {
    const item = asObject(row, "inversión");
    return {
      id: requireId(item.id, index + 1),
      name: String(item.name || "").trim(),
      assetClass: String(item.assetClass || "otro"),
      currentValue: item.currentValue ?? null,
      costBasis: item.costBasis ?? null,
      notes: item.notes ?? null,
      sortOrder: Number(item.sortOrder ?? index + 1),
      investmentAccountId: optionalId(item.investmentAccountId),
    };
  });

  const investmentGoals = asArray(data.investmentGoals, "investmentGoals").map((row, index) => {
    const item = asObject(row, "meta");
    return {
      id: requireId(item.id, index + 1),
      name: String(item.name || "").trim(),
      targetAmount: item.targetAmount ?? null,
      targetDate: item.targetDate ?? null,
      investmentAccountId: optionalId(item.investmentAccountId),
      notes: item.notes ?? null,
      sortOrder: Number(item.sortOrder ?? index + 1),
    };
  });

  const savings = asArray(data.savings, "savings").map((row, index) => {
    const item = asObject(row, "ahorro");
    return {
      id: requireId(item.id, index + 1),
      name: String(item.name || "").trim(),
      balance: item.balance ?? null,
      apr: item.apr ?? null,
      notes: item.notes ?? null,
      sortOrder: Number(item.sortOrder ?? index + 1),
    };
  });

  const monthByLabel = new Map(months.map((month) => [month.label, month.id]));
  const txns = asArray(data.txns ?? data.transactions, "txns").map((row, index) => {
    const item = asObject(row, "movimiento");
    let monthId = optionalId(item.monthId);
    if (monthId == null && item.monthLabel) {
      monthId = monthByLabel.get(String(item.monthLabel));
    }
    if (monthId == null) fail(`Movimiento sin mes: ${item.name || index + 1}`);
    return {
      id: requireId(item.id, index + 1),
      monthId,
      week: Number(item.week),
      section: String(item.section || ""),
      name: item.name ?? null,
      date: item.date ?? item.txn_date ?? null,
      time: optionalTime(item.time ?? item.txn_time, fail),
      mood: optionalMood(item.mood, fail),
      amount: item.amount ?? null,
      notes: item.notes ?? null,
      paid: item.paid ? 1 : item.paid === 0 ? 0 : item.paid ?? null,
      method: item.method ?? null,
      sortOrder: Number(item.sortOrder ?? index + 1),
      accountId: optionalId(item.accountId),
      transferGroupId: optionalId(item.transferGroupId),
      transferLeg: item.transferLeg ?? null,
    };
  });

  const manualPayments = asArray(data.manualPayments, "manualPayments").map((row, index) => {
    const item = asObject(row, "pago");
    return {
      id: requireId(item.id, index + 1),
      debtName: item.debtName ?? null,
      date: item.date ?? item.pay_date ?? null,
      amount: item.amount ?? null,
      notes: item.notes ?? null,
      sortOrder: Number(item.sortOrder ?? index + 1),
    };
  });

  // Respaldos viejos no traen estas listas: entran vacías.
  const plans = asArray(data.plans, "plans").map((row, index) => {
    const plan = normalizePlan(asObject(row, "movimiento planeado"), index);
    const accountId = optionalId(plan.accountId);
    if (accountId != null && !accounts.some((a) => a.id === accountId)) fail("Cuenta de movimiento planeado no válida");
    return { ...plan, accountId, dueTime: optionalTime(plan.dueTime, fail) };
  })
    .filter((plan) => plan.name);
  const journal = asArray(data.journal, "journal").map((row, index) => normalizeJournalEntry(asObject(row, "cierre"), index))
    .filter((entry) => entry.date);

  if (monthChoice !== "AUTO" && !months.some((month) => month.label === monthChoice && month.kind === "plan")) {
    fail("Ese mes no está en el plan");
  }

  return {
    household,
    settings,
    categories,
    debts,
    budgetLines,
    months,
    accounts,
    propEvals,
    investmentAccounts,
    investments,
    investmentGoals,
    savings,
    txns,
    manualPayments,
    plans,
    journal,
  };
}
