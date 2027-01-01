import { normalizeSubscriptionBook, SUBSCRIPTION_BOOK_KEY } from "./subscriptionBook.js";
import { normalizeAssistedMetadata } from "./assistedMetadata.js";
import { normalizePartialLinks } from "./partialPlanLinks.js";
import { readReservation } from "./planReservations.js";
import { normalizeBalanceAnchor } from "../src/debtBalanceAnchor.js";
import { normalizeOverdueApplied } from "../src/overdueApplied.js";
import { CLAVE_AHORRO } from "../src/ahorroAnotado.js";
import { normalizeBankDirectory } from "./bankDirectory.js";
import { cleanDebtAccountLinks } from "./debtAccountLink.js";
import { isTransfer } from "./ledgerRules.js";
/**
 * Normalize / validate JSON that matches GET /api/export.json (loadModel shape).
 * Shared by Pages clientStore and Express POST /api/import.
 */

import { DEBT_STRATEGIES } from "./debtStrategy.js";
const STRATEGIES = new Set(DEBT_STRATEGIES);

import { optionalAmount, optionalTime, optionalNumber, optionalDay, optionalMonths, SECTIONS } from "./fieldParsers.js";
import { assertApr } from "./validation.js";
import { validatePlan, normalizeInstallmentHistory } from "./installments.js";
import { normalizeJournalEntry, normalizePlan, validatePlanGoal } from "./plansJournal.js";
import { DRAFT_STATUSES, RECURRING_KINDS, RECURRING_CADENCES, normalizeDraft, normalizeRecurring } from "./recurring.js";
import { normalizeReviewEvents } from "./reconciliationReviews.js";
import {normalizePlanConfirmationConflicts} from "./planConfirmationConflicts.js";
import { normalizePaycheck } from "./paycheckSettings.js";
import { normalizeRetos } from "./retosSettings.js";
import { normalizeGoalMetadata } from "./goalProgress.js";
import { normalizeTopes, pruneTopesAccounts } from "./topesSettings.js";
import { normalizeReglas } from "./reglasSettings.js";
import { normalizeLedgerViews } from "./ledgerViewsSettings.js";
import { optionalMood } from "./txnMood.js";
import { leerBank } from "./bankTxn.js";
/** @returns {never} */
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

/**
 * Monto opcional: número, texto con número («12», «1,234.50») o vacío.
 * Un texto que no es número se rechaza: antes entraba tal cual y el total del
 * mes lo pegaba como texto («30» + «12» = «3012»).
 */
function money(value, label, options) {
  if (typeof value === "number" && !Number.isFinite(value)) fail(`${label}: monto no válido`);
  // La misma regla que al anotar a mano: sin negativos, 2 decimales y tope.
  return optionalAmount(value, (message) => fail(
    message === "Número no válido" ? `${label}: monto no válido («${String(value).slice(0, 20)}»)` : `${label}: ${message.toLowerCase()}`,
  ), options);
}

/** Fecha real AAAA-MM-DD (no 31 de febrero) o vacía. */
function realDate(value, label) {
  if (value == null || value === "") return null;
  const text = String(value);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const [year, month, day] = match ? match.slice(1).map(Number) : [];
  const date = match ? new Date(Date.UTC(year, month - 1, day)) : null;
  if (!date || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    fail(`${label}: fecha no válida («${text.slice(0, 20)}»)`);
  }
  return text;
}

/** La nube rechaza ids repetidos en una lista; mejor avisarlo antes de reemplazar nada. */
function assertUniqueIds(rows, label) {
  const seen = new Set();
  for (const row of rows) {
    if (seen.has(row.id)) fail(`El JSON tiene dos ${label} con el mismo id (${row.id})`);
    seen.add(row.id);
  }
}

const TXN_SECTIONS = new Set([...SECTIONS, "transferencia"]);
const KNOWN_SETTINGS = new Set([
  "householdName", "monthChoice", "extraPayment", "strategy", "windowDays", "emergencyFund",
  "paycheck", "retos", "topes", "reglas", "ledgerViews", "bankDirectory", "installmentHistory", "reconciliationReviews", "planConfirmationConflicts", "assistedPlanning", SUBSCRIPTION_BOOK_KEY,
]);
const TRANSFER_LEGS = new Set(["out", "in"]);

