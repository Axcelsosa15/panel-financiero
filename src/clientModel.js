/** Pure household shaping/inspection; no browser persistence or network.
 * The exported clientStore API remains compatible.
 */
import { normalizeBankDirectory, bankDirectorySignature } from "../server/bankDirectory.js";
import { cleanDebtAccountLinks } from "../server/debtAccountLink.js";
import { AMOUNT_MAX } from "../server/fieldParsers.js";
import { APR_MAX } from "../server/validation.js";
import { hasBalanceAnchor, sanitizeBalanceAnchor } from "./debtBalanceAnchor.js";
import { bankDistinct } from "../server/reconciliationReviews.js";
import { initialData } from "../server/initial.js";
import { leerMood } from "../server/txnMood.js";
import { leerRetos, renameRetoCategory } from "../server/retosSettings.js";
import { leerTopes, renameTopes } from "../server/topesSettings.js";
import { leerReglas, renameReglas } from "../server/reglasSettings.js";
import { leerLedgerViews } from "../server/ledgerViewsSettings.js";
import { leerPatrimonioMensual } from "./patrimonioMensual.js";
import { normalizarHorarioCierre } from "../supabase/functions/ritmo-push/horarioCierre.js";
import { MODEL_VERSION } from "./storageSafety.js";

const HOUSEHOLD_ID = 1;

/** Build a client model from seed/fixture JSON (also used by verify* with the golden workbook). */
export function seedToModel(data) {
  const household = { id: HOUSEHOLD_ID, name: data.settings.householdName || "Mi hogar" };
  const settings = {
    monthChoice: data.settings.monthChoice || "AUTO",
    extraPayment: data.settings.extraPayment ?? null,
    strategy: data.settings.strategy || "Avalancha",
    windowDays: data.settings.windowDays || 30,
    emergencyFund: data.settings.emergencyFund ?? null,
    paycheck: data.settings.paycheck ?? null,
    ...(leerRetos(data.settings.retos) ? { retos: leerRetos(data.settings.retos) } : {}),
    ...(leerTopes(data.settings.topes) ? { topes: leerTopes(data.settings.topes) } : {}),
    ...(leerReglas(data.settings.reglas) ? { reglas: leerReglas(data.settings.reglas) } : {}),
    ...(leerLedgerViews(data.settings.ledgerViews) ? { ledgerViews: leerLedgerViews(data.settings.ledgerViews) } : {}),
    ...(data.settings.bankDirectory != null ? {bankDirectory:normalizeBankDirectory(data.settings.bankDirectory)} : {}),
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
    overdueMonths: debt.overdueMonths ?? null,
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
    time: txn.time ?? null,
    mood: leerMood(txn.mood),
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
    plans: [],
    journal: [],
    recurring: [],
    recurringDrafts: [],
  };
}

/** AUD-050: only canonical, in-range decimal strings from older households.
 * Do not interpret separators, percentages, whitespace or invalid values.
 * Retain ambiguous historical evidence for review rather than guessing zero.
 */
function normalizeLegacyDebtNumbers(debt) {
  if (!debt || typeof debt !== "object" || Array.isArray(debt)) return;
  for (const key of ["originalBalance", "currentBalance", "minPayment"]) {
    const value = debt[key];
    if (typeof value === "string" && /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(value)) {
      const amount = Number(value);
      if (Number.isFinite(amount) && amount <= AMOUNT_MAX) debt[key] = amount;
    }
  }
  const apr = debt.apr;
  if (typeof apr === "string" && /^(?:0|1)(?:\.\d{1,12})?$/.test(apr) && Number(apr) <= APR_MAX) debt.apr = Number(apr);
  const day = debt.dueDay;
  if (typeof day === "string" && /^(?:[1-9]|[12][0-9]|3[01])$/.test(day)) debt.dueDay = Number(day);
}

