import { resetNoticeScope } from "./noticeStore.js";
import { normalizeBankDirectory, bankDirectorySignature, saveBankDirectory, unlinkBankDirectoryAccount } from "../server/bankDirectory.js";
import { parseDebtAccountLink, cleanDebtAccountLinks, unlinkDebtsFromAccount } from "../server/debtAccountLink.js";
import { applyBatchMethod } from "./batchMethod.js";
import {assignBatch} from "./batch.js";
import { aplicarImportacion } from "./banco/aplicar.js";
import {recordCycle} from "./cycleHistory.js";
import { applyInstallmentChange } from "../server/installmentChanges.js";
/**
 * Client-side model + CRUD for GitHub Pages (static hosting).
 * Same finance math as the Node server; persists in localStorage.
 * First visit / reset → empty household (categories + 12 plan months).
 * Personal workbook goldens live in server/seed-data.json for SQLite tests only.
 */
import { validatePlan } from "../server/installments.js";
import { initialData } from "../server/initial.js";
import { asDate, compute, isoDate, monthLabel, optionalBudgetWeek, weekOf } from "../server/finance.js";
import { applyDuplicateReview, bankDistinct, invalidateDeletedReviews } from "../server/reconciliationReviews.js";
import { normalizeImportModel } from "../server/importModel.js";
import { normalizePaycheck } from "../server/paycheckSettings.js";
import { normalizeRetos, leerRetos, renameRetoCategory } from "../server/retosSettings.js";
import { normalizeTopes, leerTopes, renameTopes, assertTopesAccounts, topesLinkedToAccount } from "../server/topesSettings.js";
import { normalizeReglas, leerReglas, renameReglas } from "../server/reglasSettings.js";
import { leerMood, optionalMood } from "../server/txnMood.js";
import {
  nextIdAbove,
  addPlan,
  markPlanPaid,
  planPayment,
  removeJournal,
  removePlan,
  setAsidePlan,
  unlinkDeletedTxns,
  updatePlan,
  upsertJournal,
} from "../server/plansJournal.js";
import { createUndoHistory } from "../server/undoHistory.js";
import { mergeModels, sameValue } from "./sync/merge.js";
import { SALDOS, cerrarMeses, corregirMes, leerPatrimonioMensual } from "./patrimonioMensual.js";
import { normalizarHorarioCierre } from "../supabase/functions/ritmo-push/horarioCierre.js";
import { automaticPlanMonthTarget } from "./planMonths.js";
import { leerChoques, ponerValor, quitarChoque } from "./sync/choques.js";
import { assertApr, assertDateInMonth, findDuplicateBudgetLine, budgetDuplicateMessage } from "../server/validation.js";
import {
  ACCOUNT_KINDS,
  ASSET_CLASSES,
  BUDGET_GROUPS,
  GROUPS,
  PROP_STATUSES,
  SECTIONS,
  isEmpty,
  optionalNumber as parseOptionalNumber,
  optionalUserAmount as parseOptionalAmount,
  optionalDate as parseOptionalDate,
  optionalDay as parseOptionalDay,
  optionalMonths as parseOptionalMonths,
  optionalText,
  optionalTime,
  parseNewTxnAccount,
  parseAccountName,
} from "../server/fieldParsers.js";
import {
  clearDailyCopies,
  clearHistoryKey,
  dayKey,
  listDailyCopies,
  readDailyCopy,
  recordDailyCopy,
} from "./backupHistory.js";
import {
  borrarCopiasDelDia,
  guardarCopiaDelDia,
  guardarRespaldo,
  hayCopiasDb,
  leerCopiaDelDia,
  leerRespaldo,
  limpiarRespaldos,
  listarCopiasDelDia,
} from "./copiasDb.js";
import {
  BACKUP_KEY,
  MODEL_VERSION,
  STORAGE_KEY,
  getStorage,
  clearBackup,
  isModelShape,
  readBackup,
  readBackupInfo,
  readModel,
  writeBackup,
  writeBackupInfo,
  writeModel,
} from "./storageSafety.js";

const HOUSEHOLD_ID = 1;

function fail(message) {
  throw new Error(message);
}

/** Adaptadores locales: los parsers compartidos reciben el `fail` de este runtime. */
function optionalNumber(value) {
  return parseOptionalNumber(value, fail);
}

function optionalAmount(value, options) {
  return parseOptionalAmount(value, fail, options);
}

function optionalDate(value) {
  return parseOptionalDate(value, fail);
}

function optionalDay(value) {
  return parseOptionalDay(value, fail);
}

function optionalMonths(value) {
  return parseOptionalMonths(value, fail);
}

function nextId(rows) {
  let max = 0;
  for (const row of rows) {
    if (row.id > max) max = row.id;
  }
  return nextIdAbove(max);
}

/** Identity of an operation leg, independent of device clock/numeric reference. */
function newCreationId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),
    (byte) => byte.toString(16).padStart(2, "0")).join("");
}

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
  };
}