function budgetWeek(value) {
  if (value == null || value === "") return null;
  const week = Number(value);
  if (![1, 2, 3, 4].includes(week)) fail("La semana tiene que ser 1, 2, 3 o 4");
  return week;
}

/**
 * Texto de un movimiento importado (AUD-055 / PF-AUDIT-050): un número se
 * guarda como texto, como en el alta manual; un objeto o una lista no se
 * pueden leer y se avisa cuál fila es, en vez de romper Calendario después.
 */
function importText(value, label, campo) {
  if (value == null) return null;
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return String(value);
  return fail(`${label}: ${campo} no es texto`);
}

/** «Pagado» solo acepta sí/no (1/0, true/false, también en texto) o vacío; «"0"» no es «sí». */
function importPaid(value, label) {
  if (value == null) return null;
  // Un respaldo viejo o una hoja pueden traerlo como texto: «0» es «no».
  if (value === 1 || value === true || value === "1" || value === "true") return 1;
  if (value === 0 || value === false || value === "0" || value === "false") return 0;
  return fail(`${label}: «pagado» no es sí ni no («${String(typeof value === "object" ? "objeto" : value).slice(0, 20)}»)`);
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

  // Full replacement must not interpret an incomplete/truncated backup as
  // an empty household. Legacy files retain their aliases and optional new
  // sections; the versioned export has always contained the core lists.
  if(data.formatVersion!=null&&![1,"1",2,"2"].includes(data.formatVersion))fail("Versión del respaldo no compatible. Usa una versión del panel que pueda leerlo.");
  if([2,"2"].includes(data.formatVersion)&&!Object.hasOwn(settingsIn,SUBSCRIPTION_BOOK_KEY))fail("Respaldo incompleto: falta el libro de Suscripciones. No se reemplazaron tus datos.");
  const core=[["months",data.months],["txns",data.txns??data.transactions]];
  if(data.formatVersion!=null)core.push(
    ["categories",data.categories],["debts",data.debts],["budgetLines",data.budgetLines??data.budget],
    // Every downloaded v1 backup (both local and SQLite) has included these
    // lists since formatVersion was introduced. Missing differs from empty.
    ...["accounts","propEvals","investmentAccounts","investments","investmentGoals","savings","manualPayments","plans","journal"].map(key=>[key,data[key]]),
  );
  for(const [label,list] of core)if(!Array.isArray(list))fail(`Respaldo incompleto: falta la lista ${label}. No se reemplazaron tus datos.`);

  let monthChoice = String(settingsIn.monthChoice || "AUTO");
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
  // Ajustes que Importar no conoce (de versiones nuevas del panel) se conservan
  // tal cual; los conocidos se validan abajo y mandan.
  if(Object.hasOwn(data,SUBSCRIPTION_BOOK_KEY)||Object.hasOwn(data,"subscriptions"))fail("Suscripciones: el libro debe estar en Ajustes; no se omitió del respaldo.");
  const extraSettings = Object.fromEntries(Object.entries(settingsIn).filter(([key]) => !KNOWN_SETTINGS.has(key)));
  const settings = {
    ...extraSettings,
    ...(Object.hasOwn(settingsIn,SUBSCRIPTION_BOOK_KEY)?{[SUBSCRIPTION_BOOK_KEY]:normalizeSubscriptionBook(settingsIn[SUBSCRIPTION_BOOK_KEY],fail)}:{}),
    ...(settingsIn.assistedPlanning!=null?{assistedPlanning:normalizeAssistedMetadata(settingsIn.assistedPlanning,fail)}:{}),
    monthChoice,
    extraPayment: settingsIn.extraPayment == null || settingsIn.extraPayment === "" ? null : Number(settingsIn.extraPayment),
    strategy,
    windowDays,
    emergencyFund: settingsIn.emergencyFund == null || settingsIn.emergencyFund === "" ? null : Number(settingsIn.emergencyFund),
    paycheck: normalizePaycheck(settingsIn.paycheck, fail, {legacy:true}),
    ...(normalizeRetos(settingsIn.retos, fail) ? { retos: normalizeRetos(settingsIn.retos, fail) } : {}),
    ...(normalizeTopes(settingsIn.topes, fail) ? { topes: normalizeTopes(settingsIn.topes, fail) } : {}),
    ...(normalizeReglas(settingsIn.reglas, fail) ? { reglas: normalizeReglas(settingsIn.reglas, fail) } : {}),
    ...(normalizeLedgerViews(settingsIn.ledgerViews, fail) ? { ledgerViews: normalizeLedgerViews(settingsIn.ledgerViews, fail) } : {}),
    ...(settingsIn.installmentHistory != null ? { installmentHistory: normalizeInstallmentHistory(settingsIn.installmentHistory, fail) } : {}),
    ...(settingsIn.reconciliationReviews != null ? { reconciliationReviews: normalizeReviewEvents(settingsIn.reconciliationReviews, fail) } : {}),
    ...(settingsIn.planConfirmationConflicts!=null?{planConfirmationConflicts:normalizePlanConfirmationConflicts(settingsIn.planConfirmationConflicts,fail)}:{}),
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
      originalBalance: money(item.originalBalance, `Deuda «${item.name || index + 1}»`),
      currentBalance: money(item.currentBalance, `Deuda «${item.name || index + 1}»`),
      apr: assertApr(optionalNumber(item.apr, fail), fail),
      minPayment: money(item.minPayment, `Deuda «${item.name || index + 1}»`),
      plan: validatePlan(item.plan, money(item.minPayment, "Deuda"), fail),
      dueDay: optionalDay(item.dueDay, fail),
      status: item.status ?? null,
      notes: item.notes ?? null,
      inCollection: item.inCollection ?? null,
      collector: item.collector ?? null,
      collectionDate: item.collectionDate ?? null,
      settlementOffer: money(item.settlementOffer, `Deuda «${item.name || index + 1}»`),
      settlementDeadline: item.settlementDeadline ?? null,
      decision: item.decision ?? null,
      overdueOverride: money(item.overdueOverride, "Atraso"),
      overdueMonths: optionalMonths(item.overdueMonths, fail),
      overdueApplied: item.overdueMonths == null ? null : normalizeOverdueApplied(item.overdueApplied),
      ...normalizeBalanceAnchor(item),
      // Liga opcional con su tarjeta en Cuentas; se revisa cuando ya se leyeron las cuentas.
      ...(item.accountId != null ? { accountId: Number(item.accountId) } : {}),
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
      plan: validatePlan(item.plan, money(item.monthlyAmount, "Presupuesto"), fail),
      monthlyAmount: money(item.monthlyAmount, `Presupuesto «${item.name || index + 1}»`),
      dueDay: optionalDay(item.dueDay, fail),
      week: budgetWeek(item.week),
      sortOrder: Number(item.sortOrder ?? index + 1),
    };
  });

  const months = asArray(data.months, "months").map((row, index) => {
    const item = asObject(row, "mes");
    const year = Number(item.year), month = Number(item.month);
    if (!Number.isInteger(year) || year < 1 || year > 9999 || !Number.isInteger(month) || month < 1 || month > 12) fail("Mes o año no válido");
    return {
      id: requireId(item.id, index + 1),
      label: String(item.label || "").trim(),
      year,
      month,
      kind: String(item.kind || "plan"),
      sortOrder: Number(item.sortOrder ?? index + 1),
    };
  });

  const accounts = asArray(data.accounts, "accounts").map((row, index) => {
    const item = asObject(row, "cuenta");
    return {
      id: requireId(item.id, index + 1),
      ...(typeof item.creationId === "string" && /^[a-f0-9]{32}$/.test(item.creationId) ? { creationId: item.creationId } : {}),
      name: (importText(item.name, `Cuenta ${index + 1}`, "el nombre") ?? "").trim(),
      kind: String(item.kind || "otro"),
      openingBalance: money(item.openingBalance, `Cuenta «${item.name || index + 1}»`, { allowNegative: true }),
      sortOrder: Number(item.sortOrder ?? index + 1),
    };
  });

  if (settingsIn.bankDirectory != null) settings.bankDirectory = normalizeBankDirectory(settingsIn.bankDirectory, accounts);
  // Una liga a una tarjeta que no viene en el respaldo no detiene la restauración: la deuda queda sin tarjeta.
  cleanDebtAccountLinks(debts, accounts);

  if (settings.topes) {
    const topes = pruneTopesAccounts(settings.topes, accounts);
    if (topes) settings.topes = topes; else delete settings.topes;
  }

  const propEvals = asArray(data.propEvals, "propEvals").map((row, index) => {
    const item = asObject(row, "prop");
    return {
      id: requireId(item.id, index + 1),
      ...(typeof item.creationId === "string" && /^[a-f0-9]{32}$/.test(item.creationId) ? { creationId: item.creationId } : {}),
      firmName: String(item.firmName || "").trim(),
      label: item.label ?? null,
      cost: money(item.cost, "Evaluación"),
      purchaseDate: item.purchaseDate ?? null,
      status: String(item.status || "activa"),
      payoutAmount: money(item.payoutAmount, "Evaluación"),
      payoutDate: item.payoutDate ?? null,
      notes: item.notes ?? null,
      sortOrder: Number(item.sortOrder ?? index + 1),
    };
  });

  const investmentAccounts = asArray(data.investmentAccounts, "investmentAccounts").map((row, index) => {
    const item = asObject(row, "cuenta de inversión");
    return {
      id: requireId(item.id, index + 1),
      ...(typeof item.creationId === "string" && /^[a-f0-9]{32}$/.test(item.creationId) ? { creationId: item.creationId } : {}),
      name: (importText(item.name, `Cuenta de inversión ${index + 1}`, "el nombre") ?? "").trim(),
      notes: item.notes ?? null,
      sortOrder: Number(item.sortOrder ?? index + 1),
    };
  });

  const investments = asArray(data.investments, "investments").map((row, index) => {
    const item = asObject(row, "inversión");
    return {
      id: requireId(item.id, index + 1),
      ...(typeof item.creationId === "string" && /^[a-f0-9]{32}$/.test(item.creationId) ? { creationId: item.creationId } : {}),
      name: String(item.name || "").trim(),
      assetClass: String(item.assetClass || "otro"),
      currentValue: money(item.currentValue, "Inversión"),
      costBasis: money(item.costBasis, "Inversión"),
      notes: item.notes ?? null,
      sortOrder: Number(item.sortOrder ?? index + 1),
      investmentAccountId: optionalId(item.investmentAccountId),
    };
  });

  const investmentGoals = asArray(data.investmentGoals, "investmentGoals").map((row, index) => {
    const item = asObject(row, "meta");
    return {
      id: requireId(item.id, index + 1),
      ...(typeof item.creationId === "string" && /^[a-f0-9]{32}$/.test(item.creationId) ? { creationId: item.creationId } : {}),
      name: String(item.name || "").trim(),
      targetAmount: money(item.targetAmount, "Meta"),
      targetDate: item.targetDate ?? null,
      investmentAccountId: optionalId(item.investmentAccountId),
      notes: item.notes ?? null,
      sortOrder: Number(item.sortOrder ?? index + 1),
      ...normalizeGoalMetadata(item, fail),
    };
  });

  const investmentAccountIds = new Set(investmentAccounts.map(a => a.id));
  for (const row of [...investments, ...investmentGoals]) {
    if (row.investmentAccountId != null && !investmentAccountIds.has(row.investmentAccountId)) fail("Cuenta de inversión no está en el JSON");
  }

  const savings = asArray(data.savings, "savings").map((row, index) => {
    const item = asObject(row, "ahorro");
    return {
      id: requireId(item.id, index + 1),
      ...(typeof item.creationId === "string" && /^[a-f0-9]{32}$/.test(item.creationId) ? { creationId: item.creationId } : {}),
      name: String(item.name || "").trim(),
      balance: money(item.balance, "Ahorro"),
      apr: assertApr(optionalNumber(item.apr, fail), fail),
      notes: item.notes ?? null,
      sortOrder: Number(item.sortOrder ?? index + 1),
      // PF-AUDIT-005: qué ahorros anotados ya incluía el saldo al guardarlo.
      ...(Array.isArray(item.balanceTxnKeys) ? { balanceTxnKeys: [...new Set(item.balanceTxnKeys.filter(clave => typeof clave === "string" && CLAVE_AHORRO.test(clave)))].sort() } : {}),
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
    const label = `Movimiento «${typeof item.name === "string" && item.name ? item.name : index + 1}»`;
    if (!months.some((month) => month.id === monthId)) fail(`${label}: su mes no está en el JSON`);
    const week = Number(item.week);
    if (![1, 2, 3, 4].includes(week)) fail(`${label}: la semana tiene que ser 1, 2, 3 o 4`);
    const section = String(item.section || "");
    if (!TXN_SECTIONS.has(section)) fail(`${label}: sección no válida («${section.slice(0, 20)}»)`);
    const accountId = optionalId(item.accountId);
    if (accountId != null && !accounts.some((account) => account.id === accountId)) fail(`${label}: su cuenta no está en el JSON`);
    const transferLeg = item.transferLeg ?? null;
    if (transferLeg != null && !TRANSFER_LEGS.has(transferLeg)) fail(`${label}: pata de transferencia no válida`);
    const bank = leerBank(item.bank);
    const creationId = typeof item.creationId === "string" && /^[a-f0-9]{32}$/.test(item.creationId)
      ? item.creationId : null;
    return {
      id: requireId(item.id, index + 1),
      monthId,
      week,
      section,
      name: importText(item.name, label, "el nombre"),
      date: realDate(item.date ?? item.txn_date, label),
      time: optionalTime(item.time ?? item.txn_time, fail),
      mood: optionalMood(item.mood, fail),
      amount: money(item.amount, label),
      notes: importText(item.notes, label, "la nota"),
      paid: importPaid(item.paid, label),
      method: importText(item.method, label, "el método"),
      sortOrder: Number(item.sortOrder ?? index + 1),
      accountId,
      transferGroupId: optionalId(item.transferGroupId),
      transferLeg,
      ...(creationId ? { creationId } : {}),
      ...(bank ? { bank } : {}),
    };
  });

  const manualPayments = asArray(data.manualPayments, "manualPayments").map((row, index) => {
    const item = asObject(row, "pago");
    return {
      id: requireId(item.id, index + 1),
      ...(typeof item.creationId === "string" && /^[a-f0-9]{32}$/.test(item.creationId) ? { creationId: item.creationId } : {}),
      debtName: item.debtName ?? null,
      date: realDate(item.date ?? item.pay_date, "Pago suelto"),
      amount: money(item.amount, "Pago suelto"),
      notes: item.notes ?? null,
      sortOrder: Number(item.sortOrder ?? index + 1),
    };
  });

  // Respaldos viejos no traen estas listas: entran vacías.
  const plans = asArray(data.plans, "plans").map((row, index) => {
    const item = asObject(row, "movimiento planeado");
    const plan = normalizePlan(item, index);
    validatePlanGoal({investmentGoals},item,fail);
    if(item.partialLinks!=null)plan.partialLinks=normalizePartialLinks(item.partialLinks,fail);
    const accountId = optionalId(plan.accountId);
    if (accountId != null && !accounts.some((a) => a.id === accountId)) fail("Cuenta de movimiento planeado no válida");
    const saved = money(plan.saved, "Apartado");
    if (plan.section === "ingreso" && saved > 0) fail("Un ingreso esperado no se puede apartar antes de recibirlo");
    return { ...plan, id: requireId(item.id, index + 1), accountId,
      amount: money(plan.amount, "Movimiento planeado"), saved,
      ...(item.reservationState != null ? { reservationState: readReservation({ ...item, saved }, fail) } : {}),
      dueDate: realDate(plan.dueDate, "Movimiento planeado"),
      paidDate: realDate(plan.paidDate, "Movimiento planeado pagado"),
      paidTxnId: optionalId(plan.paidTxnId),
      dueTime: optionalTime(plan.dueTime, fail) };
  })
    .filter((plan) => plan.name);
  const journal = asArray(data.journal, "journal").map((row, index) => {
    const item = asObject(row, "cierre");
    return { ...normalizeJournalEntry(item, index), id: requireId(item.id, index+1), date: realDate(item.date, "Cierre del día") };
  })
    .filter((entry) => entry.date);

  // Respaldos viejos no traen recurrentes ni plantillas: entran vacíos.
  const recurring = asArray(data.recurring, "recurring").map((row, index) => {
    const item = asObject(row, "recurrente");
    // Check raw money/date before normalization can mask damaged values.
    if(item.startDate!=null&&item.startDate!==""&&typeof item.startDate!=="string")fail("Recurrente: fecha no válida");
    const amount=money(item.amount,"Recurrente"),startDate=realDate(item.startDate,"Recurrente");
    const rule = normalizeRecurring(item, index);
    if(!RECURRING_KINDS.has(item.kind)||!SECTIONS.has(item.section)||!rule.name||
       (item.kind==="recurring"&&!RECURRING_CADENCES.has(item.cadence)))fail("Recurrente: tipo, frecuencia, sección o nombre no válidos");
    if(!(amount>0)||(rule.kind==="recurring"&&!startDate))fail("Recurrente: monto o fecha de inicio no válidos");
    const accountId = optionalId(item.accountId);
    if (accountId != null && !accounts.some((a) => a.id === accountId)) fail("Cuenta de recurrente no válida");
    return {
      ...rule,
      id: requireId(item.id, index + 1),
      accountId,
      amount,
      startDate,
    };
  }).filter((rule) => rule.name);
  const recurringIds = new Set(recurring.map((rule) => rule.id));
  const monthIds = new Set(months.map((month) => month.id));
  const recurringDrafts = asArray(data.recurringDrafts, "recurringDrafts").map((row, index) => {
    const item = asObject(row, "borrador recurrente");
    if(typeof item.date!=="string")fail("Borrador recurrente: fecha no válida");
    const amount=money(item.amount,"Borrador recurrente"),date=realDate(item.date,"Borrador recurrente");
    if(!(amount>0)||!date||!DRAFT_STATUSES.has(item.status)||!SECTIONS.has(item.section))fail("Borrador recurrente: monto, fecha, sección o estado no válidos");
    const draft = normalizeDraft(item, index);
    const accountId = optionalId(item.accountId);
    const txnId=optionalId(item.txnId);
    if((draft.status==="confirmed"&&(txnId==null||!txns.some(t=>t.id===txnId&&!isTransfer(t))))||
       (draft.status!=="confirmed"&&txnId!=null))fail("Borrador recurrente: enlace al movimiento no válido");
    if (accountId != null && !accounts.some((a) => a.id === accountId)) fail("Cuenta de borrador recurrente no válida");
    if (!recurringIds.has(draft.recurringId)) fail("Borrador recurrente sin regla");
    if (!monthIds.has(draft.monthId)) fail("Borrador recurrente sin mes");
    return {
      ...draft,
      id: requireId(item.id, index + 1),
      accountId,
      amount,
      date,
      txnId,
    };
  });

  // Un mes elegido que ya no existe (se borró) no invalida el respaldo entero:
  // vuelve a AUTO, como hace el panel al borrar ese mes (sprint I, AUD-062).
  if (monthChoice !== "AUTO" && !months.some((month) => month.label === monthChoice && month.kind === "plan")) {
    monthChoice = "AUTO";
    settings.monthChoice = monthChoice;
  }

  for (const [rows, label] of [
    [categories, "categorías"], [debts, "deudas"], [budgetLines, "líneas de presupuesto"], [months, "meses"],
    [accounts, "cuentas"], [propEvals, "evaluaciones"], [investmentAccounts, "cuentas de inversión"],
    [investments, "inversiones"], [investmentGoals, "metas"], [savings, "ahorros"], [txns, "movimientos"],
    [manualPayments, "pagos sueltos"], [plans, "gastos planeados"], [journal, "cierres del día"],
    [recurring, "recurrentes"], [recurringDrafts, "borradores recurrentes"],
  ]) assertUniqueIds(rows, label);

  // Historial de cambios de cuotas: antes se perdía al importar.
  const cycleHistory = asArray(data.cycleHistory, "cycleHistory")
    .filter((entry) => entry && typeof entry === "object" && !Array.isArray(entry))
    .slice(0, 30);

  return {
    ...(cycleHistory.length ? { cycleHistory } : {}),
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
    recurring,
    recurringDrafts,
  };
}