export function migrateModel(model) {
  if (!Array.isArray(model.accounts)) model.accounts = [];
  if (!Array.isArray(model.propEvals)) model.propEvals = [];
  if (!Array.isArray(model.investmentAccounts)) model.investmentAccounts = [];
  if (!Array.isArray(model.investments)) model.investments = [];
  if (!Array.isArray(model.investmentGoals)) model.investmentGoals = [];
  if (!Array.isArray(model.savings)) model.savings = [];
  if (!Array.isArray(model.txns)) model.txns = [];
  if (!Array.isArray(model.budgetLines)) model.budgetLines = [];
  if (!Array.isArray(model.manualPayments)) model.manualPayments = [];
  if (!Array.isArray(model.categories)) model.categories = [];
  if (!Array.isArray(model.months)) model.months = [];
  if (!Array.isArray(model.plans)) model.plans = [];
  if (!Array.isArray(model.journal)) model.journal = [];
  if (!Array.isArray(model.recurring)) model.recurring = [];
  if (!Array.isArray(model.recurringDrafts)) model.recurringDrafts = [];
  if (model.settings?.bankDirectory != null) model.settings.bankDirectory=normalizeBankDirectory(model.settings.bankDirectory,model.accounts);
  if (Array.isArray(model.debts)) {
    for (const debt of model.debts) normalizeLegacyDebtNumbers(debt);
    cleanDebtAccountLinks(model.debts, model.accounts);
    if (model.debts.some(hasBalanceAnchor)) model.debts = model.debts.map(sanitizeBalanceAnchor);
  }
  if (model.settings && "retos" in model.settings) {
    const retos = leerRetos(model.settings.retos);
    if (retos) model.settings.retos = retos;
    else delete model.settings.retos;
  }
  if (model.settings && "topes" in model.settings) {
    const topes = leerTopes(model.settings.topes);
    if (topes) model.settings.topes = topes;
    else delete model.settings.topes;
  }
  if (model.settings && "reglas" in model.settings) {
    const reglas = leerReglas(model.settings.reglas);
    if (reglas) model.settings.reglas = reglas;
    else delete model.settings.reglas;
  }
  if (model.settings && "ledgerViews" in model.settings) {
    const ledgerViews = leerLedgerViews(model.settings.ledgerViews);
    if (ledgerViews) model.settings.ledgerViews = ledgerViews;
    else delete model.settings.ledgerViews;
  }
  if (model.settings && "patrimonioMensual" in model.settings) {
    const mensual = leerPatrimonioMensual(model.settings.patrimonioMensual);
    if (mensual) model.settings.patrimonioMensual = mensual;
    else delete model.settings.patrimonioMensual;
  }
  // Marcador de la revisión automática; no es un dato monetario.
  if (model.settings?.automaticPlanMonth != null &&
      (typeof model.settings.automaticPlanMonth !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(model.settings.automaticPlanMonth))) {
    delete model.settings.automaticPlanMonth;
  }
  if (model.settings && "cierrePorDia" in model.settings) {
    const horario = normalizarHorarioCierre(model.settings.cierrePorDia);
    if (horario) model.settings.cierrePorDia = horario;
    else delete model.settings.cierrePorDia;
  }
  for (const txn of model.txns) {
    if (!("time" in txn)) txn.time = null;
    txn.mood = leerMood(txn.mood);
    if (!("accountId" in txn)) txn.accountId = null;
    if (!("transferGroupId" in txn)) txn.transferGroupId = null;
    if (!("transferLeg" in txn)) txn.transferLeg = null;
  }
  for (const row of model.investments) {
    if (!("investmentAccountId" in row)) row.investmentAccountId = null;
  }
  for (const line of model.budgetLines) {
    if (!("week" in line)) line.week = null;
    else if (line.week != null) line.week = Number(line.week);
  }
  model.version = MODEL_VERSION;
  return model;
}

/** Match server COALESCE(MAX(source_row), 17) + 1 */
export function nextDebtSourceRow(debts) {
  let maxRow = -Infinity;
  for (const debt of debts || []) {
    const row = Number(debt.sourceRow);
    if (Number.isFinite(row)) maxRow = Math.max(maxRow, row);
  }
  return (Number.isFinite(maxRow) ? maxRow : 17) + 1;
}

export function renameUses(model, oldName, newName, { section = null } = {}) {
  if (!oldName || oldName === newName) return;
  if (model.settings && "topes" in model.settings) {
    const topes = renameTopes(leerTopes(model.settings.topes), oldName, newName, section);
    if (topes) model.settings.topes = topes;
    else delete model.settings.topes;
  }
  if (model.settings && "reglas" in model.settings) {
    const reglas = renameReglas(leerReglas(model.settings.reglas), oldName, newName, section);
    if (reglas) model.settings.reglas = reglas;
    else delete model.settings.reglas;
  }
  if (section && model.settings?.retos) {
    const retos = leerRetos(model.settings.retos);
    if (retos) model.settings.retos = renameRetoCategory(retos, oldName, newName, section);
  }
  for (const row of model.recurring || []) {
    if (section && row.section !== section) continue;
    if (row.category === oldName) row.category = newName;
    if (row.name === oldName) row.name = newName;
  }
  for (const row of model.recurringDrafts || []) {
    if ((!section || row.section === section) && row.name === oldName) row.name = newName;
  }
  // A plan's free-text name/notes are not category references.
  for (const plan of model.plans || []) {
    if (plan.section === (section || "deuda") && plan.category === oldName) plan.category = newName;
  }
  if (section) {
    for (const txn of model.txns) {
      if (txn.section === section && txn.name === oldName) txn.name = newName;
    }
    for (const line of model.budgetLines) {
      if (line.group === section && line.name === oldName) line.name = newName;
    }
    for (const category of model.categories || []) {
      if (category.group === section && category.name === oldName) category.name = newName;
    }
    // Los pagos sueltos solo existen para deudas: se ligan por su nombre.
    if (section === "deuda") {
      for (const payment of model.manualPayments || []) {
        if (payment.debtName === oldName) payment.debtName = newName;
      }
    }
    return;
  }
  for (const txn of model.txns) {
    if (txn.name === oldName) txn.name = newName;
  }
  for (const payment of model.manualPayments) {
    if (payment.debtName === oldName) payment.debtName = newName;
  }
  for (const line of model.budgetLines) {
    if (line.name === oldName) line.name = newName;
  }
  for (const category of model.categories) {
    if (category.name === oldName) category.name = newName;
  }
}