function clone(value) {
  return structuredClone(value);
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
  if (model.settings?.bankDirectory != null) model.settings.bankDirectory=normalizeBankDirectory(model.settings.bankDirectory,model.accounts);
  if (Array.isArray(model.debts)) cleanDebtAccountLinks(model.debts, model.accounts);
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

function weekFromDateOrBody(body, currentWeek, date, month) {
  if ("week" in body) return Number(body.week);
  if ("date" in body && date && month) {
    const fromDate = weekOf(asDate(date), month.year, month.month);
    if (fromDate) return fromDate;
  }
  return currentWeek;
}

/**
 * Lee el hogar guardado.
 * Un payload ilegible NO se sobrescribe: se pone en cuarentena y el error sube a la UI,
 * porque en Pages el navegador es el único sitio donde viven estos datos.
 * @throws {StorageError} cuando hay algo guardado que no se puede interpretar
 */
/** El texto del hogar guardado, para saber si algo cambió mientras se esperaba. */
function rawGuardado() {
  try {
    return getStorage()?.getItem(STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

const COPIA_ESPERA_MS = 1500;
let copiaPendiente = null;
let copiasRevisadas = false;

/**
 * Con IndexedDB la copia del día se escribe aparte, un momento después del
 * guardado. Copia lo que haya entonces y no lo de cuando se pidió: si mientras
 * tanto alguien salió de su cuenta, su hogar no puede volver al historial.
 */
function programarCopiaDelDia() {
  if (copiaPendiente) return;
  copiaPendiente = setTimeout(copiarDiaAhora, COPIA_ESPERA_MS);
  copiaPendiente.unref?.();
}

async function copiarDiaAhora() {
  clearTimeout(copiaPendiente);
  copiaPendiente = null;
  const texto = rawGuardado();
  let model = null;
  try {
    model = JSON.parse(texto);
  } catch {
    return; // ilegible: no se copia
  }
  if (!isModelShape(model) || isBlankHousehold(model)) return;
  const ahora = new Date();
  try {
    await guardarCopiaDelDia({ day: dayKey(ahora), savedAt: ahora.toISOString(), txnCount: model.txns?.length ?? 0, texto, now: ahora });
  } catch {
    recordDailyCopy(model); // IndexedDB falló: como siempre, en localStorage
  }
}

/** Una vez por apertura: trae a IndexedDB lo que quedó en localStorage y suelta lo que sobra. */
async function traerCopiasViejas() {
  const copias = listDailyCopies();
  for (const { id } of copias) {
    const copia = readDailyCopy(id);
    await guardarCopiaDelDia({ day: copia.day, savedAt: copia.savedAt, txnCount: copia.txnCount, texto: JSON.stringify(copia.model) });
  }
  if (copias.length) clearHistoryKey();
  const respaldo = readBackup();
  if (respaldo) {
    await guardarRespaldo(JSON.stringify(respaldo.model), { ...respaldo, siSigue: getStorage().getItem(BACKUP_KEY) });
  }
  await limpiarRespaldos();
}

/** La copia del día se toma al guardar y, si falta, al abrir un hogar con datos. */
function snapshotDaily(model) {
  if (hayCopiasDb()) {
    if (copiasRevisadas) return;
    copiasRevisadas = true;
    traerCopiasViejas().catch(() => {});
    programarCopiaDelDia();
    return;
  }
  try {
    const today = dayKey(new Date());
    if (listDailyCopies().some((copy) => copy.day === today)) return;
    recordDailyCopy(model, { blank: isBlankHousehold(model) });
  } catch {
    // El historial es un extra: no debe impedir leer el hogar.
  }
}

function loadModel() {
  const read = readModel();
  if (read.status === "ok") {
    const model = migrateModel(read.raw);
    snapshotDaily(model);
    return model;
  }
  if (read.status === "corrupto") throw read.error;
  const model = seedToModel(initialData());
  persist(model);
  return model;
}

function requireAccount(model, value) {
  if (isEmpty(value)) return null;
  const id = Number(value);
  if (!Number.isInteger(id) || !model.accounts.some((account) => account.id === id)) fail("Cuenta no válida");
  return id;
}

function txnAccount(model, body) {
  if (body.newAccount == null) return requireAccount(model, body.accountId);
  const input = parseNewTxnAccount(body, model.accounts, fail);
  const id = nextId(model.accounts);
  model.accounts.push({ id, ...input, sortOrder: Math.max(0, ...model.accounts.map((a) => a.sortOrder || 0)) + 1 });
  return id;
}

function requireInvestmentAccount(model, value) {
  if (isEmpty(value)) return null;
  const id = Number(value);
  if (!Number.isInteger(id) || !model.investmentAccounts.some((account) => account.id === id)) {
    fail("Cuenta de inversión no válida");
  }
  return id;
}

let persistListener = null;

/** La sincronización escucha cada guardado local para subirlo a la nube. */
export function setPersistListener(fn) {
  persistListener = typeof fn === "function" ? fn : null;
}

function persist(model, { fromSync = false } = {}) {
  const saved = writeModel(model);
  try {
    if (hayCopiasDb()) programarCopiaDelDia();
    else recordDailyCopy(model, { blank: isBlankHousehold(model) });
  } catch {
    // Una copia que no cabe no deshace el guardado ni borra las anteriores.
  }
  if (!fromSync && persistListener) {
    try {
      persistListener();
    } catch {
      // La nube nunca debe romper un guardado local.
    }
  }
  return saved;
}

function statePayload(model, extra = {}) {
  const state = compute(model, new Date());
  return {
    ...state,
    household: model.household,
    settings: model.settings,
    manualPayments: model.manualPayments,
    cycleHistory: model.cycleHistory || [],
    // Viaja con el estado para que save() lo adopte sin una llamada extra.
    undo: undoHistory.info(),
    ...extra,
  };
}

function renameUses(model, oldName, newName, { section = null } = {}) {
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
const HOUSEHOLD_LISTS = ["txns", "plans", "debts", "accounts", "budgetLines", "savings", "investments", "propEvals", "journal", "manualPayments", "investmentAccounts", "investmentGoals", "cycleHistory"];

/** Ajustes tal como vienen de fábrica (seed-empty): tocar cualquiera ya es dato del usuario. */
function settingsAreDefault(model) {
  const s = model?.settings || {};
  // Even unreadable new metadata is not an empty household to overwrite.
  let bankDirectoryEmpty=false;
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

/**
 * Guarda el hogar actual como respaldo antes de una operación que lo reemplaza.
 * Hay un solo espacio de respaldo: un hogar vacío NO pisa uno que ya existe
 * (empezar de cero y luego importar un JSON equivocado borraba lo único que
 * quedaba de los datos de verdad).
 * Con IndexedDB el resultado llega como promesa, cuando ya está escrito.
 * @returns {"saved"|"kept"|"empty"|"unreadable"|"failed"|Promise<"saved"|"failed">}
 *   empty: no había hogar guardado, no hay nada que respaldar.
 *   unreadable: hay algo guardado que no se puede leer (corrupto); reemplazarlo
 *   destruiría la única copia, así que quien llama debe parar.
 */
function snapshotCurrent(label) {
  let read;
  try {
    read = readModel();
  } catch {
    return "unreadable";
  }
  if (read.status === "vacio") return "empty";
  if (read.status !== "ok") return "unreadable";
  if (isBlankHousehold(read.raw) && readBackupInfo()) return "kept";
  const enLocal = () => (writeBackup(read.raw, { label }) ? "saved" : "failed");
  if (!hayCopiasDb()) return enLocal();
  return guardarRespaldo(rawGuardado(), { label }).then((guardado) => (guardado ? "saved" : enLocal()));
}

/**
 * Respalda el hogar de ahora y solo entonces hace el reemplazo. Si no se pudo
 * respaldar, no reemplaza nada. Si algo cambió mientras se escribía el
 * respaldo, se respalda otra vez: ese cambio también tiene que estar.
 * @param {(resultado: string) => object} reemplazar
 */
function conRespaldo(label, reemplazar) {
  const antes = rawGuardado();
  const result = snapshotCurrent(label);
  if (typeof result === "string") {
    exigirRespaldo(result);
    return reemplazar(result);
  }
  return result.then((guardado) => {
    exigirRespaldo(guardado);
    return rawGuardado() === antes ? reemplazar(guardado) : conRespaldo(label, reemplazar);
  });
}

function exigirRespaldo(result) {
  if (result === "failed") {
    fail("No pude guardar el respaldo antes de seguir porque el almacenamiento del navegador está lleno. No se cambió nada: descarga el JSON y libera espacio.");
  }
  if (result === "unreadable") {
    fail("Lo guardado en este navegador no se puede leer, así que no lo reemplacé: podría ser la única copia de tus datos. No se cambió nada.");
  }
}

/** Deshacer de la última acción destructiva (profundidad 1). */
// Con el mes ya cerrado: deshacer la primera baja de enero no se lleva diciembre.
const undoMemory = createUndoHistory(() => clone(cerrarMeses(loadModel())));
const undoHistory = {
  ...undoMemory,
  clear() {
    undoMemory.clear();
    saveUndo();
  },
};
// Undo restores a whole-model photo. Another tab may save after that photo
// was taken, even when this page has not yet processed its storage event.
let undoExpectedRaw = null;

// La foto sobrevive a recargar esta pestaña. Va en sessionStorage y no en
// localStorage: es una copia completa del hogar y no debe quedarse en el
// aparato al cerrar la app, ni quitarle espacio a los datos.
const UNDO_KEY = "panel-financiero-undo-v1";
function saveUndo() {
  try {
    const entry = undoMemory.info() ? undoMemory.dump() : null;
    // Primero se quita: si la nueva no cabe, no puede quedar la foto de otra acción.
    globalThis.sessionStorage?.removeItem(UNDO_KEY);
    if (entry && undoExpectedRaw !== null) {
      globalThis.sessionStorage?.setItem(UNDO_KEY, JSON.stringify({ entry, expectedRaw: undoExpectedRaw }));
    }
  } catch {
    // Sin sitio o sin permiso, Deshacer funciona igual hasta recargar.
  }
}
/** Al abrir: invalidateStaleUndo() la descarta si los datos ya no son los de esa baja. */
function loadUndo() {
  try {
    const saved = JSON.parse(globalThis.sessionStorage?.getItem(UNDO_KEY) ?? "null");
    if (typeof saved?.expectedRaw === "string" && undoMemory.restore(saved.entry)) undoExpectedRaw = saved.expectedRaw;
  } catch {
    // Una foto ilegible no se ofrece.
  }
}
loadUndo();

function invalidateStaleUndo() {
  if (!undoHistory.info()) { undoExpectedRaw = null; return false; }
  if (undoExpectedRaw === null) return false;
  let current = null;
  try { current = getStorage()?.getItem(STORAGE_KEY) ?? null; } catch { /* fail closed */ }
  if (current === undoExpectedRaw) return false;
  undoHistory.clear();
  undoExpectedRaw = null;
  return true;
}

/**
 * Al abrir la app en un mes nuevo se guarda el cierre del anterior, sin esperar
 * a que la persona cambie algo. Escribe una vez al mes. Un hogar vacío no se
 * toca, y si no cabe se intenta en el siguiente guardado.
 */
function cerrarAlAbrir(model) {
  if (isBlankHousehold(model)) return model;
  const antes = model.settings?.patrimonioMensual;
  if (cerrarMeses(model).settings?.patrimonioMensual === antes) return model;
  try {
    persist(model);
    // No es un cambio de la persona: lo que podía deshacer, sigue ahí.
    if (undoExpectedRaw !== null) undoExpectedRaw = JSON.stringify(model);
    saveUndo();
  } catch {
    // Abrir nunca falla por esto.
  }
  return model;
}

function mutate(fn, { destructive = false } = {}) {
  invalidateStaleUndo();
  // Antes del cambio: el mes anterior se cierra con lo que había.
  const model = cerrarMeses(loadModel());
  const result = fn(model);
  persist(model);
  // Un guardado que no es baja invalida la foto de deshacer de otra acción.
  if (!destructive) undoHistory.noteWrite();
  undoExpectedRaw = undoHistory.info() ? JSON.stringify(model) : null;
  saveUndo();
  return result ?? statePayload(model);
}

/**
 * Como mutate(), pero deja foto para deshacer.
 * La foto se toma ANTES de tocar el modelo y una sola vez por acción del
 * usuario, así que «quitar 12 movimientos» se deshace de una.
 * @param {string} kind  tipo de baja, de UNDO_KINDS
 */
function mutateDestructive(kind, fn) {
  invalidateStaleUndo();
  // La foto se toma antes de mutar, así que hay que registrar antes de saber si
  // la baja es válida. Si `fn` rechaza (p. ej. un id que ya no existe) se
  // revierte el registro: la barra no debe decir «Se quitó» de algo que sigue.
  const rollback = undoHistory.record(kind);
  try {
    return mutate(fn, { destructive: true });
  } catch (error) {
    rollback();
    throw error;
  }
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

/** Quién edita cada lista. Las que no están se cambian directo. */
const EDITORES = {
  txns: "patchTxn", debts: "patchDebt", budgetLines: "patchBudget", accounts: "patchAccount",
  categories: "patchCategory", savings: "patchSaving", plans: "patchPlan", manualPayments: "patchPayment",
  investments: "patchInvestment", investmentAccounts: "patchInvestmentAccount",
  investmentGoals: "patchInvestmentGoal", propEvals: "patchPropEval",
};

async function usarDescartado({ lista, fila, ruta, queda, descartado }) {
  if (!lista && ruta.join(".") === "settings.bankDirectory") {
    const current = loadModel().settings.bankDirectory;
    if (bankDirectorySignature(current) !== bankDirectorySignature(queda)) fail("El mapa bancario cambió desde este aviso. Revisa las asignaciones actuales antes de resolverlo.");
    return clientApi.saveBankDirectory({expected:bankDirectorySignature(current),directory:descartado});
  }
  const enSitio = (model) => {
    const destino = lista ? model[lista]?.find((row) => row.id === fila) : model;
    return destino || fail("Eso ya no existe en tu panel. Puedes cerrar el aviso.");
  };
  // Se prepara el campo entero, por si lo que chocó está dentro (un tope, una cuota).
  const copia = clone(enSitio(loadModel()));
  if (lista === "journal") {
    return clientApi.saveJournal(ruta.length ? { ...copia, [ruta[0]]: descartado } : { ...copia, ...descartado });
  }
  if (!ponerValor(copia, ruta, descartado)) fail("Eso ya cambió de forma. Puedes cerrar el aviso.");
  if (!lista) {
    const [grupo, campo] = ruta;
    if (grupo === "household" && campo === "name") return clientApi.patchSettings({ householdName: descartado });
    if (grupo === "settings") await clientApi.patchSettings({ [campo]: copia.settings[campo] });
  } else if (EDITORES[lista]) {
    await clientApi[EDITORES[lista]](fila, { [ruta[0]]: copia[ruta[0]] });
  }
  // Un campo que ese editor no conoce sigue igual: se pone tal cual venía.
  const valor = (raiz) => ruta.reduce((nodo, paso) => nodo?.[paso], raiz);
  if (sameValue(valor(enSitio(loadModel())), descartado)) return null;
  return mutate((model) => { ponerValor(enSitio(model), ruta, descartado); });
}

// In-memory epoch: a complete household replacement must never inherit a draft
// even if the old and new household have the same fixed id and display name.
let householdGeneration = 0;
// Not part of the financial model, backups or cloud synchronization. A
// replacement in another tab must invalidate even a same-name/id household.
export const HOUSEHOLD_GENERATION_KEY = STORAGE_KEY + ".household-generation";
export const getHouseholdGeneration = () => {
  let shared = null;
  try { shared = globalThis.localStorage?.getItem(HOUSEHOLD_GENERATION_KEY) ?? null; } catch { /* unreadable storage */ }
  return JSON.stringify([householdGeneration, shared]);
};
export const noteRemoteHouseholdReplacement = () => { householdGeneration += 1; };
function markHouseholdReplacement() {
  householdGeneration += 1;
  try {
    globalThis.localStorage.setItem(HOUSEHOLD_GENERATION_KEY,
      globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`);
  } catch {
    // A completed financial write is never undone or reported as failed only
    // because local UI metadata cannot be written. Notify other open tabs if
    // possible, without placing household data in the message.
    try {
      if (typeof window !== "undefined" && typeof BroadcastChannel === "function") {
        const channel = new BroadcastChannel(HOUSEHOLD_GENERATION_KEY);
        channel.postMessage("replacement");
        channel.close();
      }
    } catch { /* browser does not support cross-tab notifications */ }
  }
}

/** Pone otro hogar entero. Quien llama ya respaldó el de ahora (conRespaldo). */
function reemplazarHogar(model) {
  persist(model);
  markHouseholdReplacement();
  resetNoticeScope(); // Only local notice preferences for the previous home.
  undoHistory.clear();
  return statePayload(model);
}

/**
 * Lo que llega de la nube quitaba el «Deshacer». La foto es de antes de la
 * baja, así que se le suman los cambios que llegan: deshacer devuelve lo
 * borrado y conserva lo del otro aparato. Si chocan, no se ofrece.
 * @returns {object|null} la entrada de deshacer, puesta al día
 */
function fotoSobre(llega) {
  if (invalidateStaleUndo() || !undoHistory.info()) return null;
  const choques = [];
  const entrada = undoMemory.dump();
  const model = mergeModels(loadModel(), entrada.model, llega, choques);
  return choques.length ? null : { ...entrada, model };
}

export const clientApi = {
  isClientStore: true,

  exportModel() {
    return clone(loadModel());
  },

  /** Pone en este aparato el hogar que llegó de la nube (sin volver a subirlo). */
  applySyncedModel(raw, { conservarDeshacer = false, expectedRaw } = {}) {
    // The cloud has a snapshot from before its asynchronous fetch. Another
    // tab can write while we prepare the incoming model; don't overwrite it.
    const stale = () => expectedRaw !== undefined && rawGuardado() !== expectedRaw;
    if (stale()) return { applied: false, reason: "stale-local-model" };
    const model = migrateModel(clone(raw));
    const foto = conservarDeshacer ? fotoSobre(model) : null;
    if (stale()) return { applied: false, reason: "stale-local-model" };
    if (!foto) undoHistory.clear();
    persist(model, { fromSync: true });
    if (foto) {
      undoMemory.restore(foto);
      undoExpectedRaw = JSON.stringify(model);
      saveUndo();
    }
    return statePayload(model);
  },

  /**
   * Al cerrar sesión: saca de este aparato el hogar de la persona que sale y
   * deja uno vacío para la siguiente. Devuelve lo que había para guardarlo aparte.
   */
  takeOutForSignOut() {
    const read = readModel();
    const model = read.status === "ok" ? read.raw : null;
    const info = readBackupInfo();
    const backup = info?.db ? info : readBackup();
    undoHistory.clear();
    persist(seedToModel(initialData()), { fromSync: true });
    markHouseholdReplacement();
    resetNoticeScope(); // Sign-out cannot transfer a snooze to the next home.
    clearBackup();
    clearDailyCopies();
    borrarCopiasDelDia();
    return { model, backup };
  },

  /** Devuelve el respaldo de una persona cuando vuelve a entrar en este aparato. */
  restoreBackupEntry(entry) {
    if (entry?.db) writeBackupInfo(entry);
    else if (entry?.model) writeBackup(entry.model, { label: entry.label || "" });
  },

  /** Al salir de una cuenta: borra ya los respaldos que no quedaron a nombre de nadie. */
  forgetLooseBackups() {
    return limpiarRespaldos({ edadMs: 0 });
  },

  /** Guarda un respaldo recuperable (Guía → Restaurar) antes de que la nube lo reemplace. */
  backupCurrent(label) {
    return snapshotCurrent(label);
  },

  importModel(raw, { replace = false } = {}) {
    if (!replace) fail("Marca «Reemplazar todo» para restaurar el JSON");
    const model = normalizeImportModel(raw);
    return Promise.resolve(conRespaldo("antes de importar JSON", () => reemplazarHogar(model)));
  },

  /** Reset Pages storage to an empty household (not the personal golden fixture). */
  resetToSeed() {
    return conRespaldo("antes de empezar de cero", () => reemplazarHogar(seedToModel(initialData())));
  },

  /** Abre una acción del usuario: todo lo que pase dentro es un solo deshacer. */
  beginUndoGroup(group) {
    // Closing a group must not invalidate a newer external write before undo()
    // can report it. New gestures validate before taking any new snapshot.
    undoHistory.begin(group);
  },

  /** Deshace la última acción destructiva restaurando la foto previa. */
  undo() {
    if (invalidateStaleUndo()) fail("Los datos cambiaron en otra pestaña. No se deshizo nada para conservar esos cambios.");
    const photo = undoHistory.take();
    if (!photo) fail("No hay nada que deshacer");
    // La foto puede venir de antes de recargar, con una versión anterior de la app.
    const model = migrateModel(photo);
    undoHistory.clear();
    persist(model);
    return Promise.resolve(statePayload(model));
  },

  /** Descarta el deshacer pendiente sin tocar los datos. */
  clearUndo() {
    undoHistory.clear();
    return Promise.resolve(statePayload(loadModel()));
  },

  /** Respaldo recuperable de la última operación destructiva, o null. */
  backupInfo() {
    const info = readBackupInfo();
    return info && { savedAt: info.savedAt, label: info.label };
  },

  /** Copias automáticas (una por día), de la más reciente a la más vieja. */
  listBackupCopies() {
    if (!hayCopiasDb()) return listDailyCopies();
    // Las de localStorage siguen contando si IndexedDB falla o aún no las trajo.
    return listarCopiasDelDia().catch(() => []).then((copias) => {
      const dias = new Set(copias.map((copia) => copia.day));
      return [...copias, ...listDailyCopies().filter((copia) => !dias.has(copia.day))]
        .sort((a, b) => b.day.localeCompare(a.day));
    });
  },

  /**
   * Restaura una copia del historial. Antes deja el hogar actual en el
   * respaldo de deshacer, para poder volver si la copia no era la que se quería.
   */
  restoreBackupCopy(id) {
    const restaurar = (guardada) => {
      const model = isModelShape(guardada) ? guardada : readDailyCopy(id)?.model;
      if (!model) fail("No hay esa copia");
      return conRespaldo("antes de restaurar una copia", () => reemplazarHogar(migrateModel(clone(model))));
    };
    if (!hayCopiasDb()) return Promise.resolve(restaurar(null));
    return leerCopiaDelDia(id).catch(() => null).then(restaurar);
  },

  /**
   * Restaura el respaldo. Antes copia lo de ahora en su lugar, así que
   * restaurar otra vez lo deshace. Si lo de ahora está vacío no hay nada que
   * copiar y el respaldo se consume.
   */
  restoreBackup() {
    const guardado = getStorage()?.getItem(BACKUP_KEY);
    const info = readBackupInfo();
    if (!info) fail("No hay respaldo que restaurar");
    const restaurar = (previo) => {
      if (!isModelShape(previo)) fail("Ese respaldo no se puede leer. No se cambió nada.");
      return conRespaldo("antes de restaurar el respaldo", (resultado) => {
        try {
          const estado = reemplazarHogar(migrateModel(clone(previo)));
          if (resultado === "kept") clearBackup();
          return estado;
        } catch (error) {
          // No se reemplazó nada: el respaldo vuelve a ser el que era.
          if (resultado === "saved") getStorage()?.setItem(BACKUP_KEY, guardado);
          throw error;
        }
      });
    };
    if (!info.db) return Promise.resolve(restaurar(readBackup()?.model));
    return leerRespaldo(info.db).catch(() => null).then(restaurar);
  },

  discardBackup() {
    clearBackup();
    return Promise.resolve(statePayload(loadModel()));
  },

  state() {
    invalidateStaleUndo();
    return Promise.resolve(statePayload(loadModel()));
  },

  /** Lo que se pide al abrir la app y al pasar de día: cierra el mes si toca. `state()` solo lee. */
  abrir() {
    invalidateStaleUndo();
    return Promise.resolve(statePayload(cerrarAlAbrir(loadModel())));
  },

  /** Corrige los saldos con que cerró un mes («2026-12»). */
  corregirCierre(mes, body = {}) {
    return Promise.resolve(mutate((model) => {
      const saldos = {};
      for (const campo of SALDOS) if (campo in body) saldos[campo] = optionalAmount(body[campo]);
      if (!corregirMes(model, String(mes), saldos)) fail("Ese mes todavía no está cerrado");
    }));
  },

  /**
   * La persona decidió un choque entre aparatos: se queda con el valor que se
   * había descartado (`usar`) o con el que ya está. El valor pasa por la misma
   * función que lo edita a mano, con sus mismas reglas.
   */
  async resolveSyncConflict(id, { usar = false } = {}) {
    const choque = leerChoques(loadModel().settings).find((row) => row.id === id);
    if (!choque) fail("Ese aviso ya se resolvió");
    if (usar) await usarDescartado(choque);
    return mutate((model) => { quitarChoque(model, id); });
  },

  reviewDuplicate(body = {}) {
    const next = mutate(model => applyDuplicateReview(model, body, fail));
    // An older whole-household undo snapshot predates the financial decision.
    // Use the explicit restoration action instead of inadvertently erasing it.
    if (["exclude","restore"].includes(body.action)) { undoHistory.clear(); return Promise.resolve({...next,undo:undoHistory.info()}); }
    return Promise.resolve(next);
  },

  saveBankDirectory(body = {}) {
    return Promise.resolve(mutate(model => { model.settings.bankDirectory = saveBankDirectory(model.settings.bankDirectory, body, model.accounts); }));
  },

  patchSettings(body = {}) {
    if ("bankDirectory" in body) fail("Usa el editor del mapa bancario para guardar los cambios");
    return Promise.resolve(mutate((model) => {
      if ("monthChoice" in body) {
        let monthChoice = String(body.monthChoice || "AUTO");
        if (monthChoice !== "AUTO") {
          const month = model.months.find((row) => row.label === monthChoice && row.kind === "plan");
          if (!month) fail("Ese mes no está en el plan");
        }
        model.settings.monthChoice = monthChoice;
      }
      if ("extraPayment" in body) {
        const extra = optionalAmount(body.extraPayment);
        if (extra != null && extra < 0) fail("El pago extra no puede ser negativo");
        model.settings.extraPayment = extra;
      }
      if ("strategy" in body) {
        if (!["Avalancha", "Bola de nieve"].includes(body.strategy)) fail("Estrategia no válida");
        model.settings.strategy = body.strategy;
      }
      if ("windowDays" in body) {
        const days = Number(body.windowDays);
        if (!Number.isInteger(days) || days < 1 || days > 366) fail("La ventana tiene que estar entre 1 y 366 días");
        model.settings.windowDays = days;
      }
      if ("emergencyFund" in body) {
        const emergency = optionalAmount(body.emergencyFund);
        if (emergency != null && emergency < 0) fail("El fondo no puede ser negativo");
        model.settings.emergencyFund = emergency;
      }
      if ("paycheck" in body) {
        model.settings.paycheck = normalizePaycheck(body.paycheck, fail);
      }
      if ("retos" in body) {
        const retos = normalizeRetos(body.retos, fail, {strict:true});
        if (retos) model.settings.retos = retos;
        else delete model.settings.retos;
      }
      if ("topes" in body) {
        const topes = normalizeTopes(body.topes, fail, {strict:true});
        assertTopesAccounts(topes, model.accounts, fail);
        if (topes) model.settings.topes = topes;
        else delete model.settings.topes;
      }
      if ("reglas" in body) {
        const reglas = normalizeReglas(body.reglas, fail);
        if (reglas) model.settings.reglas = reglas;
        else delete model.settings.reglas;
      }
      if ("cierrePorDia" in body) {
        if (body.cierrePorDia == null) delete model.settings.cierrePorDia;
        else {
          const horario = normalizarHorarioCierre(body.cierrePorDia);
          if (!horario) fail("El horario de cierre tiene que ser siete horas enteras, de 7 AM a 11 PM");
          model.settings.cierrePorDia = horario;
        }
      }
      if ("householdName" in body) {
        const name = String(body.householdName || "").trim();
        if (!name) fail("El hogar necesita un nombre");
        model.household.name = name;
      }
    }));
  },

  createDebt(body = {}) {
    return Promise.resolve(mutate((model) => {
      const name = String(body.name || "").trim();
      if (!name) fail("Escribe el nombre de la deuda");
      if (model.debts.some((debt) => debt.name === name)) fail("Ya existe una deuda con ese nombre");
      const sourceRow = nextDebtSourceRow(model.debts);
      const sortOrder = Math.max(0, ...model.debts.map((debt) => debt.sortOrder || 0)) + 1;
      model.debts.push({
        id: nextId(model.debts),
        name,
        debtType: null,
        originalBalance: null,
        currentBalance: null,
        apr: null,
        minPayment: null,
        dueDay: null,
        status: null,
        notes: null,
        inCollection: null,
        collector: null,
        collectionDate: null,
        settlementOffer: null,
        settlementDeadline: null,
        decision: null,
        overdueOverride: null,
        overdueMonths: null,
        sourceRow,
        sortOrder,
      });
    }));
  },

  patchDebt(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const debt = model.debts.find((row) => row.id === Number(id));
      if (!debt) fail("No encontré esa deuda");
      if ("name" in body) {
        const name = String(body.name || "").trim();
        if (!name) fail("El nombre no puede quedar vacío");
        if (model.debts.some((row) => row.name === name && row.id !== debt.id)) fail("Ya existe una deuda con ese nombre");
        if (name !== debt.name) renameUses(model, debt.name, name);
        debt.name = name;
      }
      if ("debtType" in body) debt.debtType = optionalText(body.debtType);
      if ("originalBalance" in body) debt.originalBalance = optionalAmount(body.originalBalance);
      if ("currentBalance" in body) debt.currentBalance = optionalAmount(body.currentBalance);
      if ("apr" in body) debt.apr = assertApr(optionalNumber(body.apr), fail);
      if ("minPayment" in body) debt.minPayment = optionalAmount(body.minPayment);
      debt.plan = validatePlan("plan" in body ? body.plan : debt.plan, debt.minPayment, fail);
      if ("dueDay" in body) debt.dueDay = optionalDay(body.dueDay);
      if ("status" in body) debt.status = optionalText(body.status);
      if ("notes" in body) debt.notes = optionalText(body.notes);
      if ("inCollection" in body) {
        if (isEmpty(body.inCollection)) debt.inCollection = null;
        else if (!["No", "Sí"].includes(body.inCollection)) fail("En colección usa Sí o No");
        else debt.inCollection = body.inCollection;
      }
      if ("collector" in body) debt.collector = optionalText(body.collector);
      if ("collectionDate" in body) debt.collectionDate = optionalDate(body.collectionDate);
      if ("settlementOffer" in body) debt.settlementOffer = optionalAmount(body.settlementOffer);
      if ("settlementDeadline" in body) debt.settlementDeadline = optionalDate(body.settlementDeadline);
      if ("decision" in body) debt.decision = optionalText(body.decision);
      if ("overdueOverride" in body) debt.overdueOverride = optionalAmount(body.overdueOverride);
      if ("overdueMonths" in body) debt.overdueMonths = optionalMonths(body.overdueMonths);
      if ("accountId" in body) debt.accountId = parseDebtAccountLink(body.accountId, model, debt.id, fail);
    }));
  },

  deleteDebt(id) {
    return Promise.resolve(mutateDestructive("debt", (model) => {
      model.debts = model.debts.filter((debt) => debt.id !== Number(id));
    }));
  },

  createCategory(body = {}) {
    return Promise.resolve(mutate((model) => {
      const group = body.group;
      const name = String(body.name || "").trim();
      if (!GROUPS.has(group)) fail("Grupo de categoría no válido");
      if (!name) fail("Escribe el nombre");
      if (model.categories.some((category) => category.group === group && category.name === name)) fail("Esa categoría ya existe");
      const sortOrder = Math.max(0, ...model.categories.filter((category) => category.group === group).map((category) => category.sortOrder || 0)) + 1;
      model.categories.push({ id: nextId(model.categories), group, name, sortOrder });
    }));
  },

  patchCategory(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const category = model.categories.find((row) => row.id === Number(id));
      if (!category) fail("No encontré esa categoría");
      const name = String(body.name || "").trim();
      if (!name) fail("El nombre no puede quedar vacío");
      if (name !== category.name) {
        if (model.categories.some((row) => row.group === category.group && row.name === name && row.id !== category.id)) {
          fail("Esa categoría ya existe");
        }
        if (category.group === "metodo") {
          for (const txn of model.txns) {
            if (txn.method === category.name) txn.method = name;
          }
        } else {
          renameUses(model, category.name, name, { section: category.group });
          // Un movimiento de otra sección anotado con esta categoría (por
          // ejemplo un fijo con una categoría de variables) también se renombra,
          // salvo que esa sección tenga su propia categoría o renglón de
          // presupuesto con el nombre viejo: ahí el nombre es de ella.
          const ownName = (section) => model.categories.some((row) => row.group === section && row.name === category.name && row.id !== category.id)
            || model.budgetLines.some((line) => line.group === section && line.name === category.name);
          for (const txn of model.txns) {
            if (txn.name === category.name && txn.section !== category.group && txn.section !== "transferencia" && !ownName(txn.section)) txn.name = name;
          }
        }
      }
      category.name = name;
    }));
  },

  deleteCategory(id) {
    return Promise.resolve(mutateDestructive("category", (model) => {
      model.categories = model.categories.filter((category) => category.id !== Number(id));
    }));
  },

  createBudget(body = {}) {
    return Promise.resolve(mutate((model) => {
      const group = body.group;
      const name = String(body.name || "").trim();
      if (!BUDGET_GROUPS.has(group)) fail("Grupo de presupuesto no válido");
      if (!name) fail("Escribe la categoría");
      const week = "week" in body ? optionalBudgetWeek(body.week) : null;
      if ("week" in body && body.week != null && body.week !== "" && week == null) {
        fail("La semana tiene que ser 1, 2, 3 o 4");
      }
      if (!body.allowDuplicate && findDuplicateBudgetLine(model.budgetLines, { name, group, week })) {
        fail(budgetDuplicateMessage());
      }
      const sortOrder = Math.max(0, ...model.budgetLines.filter((line) => line.group === group).map((line) => line.sortOrder || 0)) + 1;
      model.budgetLines.push({
        id: nextId(model.budgetLines),
        group,
        name,
        monthlyAmount: optionalAmount(body.monthlyAmount),
        plan: group === "fijo" ? validatePlan(body.plan, optionalAmount(body.monthlyAmount), fail) : null,
        dueDay: group === "fijo" ? optionalDay(body.dueDay) : null,
        week,
        sortOrder,
      });
    }));
  },

  patchBudget(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const line = model.budgetLines.find((row) => row.id === Number(id));
      if (!line) fail("No encontré esa línea");
      const name = "name" in body ? String(body.name || "").trim() : line.name;
      if (!name) fail("La categoría no puede quedar vacía");
      let week = line.week;
      if ("week" in body) {
        week = optionalBudgetWeek(body.week);
        if (body.week != null && body.week !== "" && week == null) fail("La semana tiene que ser 1, 2, 3 o 4");
      }
      if (!body.allowDuplicate && ("name" in body || "week" in body)) {
        if (findDuplicateBudgetLine(model.budgetLines, { name, group: line.group, week, excludeId: line.id })) {
          fail(budgetDuplicateMessage());
        }
      }
      line.name = name;
      if ("monthlyAmount" in body) line.monthlyAmount = optionalAmount(body.monthlyAmount);
      if (line.group === "fijo") line.plan = validatePlan("plan" in body ? body.plan : line.plan, line.monthlyAmount, fail);
      if (line.group === "fijo" && "dueDay" in body) line.dueDay = optionalDay(body.dueDay);
      if ("week" in body) line.week = week;
    }));
  },

  deleteBudget(id) {
    return Promise.resolve(mutateDestructive("budget", (model) => {
      model.budgetLines = model.budgetLines.filter((line) => line.id !== Number(id));
    }));
  },

  createMonth(body = {}) {
    return Promise.resolve(mutate((model) => {
      const year = Number(body.year);
      const month = Number(body.month);
      const kind = body.kind === "history" ? "history" : "plan";
      if (!Number.isInteger(year) || year < 2000 || year > 2100) fail("Año no válido");
      if (!Number.isInteger(month) || month < 1 || month > 12) fail("Mes no válido");
      const label = kind === "history" ? `Hist ${monthLabel(year, month)}` : monthLabel(year, month);
      if (model.months.some((row) => row.label === label)) fail("Ese mes ya existe");
      const sortOrder = year * 100 + month + (kind === "history" ? 100000 : 0);
      const created = { id: nextId(model.months), label, year, month, kind, sortOrder };
      model.months.push(created);
      return statePayload(model, { createdMonthId: created.id });
    }));
  },

  /** Crear solo el nuevo mes actual, cuando el cliente ya confirmó el hogar.
   * No duplicar categorías/topes/presupuesto: sus reglas ya son recurrentes.
   * Una llamada repetida o un mes borrado deliberadamente no vuelve a escribir.
   */
  ensureCurrentPlanMonth() {
    invalidateStaleUndo();
    const model = loadModel();
    if (isBlankHousehold(model)) return null;
    const target = automaticPlanMonthTarget(model.months, dayKey(new Date()), model.settings?.automaticPlanMonth);
    if (!target) return null;
    const { year, month, key } = target;
    const next = clone(model);
    next.months.push({ id: nextId(next.months), label: monthLabel(year, month), year, month, kind: "plan", sortOrder: year * 100 + month });
    next.settings = { ...next.settings, automaticPlanMonth: key };
    // Verificar escrito antes de exponer el mes. No invalida el deshacer
    // de una edición anterior, al igual que el cierre al abrir.
    persist(next);
    if (undoExpectedRaw !== null) undoExpectedRaw = JSON.stringify(next);
    saveUndo();
    return statePayload(next);
  },

  deleteMonth(id) {
    return Promise.resolve(mutateDestructive("month", (model) => {
      const monthId = Number(id);
      const deleted = model.months.find(row => row.id === monthId);
      const hoy = dayKey(new Date()).slice(0, 7);
      if (deleted?.kind === "plan" && hoy === `${deleted.year}-${String(deleted.month).padStart(2, "0")}`) {
        model.settings.automaticPlanMonth = hoy; // respetar la baja explícita
      }
      invalidateDeletedReviews(model, model.txns.filter(t => t.monthId === monthId).map(t => t.id));
      model.txns = model.txns.filter((txn) => txn.monthId !== monthId);
      model.months = model.months.filter((month) => month.id !== monthId);
    }));
  },

  createAccount(body = {}) {
    return Promise.resolve(mutate((model) => {
      const name = parseAccountName(body.name, model.accounts, fail);
      const kind = body.kind || "otro";
      if (!ACCOUNT_KINDS.has(kind)) fail("Tipo de cuenta no válido");
      const sortOrder = Math.max(0, ...model.accounts.map((account) => account.sortOrder || 0)) + 1;
      model.accounts.push({
        id: nextId(model.accounts),
        name,
        kind,
        openingBalance: optionalAmount(body.openingBalance, { allowNegative: true }),
        sortOrder,
      });
    }));
  },

  patchAccount(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const account = model.accounts.find((row) => row.id === Number(id));
      if (!account) fail("No encontré esa cuenta");
      if ("name" in body) {
        account.name = parseAccountName(body.name, model.accounts, fail, account);
      }
      if ("kind" in body) {
        if (!ACCOUNT_KINDS.has(body.kind)) fail("Tipo de cuenta no válido");
        // Una deuda solo se liga a una tarjeta: si deja de serlo, la deuda queda sin tarjeta.
        if (body.kind !== "tarjeta") unlinkDebtsFromAccount(model.debts, account.id);
        account.kind = body.kind;
      }
      if ("openingBalance" in body) account.openingBalance = optionalAmount(body.openingBalance, { allowNegative: true });
    }));
  },

  deleteAccount(id) {
    return Promise.resolve(mutateDestructive("account", (model) => {
      const accountId = Number(id);
      if (!model.accounts.some((account) => account.id === accountId)) fail("No encontré esa cuenta");
      if (topesLinkedToAccount(leerTopes(model.settings.topes), accountId).length) fail("Desvincula la cuenta de las categorías en Presupuesto antes de borrarla");
      if (model.txns.some((txn) => txn.accountId === accountId) || model.plans.some((plan) => plan.accountId === accountId)) {
        fail("Quita o cambia los movimientos y planes de esa cuenta antes de borrarla");
      }
      if (model.settings.bankDirectory != null) model.settings.bankDirectory = unlinkBankDirectoryAccount(model.settings.bankDirectory, accountId);
      unlinkDebtsFromAccount(model.debts, accountId);
      model.accounts = model.accounts.filter((account) => account.id !== accountId);
    }));
  },

  createPropEval(body = {}) {
    return Promise.resolve(mutate((model) => {
      const firmName = String(body.firmName || "").trim();
      if (!firmName) fail("Pon el nombre de la prop firm");
      const status = body.status || "activa";
      if (!PROP_STATUSES.has(status)) fail("Estado no válido");
      const sortOrder = Math.max(0, ...model.propEvals.map((row) => row.sortOrder || 0)) + 1;
      model.propEvals.push({
        id: nextId(model.propEvals),
        firmName,
        label: optionalText(body.label),
        cost: optionalAmount(body.cost),
        purchaseDate: optionalDate(body.purchaseDate),
        status,
        payoutAmount: optionalAmount(body.payoutAmount),
        payoutDate: optionalDate(body.payoutDate),
        notes: optionalText(body.notes),
        sortOrder,
      });
    }));
  },

  patchPropEval(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const row = model.propEvals.find((item) => item.id === Number(id));
      if (!row) fail("No encontré esa evaluación");
      if ("firmName" in body) {
        const firmName = String(body.firmName || "").trim();
        if (!firmName) fail("Pon el nombre de la prop firm");
        row.firmName = firmName;
      }
      if ("label" in body) row.label = optionalText(body.label);
      if ("cost" in body) row.cost = optionalAmount(body.cost);
      if ("purchaseDate" in body) row.purchaseDate = optionalDate(body.purchaseDate);
      const markingPaid = row.status !== "pagada" && body.status === "pagada";
      if ("status" in body) {
        if (!PROP_STATUSES.has(body.status)) fail("Estado no válido");
        row.status = body.status;
      }
      if ("payoutAmount" in body) row.payoutAmount = optionalAmount(body.payoutAmount);
      if ("payoutDate" in body || markingPaid) {
        const payoutDate = "payoutDate" in body ? optionalDate(body.payoutDate) : row.payoutDate;
        row.payoutDate = markingPaid ? payoutDate || row.payoutDate || isoDate(new Date()) : payoutDate;
      }
      if ("notes" in body) row.notes = optionalText(body.notes);
    }));
  },

  deletePropEval(id) {
    return Promise.resolve(mutateDestructive("propEval", (model) => {
      const before = model.propEvals.length;
      model.propEvals = model.propEvals.filter((row) => row.id !== Number(id));
      if (model.propEvals.length === before) fail("No encontré esa evaluación");
    }));
  },

  createInvestmentAccount(body = {}) {
    return Promise.resolve(mutate((model) => {
      const name = String(body.name || "").trim();
      if (!name) fail("Ponle nombre a la cuenta de inversión");
      const sortOrder = Math.max(0, ...model.investmentAccounts.map((row) => row.sortOrder || 0)) + 1;
      model.investmentAccounts.push({
        id: nextId(model.investmentAccounts),
        name,
        notes: optionalText(body.notes),
        sortOrder,
      });
    }));
  },

  patchInvestmentAccount(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const row = model.investmentAccounts.find((item) => item.id === Number(id));
      if (!row) fail("No encontré esa cuenta de inversión");
      if ("name" in body) {
        const name = String(body.name || "").trim();
        if (!name) fail("Ponle nombre a la cuenta de inversión");
        row.name = name;
      }
      if ("notes" in body) row.notes = optionalText(body.notes);
    }));
  },

  deleteInvestmentAccount(id) {
    return Promise.resolve(mutateDestructive("investmentAccount", (model) => {
      const accountId = Number(id);
      const before = model.investmentAccounts.length;
      model.investmentAccounts = model.investmentAccounts.filter((row) => row.id !== accountId);
      if (model.investmentAccounts.length === before) fail("No encontré esa cuenta de inversión");
      for (const row of model.investments) {
        if (row.investmentAccountId === accountId) row.investmentAccountId = null;
      }
      for (const goal of model.investmentGoals) {
        if (goal.investmentAccountId === accountId) goal.investmentAccountId = null;
      }
    }));
  },

  createInvestmentGoal(body = {}) {
    return Promise.resolve(mutate((model) => {
      const name = String(body.name || "").trim();
      if (!name) fail("Ponle nombre a la meta");
      const targetAmount = optionalAmount(body.targetAmount);
      if (targetAmount == null || targetAmount <= 0) fail("La meta necesita un monto mayor que cero");
      const sortOrder = Math.max(0, ...model.investmentGoals.map((row) => row.sortOrder || 0)) + 1;
      model.investmentGoals.push({
        id: nextId(model.investmentGoals),
        name,
        targetAmount,
        targetDate: optionalDate(body.targetDate),
        investmentAccountId: requireInvestmentAccount(model, body.investmentAccountId),
        notes: optionalText(body.notes),
        sortOrder,
      });
    }));
  },

  patchInvestmentGoal(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const row = model.investmentGoals.find((item) => item.id === Number(id));
      if (!row) fail("No encontré esa meta");
      if ("name" in body) {
        const name = String(body.name || "").trim();
        if (!name) fail("Ponle nombre a la meta");
        row.name = name;
      }
      if ("targetAmount" in body) {
        const targetAmount = optionalAmount(body.targetAmount);
        if (targetAmount == null || targetAmount <= 0) fail("La meta necesita un monto mayor que cero");
        row.targetAmount = targetAmount;
      }
      if ("targetDate" in body) row.targetDate = optionalDate(body.targetDate);
      if ("investmentAccountId" in body) row.investmentAccountId = requireInvestmentAccount(model, body.investmentAccountId);
      if ("notes" in body) row.notes = optionalText(body.notes);
    }));
  },

  deleteInvestmentGoal(id) {
    return Promise.resolve(mutateDestructive("investmentGoal", (model) => {
      const before = model.investmentGoals.length;
      model.investmentGoals = model.investmentGoals.filter((row) => row.id !== Number(id));
      if (model.investmentGoals.length === before) fail("No encontré esa meta");
    }));
  },

  createInvestment(body = {}) {
    return Promise.resolve(mutate((model) => {
      const name = String(body.name || "").trim();
      if (!name) fail("Ponle nombre a la inversión");
      const assetClass = body.assetClass || "otro";
      if (!ASSET_CLASSES.has(assetClass)) fail("Clase de activo no válida");
      const sortOrder = Math.max(0, ...model.investments.map((row) => row.sortOrder || 0)) + 1;
      model.investments.push({
        id: nextId(model.investments),
        name,
        assetClass,
        currentValue: optionalAmount(body.currentValue),
        costBasis: optionalAmount(body.costBasis),
        notes: optionalText(body.notes),
        sortOrder,
        investmentAccountId: requireInvestmentAccount(model, body.investmentAccountId),
      });
    }));
  },

  patchInvestment(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const row = model.investments.find((item) => item.id === Number(id));
      if (!row) fail("No encontré esa inversión");
      if ("name" in body) {
        const name = String(body.name || "").trim();
        if (!name) fail("Ponle nombre a la inversión");
        row.name = name;
      }
      if ("assetClass" in body) {
        if (!ASSET_CLASSES.has(body.assetClass)) fail("Clase de activo no válida");
        row.assetClass = body.assetClass;
      }
      if ("currentValue" in body) row.currentValue = optionalAmount(body.currentValue);
      if ("costBasis" in body) row.costBasis = optionalAmount(body.costBasis);
      if ("notes" in body) row.notes = optionalText(body.notes);
      if ("investmentAccountId" in body) row.investmentAccountId = requireInvestmentAccount(model, body.investmentAccountId);
    }));
  },

  deleteInvestment(id) {
    return Promise.resolve(mutateDestructive("investment", (model) => {
      const before = model.investments.length;
      model.investments = model.investments.filter((row) => row.id !== Number(id));
      if (model.investments.length === before) fail("No encontré esa inversión");
    }));
  },

  createSaving(body = {}) {
    return Promise.resolve(mutate((model) => {
      const name = String(body.name || "").trim();
      if (!name) fail("Ponle nombre al ahorro");
      const sortOrder = Math.max(0, ...model.savings.map((row) => row.sortOrder || 0)) + 1;
      model.savings.push({
        id: nextId(model.savings),
        name,
        balance: optionalAmount(body.balance),
        apr: assertApr(optionalNumber(body.apr), fail),
        notes: optionalText(body.notes),
        sortOrder,
      });
    }));
  },

  patchSaving(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const row = model.savings.find((item) => item.id === Number(id));
      if (!row) fail("No encontré ese ahorro");
      if ("name" in body) {
        const name = String(body.name || "").trim();
        if (!name) fail("Ponle nombre al ahorro");
        row.name = name;
      }
      if ("balance" in body) row.balance = optionalAmount(body.balance);
      if ("apr" in body) row.apr = assertApr(optionalNumber(body.apr), fail);
      if ("notes" in body) row.notes = optionalText(body.notes);
    }));
  },

  deleteSaving(id) {
    return Promise.resolve(mutateDestructive("saving", (model) => {
      const before = model.savings.length;
      model.savings = model.savings.filter((row) => row.id !== Number(id));
      if (model.savings.length === before) fail("No encontré ese ahorro");
    }));
  },

  createTransfer(body = {}) {
    return Promise.resolve(mutate((model) => {
      const fromAccountId = requireAccount(model, body.fromAccountId);
      const toAccountId = requireAccount(model, body.toAccountId);
      if (fromAccountId == null || toAccountId == null) fail("Elige cuenta de origen y destino");
      if (fromAccountId === toAccountId) fail("Origen y destino tienen que ser distintas");
      const amount = optionalAmount(body.amount);
      if (amount == null || amount <= 0) fail("El monto tiene que ser mayor que cero");
      const monthId = Number(body.monthId);
      const month = model.months.find((row) => row.id === monthId);
      if (!month) fail("Mes no válido");
      const date = optionalDate(body.date);
      assertDateInMonth(date, month, fail);
      const time = optionalTime(body.time, fail);
      let week = Number(body.week);
      if (date) {
        const fromDate = weekOf(asDate(date), month.year, month.month);
        if (fromDate) week = fromDate;
      }
      if (![1, 2, 3, 4].includes(week)) fail("Semana no válida");
      const notes = optionalText(body.notes);
      const fromName = model.accounts.find((account) => account.id === fromAccountId).name;
      const toName = model.accounts.find((account) => account.id === toAccountId).name;
      // Con hora como piso (igual que los ids), dos aparatos que crean una
      // transferencia antes de sincronizar no comparten grupo.
      const transferGroupId = nextIdAbove(Math.max(0, ...model.txns.map((txn) => txn.transferGroupId || 0)));
      const sortOrder = Math.max(0, ...model.txns.filter((txn) => txn.monthId === monthId && txn.week === week && txn.section === "transferencia").map((txn) => txn.sortOrder || 0)) + 1;
      model.txns.push({
        id: nextId(model.txns),
        creationId: newCreationId(),
        monthId,
        week,
        section: "transferencia",
        name: `→ ${toName}`,
        date,
        time,
        mood: null,
        amount,
        notes,
        paid: null,
        method: null,
        sortOrder,
        accountId: fromAccountId,
        transferGroupId,
        transferLeg: "out",
      });
      model.txns.push({
        id: nextId(model.txns),
        creationId: newCreationId(),
        monthId,
        week,
        section: "transferencia",
        name: `← ${fromName}`,
        date,
        time,
        mood: null,
        amount,
        notes,
        paid: null,
        method: null,
        sortOrder: sortOrder + 1,
        accountId: toAccountId,
        transferGroupId,
        transferLeg: "in",
      });
    }));
  },

  deleteTransfer(groupId) {
    return Promise.resolve(mutateDestructive("transfer", (model) => {
      const id = Number(groupId);
      const before = model.txns.length;
      model.txns = model.txns.filter((txn) => txn.transferGroupId !== id);
      if (model.txns.length === before) fail("No encontré esa transferencia");
    }));
  },

  createTxn(body = {}) {
    return Promise.resolve(mutate((model) => {
      const monthId = Number(body.monthId);
      const section = body.section;
      const month = model.months.find((row) => row.id === monthId);
      if (!month) fail("Mes no válido");
      if (!SECTIONS.has(section)) fail("Sección no válida");
      const date = optionalDate(body.date);
      assertDateInMonth(date, month, fail);
      // Una fecha válida manda; sin fecha conservamos la semana indicada.
      const week = date ? weekOf(asDate(date), month.year, month.month) : Number(body.week);
      if (![1, 2, 3, 4].includes(week)) fail("Semana no válida");
      const sortOrder = Math.max(0, ...model.txns.filter((txn) => txn.monthId === monthId && txn.week === week && txn.section === section).map((txn) => txn.sortOrder || 0)) + 1;
      // The numeric ID is a local reference. Two devices at the same clock
      // tick can create that ID independently, even with identical fields.
      const creationId = newCreationId();
      model.txns.push({
        id: nextId(model.txns),
        creationId,
        monthId,
        week,
        section,
        name: optionalText(body.name),
        date,
        time: optionalTime(body.time, fail),
        mood: optionalMood(body.mood, fail),
        amount: optionalAmount(body.amount),
        notes: optionalText(body.notes),
        paid: body.paid ? 1 : null,
        method: optionalText(body.method),
        sortOrder,
        accountId: txnAccount(model, body),
        transferGroupId: null,
        transferLeg: null,
      });
    }));
  },

  batchMethod(entries, mode = "method") {
    const next = mutate(model => {
      const inverse = applyBatchMethod(model, entries, fail, mode);
      return statePayload(model, { inverse });
    });
    // mutate invalidates a previous destructive action after computing the
    // payload. Return current undo information, not the obsolete snapshot.
    return Promise.resolve({...next,undo:undoHistory.info()});
  },

  batchAccount(expected,accountId){
    const next=mutate(model=>{
      const inverse=assignBatch(model,expected,accountId);
      return statePayload(model,{inverse});
    });
    return Promise.resolve({...next,undo:undoHistory.info()});
  },

  /**
   * Guarda lo aprobado de un CSV del banco: todo o nada y con un solo Deshacer.
   * Con `bankBalance`, el saldo inicial se mueve lo justo para que el saldo de
   * hoy sea el del banco.
   */
  importBank(body = {}) {
    return Promise.resolve(mutateDestructive("bankImport", (model) => {
      const importado = aplicarImportacion(model, body, { today: dayKey(new Date()), fail });
      const banco = optionalAmount(body.bankBalance, { allowNegative: true });
      if (banco != null) {
        const cuenta = model.accounts.find((account) => account.id === Number(body.accountId));
        const hoy = compute(model, new Date()).accounts.rows.find((row) => row.id === cuenta.id).balanceToday;
        cuenta.openingBalance = optionalAmount((Math.round((Number(cuenta.openingBalance) || 0) * 100) + Math.round(banco * 100) - Math.round(hoy * 100)) / 100, { allowNegative: true });
      }
      return statePayload(model, { importado });
    }));
  },

  editInstallment(body) {
    const next=mutate(model=>{applyInstallmentChange(model,body,fail);});
    // An earlier full-household undo could silently erase the new schedule.
    undoHistory.clear();
    return Promise.resolve({...next,undo:undoHistory.info()});
  },

  changeCycle(source,id,before,after,month) {
    return Promise.resolve(mutate(model=>recordCycle(model,source,id,before,after,month)));
  },

  patchTxn(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const txn = model.txns.find((row) => row.id === Number(id));
      if (!txn) fail("No encontré ese movimiento");
      const month = model.months.find((row) => row.id === txn.monthId);
      if (txn.transferGroupId != null) {
        if (body.newAccount != null) fail("No puedes cambiar la cuenta de una transferencia por separado");
        if (body.mood != null && body.mood !== "") fail("Una transferencia no lleva emoción");
        const legs = model.txns.filter((row) => row.transferGroupId === txn.transferGroupId);
        if ("amount" in body) {
          const amount = optionalAmount(body.amount);
          if (amount == null || amount <= 0) fail("El monto tiene que ser mayor que cero");
          for (const leg of legs) leg.amount = amount;
        }
        if ("date" in body || "week" in body || "notes" in body || "time" in body) {
          const date = "date" in body ? optionalDate(body.date) : txn.date;
          if ("date" in body) assertDateInMonth(date, month, fail);
          const week = weekFromDateOrBody(body, txn.week, date, month);
          if (![1, 2, 3, 4].includes(week)) fail("Semana no válida");
          for (const leg of legs) {
            leg.week = week;
            if ("date" in body) leg.date = date;
            if ("time" in body) leg.time = optionalTime(body.time, fail);
            if ("notes" in body) leg.notes = optionalText(body.notes);
          }
        }
        return;
      }
      const date = "date" in body ? optionalDate(body.date) : txn.date;
      if ("date" in body) assertDateInMonth(date, month, fail);
      const week = weekFromDateOrBody(body, txn.week, date, month);
      if (![1, 2, 3, 4].includes(week)) fail("Semana no válida");
      const amount = "amount" in body ? optionalAmount(body.amount) : txn.amount;
      // Mes can leave an unfinished amount null; a recorded amount must not disappear.
      if ("amount" in body && (amount === 0 || (amount == null && txn.amount != null))) {
        fail("El monto tiene que ser mayor que cero");
      }
      txn.week = week;
      if ("name" in body) txn.name = optionalText(body.name);
      if ("date" in body) txn.date = date;
      if ("time" in body) txn.time = optionalTime(body.time, fail);
      if ("mood" in body) txn.mood = optionalMood(body.mood, fail);
      if ("amount" in body) txn.amount = amount;
      if ("notes" in body) txn.notes = optionalText(body.notes);
      if ("paid" in body) txn.paid = body.paid ? 1 : null;
      if ("method" in body) txn.method = optionalText(body.method);
      if ("accountId" in body || body.newAccount != null) txn.accountId = txnAccount(model, body);
    }));
  },

  deleteTxn(id) {
    return Promise.resolve(mutateDestructive("txn", (model) => {
      const txn = model.txns.find((row) => row.id === Number(id));
      if (!txn) fail("No encontré ese movimiento");
      if (txn.transferGroupId != null) {
        model.txns = model.txns.filter((row) => row.transferGroupId !== txn.transferGroupId);
      } else {
        invalidateDeletedReviews(model, [Number(id)]);
        model.txns = model.txns.filter((row) => row.id !== Number(id));
      }
    }));
  },

  createPayment(body = {}) {
    return Promise.resolve(mutate((model) => {
      const sortOrder = Math.max(0, ...model.manualPayments.map((payment) => payment.sortOrder || 0)) + 1;
      model.manualPayments.push({
        id: nextId(model.manualPayments),
        creationId: newCreationId(),
        debtName: optionalText(body.debtName),
        date: optionalDate(body.date),
        amount: optionalAmount(body.amount),
        notes: optionalText(body.notes),
        sortOrder,
      });
    }));
  },

  patchPayment(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const payment = model.manualPayments.find((row) => row.id === Number(id));
      if (!payment) fail("No encontré ese pago");
      if ("debtName" in body) payment.debtName = optionalText(body.debtName);
      if ("date" in body) payment.date = optionalDate(body.date);
      if ("amount" in body) payment.amount = optionalAmount(body.amount);
      if ("notes" in body) payment.notes = optionalText(body.notes);
    }));
  },

  deletePayment(id) {
    return Promise.resolve(mutateDestructive("payment", (model) => {
      model.manualPayments = model.manualPayments.filter((payment) => payment.id !== Number(id));
    }));
  },
  // --- Modo simple: gastos planeados y cierre del día (reglas en plansJournal.js) ---
  createPlan(body = {}) {
    return Promise.resolve(mutate((model) => {
      const accountId = txnAccount(model, body);
      model.plans = addPlan(livePlans(model), { ...body, accountId }, fail);
      // Only the newly submitted plan receives a new stable operation identity.
      model.plans[model.plans.length - 1].creationId = newCreationId();
    }));
  },

  patchPlan(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const fields = "accountId" in body || body.newAccount != null ? { ...body, accountId: txnAccount(model, body) } : body;
      model.plans = updatePlan(livePlans(model), id, fields, fail);
    }));
  },

  setAsidePlan(id, amount) {
    return Promise.resolve(mutate((model) => {
      model.plans = setAsidePlan(livePlans(model), id, amount, fail);
    }));
  },

  payPlan(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      const plans = livePlans(model);
      const { plan, txn } = planPayment(plans, id, body, fail);
      const [year, monthNumber] = txn.date.split("-").map(Number);
      const candidates = model.months.filter((month) => month.year === year && month.month === monthNumber);
      const month = candidates.find((row) => row.kind === "plan") || candidates[0];
      if (!month) fail("No hay un mes creado para esa fecha. Créalo primero en el panel completo.");
      const week = weekOf(asDate(txn.date), month.year, month.month) || 1;
      const txnId = nextId(model.txns);
      const sortOrder = Math.max(0, ...model.txns.filter((row) => row.monthId === month.id && row.week === week && row.section === txn.section).map((row) => row.sortOrder || 0)) + 1;
      model.txns.push({
        id: txnId,
        creationId: newCreationId(),
        monthId: month.id,
        week,
        section: txn.section,
        name: txn.name,
        date: txn.date,
        time: txn.time,
        mood: leerMood(txn.mood),
        amount: txn.amount,
        notes: txn.notes,
        paid: 1,
        method: null,
        sortOrder,
        accountId: txnAccount(model, "accountId" in body || body.newAccount != null ? body : { accountId: plan.accountId }),
        transferGroupId: null,
        transferLeg: null,
      });
      model.plans = markPlanPaid(plans, plan.id, txnId, txn.date);
    }));
  },

  deletePlan(id) {
    return Promise.resolve(mutateDestructive("plan", (model) => {
      model.plans = removePlan(livePlans(model), id, fail);
    }));
  },

  saveJournal(body = {}) {
    return Promise.resolve(mutate((model) => {
      model.journal = upsertJournal(model.journal, body, fail);
    }));
  },

  deleteJournal(date) {
    return Promise.resolve(mutateDestructive("journal", (model) => {
      model.journal = removeJournal(model.journal, date, fail);
    }));
  },
};

function livePlans(model) {
  return unlinkDeletedTxns(model.plans || [], model.txns.map((txn) => txn.id));
}