/** Listas que hacen que un hogar tenga algo anotado. */
const HOUSEHOLD_LISTS = ["txns", "plans", "debts", "accounts", "budgetLines", "savings", "investments", "propEvals", "journal", "manualPayments", "investmentAccounts", "investmentGoals", "cycleHistory", "recurring", "recurringDrafts"];

/** Ajustes tal como vienen de fábrica (seed-empty): tocar cualquiera ya es dato del usuario. */
function settingsAreDefault(model) {
  const s = model?.settings || {};
  // Even unreadable new metadata is not an empty household to overwrite.
  let bankDirectoryEmpty;
  try {bankDirectoryEmpty=bankDirectorySignature(s.bankDirectory)===bankDirectorySignature();} catch {return false;}
  return (s.monthChoice ?? "AUTO") === "AUTO"
    && s.extraPayment == null
    && (s.strategy ?? "Avalancha") === "Avalancha"
    && (s.windowDays ?? 30) === 30
    && s.emergencyFund == null
    && s.paycheck == null
    && !s.retos
    && !s.topes
    && !s.reglas
    && !s.ledgerViews
    // A subscription book contains the person's contracts even when the
    // ledger is still empty. An unreadable or future book must not be lost.
    && !Object.hasOwn(s,"subscriptionsV1")
    // A closing-hour preference is user data even if no transactions exist yet.
    && s.cierrePorDia == null
    && bankDirectoryEmpty
    // The automatically initialized month marker alone is not user data.
    // Historical monthly closing points (including a corrected zero) are.
    && Object.keys(leerPatrimonioMensual(s.patrimonioMensual)?.meses || {}).length === 0;
}

/** Categorías de fábrica, sin renombrar, agregar ni quitar ninguna. */
function categoriesAreSeed(model) {
  if (!Array.isArray(model?.categories)) return true;
  const signature = (rows) => rows.map((c) => `${c.group}|${c.name}`).sort().join("\n");
  return signature(model.categories) === signature(initialData().categories);
}

/**
 * Un hogar sin nada anotado todavía: listas vacías, ajustes de fábrica, nombre
 * de fábrica y categorías de fábrica. Un hogar solo con ajustes (fondo de
 * emergencia, estrategia, cheque) NO está vacío: es dato del usuario y no se
 * puede pisar en silencio ni tratar como descartable al sincronizar.
 */
export function isBlankHousehold(model) {
  const name = model?.household?.name;
  const monthsArePlan = !Array.isArray(model?.months)
    || (model.months.length <= 12 && model.months.every((m) => !m.kind || m.kind === "plan"));
  return HOUSEHOLD_LISTS.every((key) => !Array.isArray(model?.[key]) || model[key].length === 0)
    && settingsAreDefault(model)
    && categoriesAreSeed(model)
    && monthsArePlan
    && (name == null || name === "" || name === "Mi hogar");
}

/** Possible duplicate ledger rows (same day/section/name/amount/account). */
export function findDuplicates(txns) {
  const seen = new Map();
  const pairs = [];
  for (const t of txns) {
    if (!t.date || !t.name || t.amount == null || t.transferGroupId != null || t.section === "transferencia") continue;
    const key = JSON.stringify([t.date, t.section, t.name.trim().toLowerCase(), t.amount, t.accountId ?? null]);
    let group=seen.get(key);
    const current={row:t,order:0};
    if(!group){group={first:current,manual:null,accounts:new Map(),refs:new Map(),next:0};seen.set(key,group);}
    // Keep the first comparable row, not just the first visible-key match.
    // Different bank refs are legitimate separate movements; later repeats of
    // either ref must still be reported. Manual entries match either ref.
    current.order=group.next++;
    const same=group.refs.get(t.accountId)?.get(t.bank?.ref);
    const other=[...group.accounts].find(([account])=>account!==t.accountId)?.[1];
    const candidate=[group.first,group.manual,same,other]
      .filter(entry=>entry&&entry!==current&&!bankDistinct(entry.row,t))
      .sort((a,b)=>a.order-b.order)[0];
    if(candidate)pairs.push([candidate.row,t]);
    if(!t.bank){group.manual??=current;}
    else{
      if(!group.accounts.has(t.accountId))group.accounts.set(t.accountId,current);
      if(!group.refs.has(t.accountId))group.refs.set(t.accountId,new Map());
      const refs=group.refs.get(t.accountId);if(!refs.has(t.bank.ref))refs.set(t.bank.ref,current);
    }
  }
  return pairs;
}
