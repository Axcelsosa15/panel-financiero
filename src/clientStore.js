import {requireBatchTxnEvidence,requireSinglePatchTxnEvidence} from "./batchTxnEvidence.js";
import { transferDeletionIds, txnDeletionIdentity, txnDeletionPlan, txnEditIdentity } from "./transferEvidence.js";
import { readSettingRows, settingListKey } from "./sync/settingsListsMerge.js";
import { retireAssistedRecord, linkAssistedTransfer, unlinkAssistedTransfer, invalidateAssistedTransferLinks } from "../server/assistedMetadata.js";
import { applyPartialLink, revokePartialLink, ensureActualIdentity, invalidatePartialTxnLinks } from "../server/partialPlanLinks.js";
import { DEBT_STRATEGIES } from "../server/debtStrategy.js";
import { applyAssistedBatch, linkAssistedExisting } from "../server/assistedPlanning.js";
import { recordReservation, resetReservation } from "../server/planReservations.js";
import { seedToModel, migrateModel, nextDebtSourceRow, isBlankHousehold, findDuplicates, renameUses } from "./clientModel.js";
import { createClientEntityApi } from "./clientEntityApi.js";
import { newTxnPlacement, editedTxnPlacement, positiveTransferAmount, editedTxnAmount } from "../server/txnWriteRules.js";
import { resetNoticeScope } from "./noticeStore.js";
import { bankDirectorySignature, saveBankDirectory } from "../server/bankDirectory.js";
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
import { initialData } from "../server/initial.js";
import { asDate, compute, isoDate, monthLabel, weekOf } from "../server/finance.js";
import { applyDuplicateReview, invalidateDeletedReviews, resolveExclusions } from "../server/reconciliationReviews.js";
import { normalizeImportModel } from "../server/importModel.js";
import { assertSubscriptionBookPreserved, SUBSCRIPTION_BOOK_KEY } from "../server/subscriptionBook.js";
import { applySubscriptionAction } from "../server/subscriptionActions.js";
import { subscriptionPlanId, previewSubscriptionPlan, applySubscriptionPlan } from "../server/subscriptionPlanBridge.js";
import { normalizePaycheck } from "../server/paycheckSettings.js";
import { normalizeRetos } from "../server/retosSettings.js";
import { normalizeTopes, assertTopesAccounts } from "../server/topesSettings.js";
import { normalizeReglas } from "../server/reglasSettings.js";
import { emptyLedgerFilter, forgetLedgerViewRefs, normalizeLedgerViews, normalizeLedgerViewUpdate } from "../server/ledgerViewsSettings.js";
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
  validatePlanGoal,
  upsertJournal,
} from "../server/plansJournal.js";
import {
  addRecurring,
  captureRecurring,
  confirmDraft,
  dropDraftsForMonth,
  proposeDrafts,
  removeRecurring,
  skipDraft,
  updateRecurring,
  reconcilePendingDrafts,
} from "../server/recurring.js";
import { createUndoHistory } from "../server/undoHistory.js";
import { mergeModels, sameValue } from "./sync/merge.js";
import { SALDOS, cerrarMeses, corregirMes } from "./patrimonioMensual.js";
import { normalizarHorarioCierre } from "../supabase/functions/ritmo-push/horarioCierre.js";
import { automaticPlanMonthTarget } from "./planMonths.js";
import { leerChoques, ponerValor, quitarChoque } from "./sync/choques.js";
import { normalizeOverdueApplied } from "./overdueApplied.js";
import {
  isEmpty,
  optionalUserAmount as parseOptionalAmount,
  optionalDate as parseOptionalDate,
  optionalText,
  optionalTime,
  parseNewTxnAccount,
} from "../server/fieldParsers.js";
import {
  HISTORY_KEY,
  DOWNLOAD_KEY,
  BACKUP_SNOOZE_KEY,
  clearHistoryKey,
  dayKey,
  listDailyCopies,
  readDailyCopy,
  recordDailyCopy,
} from "./backupHistory.js";
import {
  BORRAR_KEY,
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
  STORAGE_KEY,
  getStorage,
  clearBackup,
  isModelShape,
  readBackup,
  readBackupInfo,
  readModel,
  replaceStoredEntries,
  writeBackup,
  writeBackupInfo,
  writeModel,
} from "./storageSafety.js";
import { readStorageStatus, requestPersistentStorage } from "./persistentStorage.js";

// Existing public imports remain valid while internal model functions move.
export { seedToModel, migrateModel, nextDebtSourceRow, isBlankHousehold, findDuplicates };

function fail(message) {
  throw new Error(message);
}

/** Adaptadores locales: los parsers compartidos reciben el `fail` de este runtime. */
function optionalAmount(value, options) {
  return parseOptionalAmount(value, fail, options);
}

function optionalDate(value) {
  return parseOptionalDate(value, fail);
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

function clone(value) {
  return structuredClone(value);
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
  const generation = getHouseholdGeneration();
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
    // IndexedDB may fail after the old account has already signed out or a
    // different household was installed. Never resurrect that snapshot in
    // localStorage, even if the two households happen to have the same data.
    if (generation === getHouseholdGeneration() && texto === rawGuardado()) recordDailyCopy(model);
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
  model.accounts.push({ id, creationId: newCreationId(), ...input, sortOrder: Math.max(0, ...model.accounts.map((a) => a.sortOrder || 0)) + 1 });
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
let quotaRecovery = null;

/** La sincronización escucha cada guardado local para subirlo a la nube. */
export function setPersistListener(fn) {
  persistListener = typeof fn === "function" ? fn : null;
}

/** Optional reclaim of an explicitly recoverable derived copy, never user data. */
export function setQuotaRecovery(fn) {
  quotaRecovery = typeof fn === "function" ? fn : null;
}

function persist(model, { fromSync = false, replacing = false } = {}) {
  const saved = writeModel(model, { recoverQuota: !fromSync && !replacing ? quotaRecovery : null, returnRaw: true });
  // Pedir persistencia no puede tumbar un guardado: si falta la API o rechaza, se ignora.
  void requestPersistentStorage();
  try {
    // Un reemplazo entero (restaurar una copia, importar JSON, empezar de cero)
    // no pisa la copia automática de hoy: es lo único que conserva lo anotado
    // hoy si se hacen dos reemplazos seguidos (el respaldo tiene un solo hueco).
    if (replacing) {
      clearTimeout(copiaPendiente);
      copiaPendiente = null;
    } else if (hayCopiasDb()) programarCopiaDelDia();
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
    storedPlans: model.plans || [],
    cycleHistory: model.cycleHistory || [],
    recurring: model.recurring || [],
    recurringDrafts: model.recurringDrafts || [],
    // Viaja con el estado para que save() lo adopte sin una llamada extra.
    undo: undoHistory.info(),
    ...extra,
  };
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
function snapshotCurrent(label, generation = getHouseholdGeneration()) {
  const vigente = () => generation === getHouseholdGeneration();
  if (!vigente()) return "failed";
  let read;
  try {
    read = readModel();
  } catch {
    return "unreadable";
  }
  if (read.status === "vacio") return "empty";
  if (read.status !== "ok") return "unreadable";
  if (isBlankHousehold(read.raw) && readBackupInfo()) return "kept";
  const enLocal = () => (vigente() && writeBackup(read.raw, { label }) ? "saved" : "failed");
  if (!hayCopiasDb()) return enLocal();
  return guardarRespaldo(rawGuardado(), { label, vigente }).then((guardado) => (guardado ? "saved" : enLocal()));
}

/**
 * Respalda el hogar de ahora y solo entonces hace el reemplazo. Si no se pudo
 * respaldar, no reemplaza nada. Si algo cambió mientras se escribía el
 * respaldo, se respalda otra vez: ese cambio también tiene que estar.
 * @param {(resultado: string) => object} reemplazar
 */
function conRespaldo(label, reemplazar, generation = getHouseholdGeneration()) {
  exigirMismoHogar(generation);
  const antes = rawGuardado();
  const result = snapshotCurrent(label, generation);
  if (typeof result === "string") {
    exigirRespaldo(result);
    return reemplazar(result);
  }
  return result.then((guardado) => {
    exigirMismoHogar(generation);
    exigirRespaldo(guardado);
    return rawGuardado() === antes ? reemplazar(guardado) : conRespaldo(label, reemplazar, generation);
  });
}

function exigirMismoHogar(generation) {
  if (generation !== getHouseholdGeneration()) {
    fail("El hogar cambió mientras se preparaba la copia. No se restauró ni reemplazó nada. Vuelve a intentarlo desde el hogar actual.");
  }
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
// loadModel parses fresh bytes for each call; this private snapshot is
// disjoint from the model that mutate will load and edit.
const undoMemory = createUndoHistory(() => cerrarMeses(loadModel()));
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
    const written = persist(model);
    // No es un cambio de la persona: lo que podía deshacer, sigue ahí.
    if (undoExpectedRaw !== null) undoExpectedRaw = written;
    saveUndo();
  } catch {
    // Abrir nunca falla por esto.
  }
  return model;
}

function invalidateAssistedLinks(model,ids){
 model.plans=invalidatePartialTxnLinks(model.plans||[],ids);
 if(model.settings.assistedPlanning!=null)model.settings.assistedPlanning=invalidateAssistedTransferLinks(model.settings.assistedPlanning,ids);
}
function mutate(fn, { destructive = false } = {}) {
  invalidateStaleUndo();
  // Antes del cambio: el mes anterior se cierra con lo que había.
  const model = cerrarMeses(loadModel());
  const result = fn(model);
  const written = persist(model);
  // Un guardado que no es baja invalida la foto de deshacer de otra acción.
  if (!destructive) undoHistory.noteWrite();
  undoExpectedRaw = undoHistory.info() ? written : null;
  saveUndo();
  return result ?? statePayload(model);
}

/**
 * Como mutate(), pero deja foto para deshacer.
 * La foto se toma ANTES de tocar el modelo y una sola vez por acción del
 * usuario, así que «quitar 12 movimientos» se deshace de una.
 * @param {string} kind  tipo de baja, de UNDO_KINDS
 */
function mutateDestructive(kind, fn, n = 1) {
  invalidateStaleUndo();
  // La foto se toma antes de mutar, así que hay que registrar antes de saber si
  // la baja es válida. Si `fn` rechaza (p. ej. un id que ya no existe) se
  // revierte el registro: la barra no debe decir «Se quitó» de algo que sigue.
  const rollback = undoHistory.record(kind, n);
  try {
    return mutate(fn, { destructive: true });
  } catch (error) {
    rollback();
    throw error;
  }
}

/** Quién edita cada lista. Las que no están se cambian directo. */
const EDITORES = {
  txns: "patchTxn", debts: "patchDebt", budgetLines: "patchBudget", accounts: "patchAccount",
  categories: "patchCategory", savings: "patchSaving", plans: "patchPlan", manualPayments: "patchPayment",
  investments: "patchInvestment", investmentAccounts: "patchInvestmentAccount",
  investmentGoals: "patchInvestmentGoal", propEvals: "patchPropEval",
};

async function usarDescartado({ lista, fila, ruta, queda, descartado, viewCreationId }) {
  if (!lista && ruta.join(".") === "settings.bankDirectory") {
    const current = loadModel().settings.bankDirectory;
    if (bankDirectorySignature(current) !== bankDirectorySignature(queda)) fail("El mapa bancario cambió desde este aviso. Revisa las asignaciones actuales antes de resolverlo.");
    return clientApi.saveBankDirectory({expected:bankDirectorySignature(current),directory:descartado});
  }
  if (lista === "settings.reglas" || lista === "settings.topes") {
    const kind=lista.slice("settings.".length),key=ruta.length===1?ruta[0]:null;
    if(!key)fail("La identidad del ajuste no está confirmada.");
    const rows=readSettingRows(kind,loadModel().settings[kind]);
    const index=rows.findIndex(row=>settingListKey(kind,row)===key);
    const current=rows[index]??null;
    if(!sameValue(current,queda??null))fail("Ese ajuste cambió desde este aviso. Revísalo antes de resolverlo.");
    const alternate=descartado==null?null:readSettingRows(kind,[descartado])[0];
    if(alternate&&settingListKey(kind,alternate)!==key)fail("La identidad del ajuste cambió.");
    const next=rows.slice();
    if(index>=0){if(alternate)next[index]=alternate;else next.splice(index,1);}
    else if(alternate)next.push(alternate);
    return clientApi.patchSettings({[kind]:next.length?next:null});
  }
  if (lista === "settings.ledgerViews") {
    const views = normalizeLedgerViews(loadModel().settings.ledgerViews, fail) || [];
    const index = views.findIndex(view=>viewCreationId?view.creationId===viewCreationId:view.id===fila);
    if (index < 0) fail(viewCreationId?"La identidad de la vista cambió o ya no existe. Revisa la vista actual.":"Eso ya no existe en tu panel. Puedes cerrar el aviso.");
    const pathValid = (ruta.length===1 && (ruta[0]==="name" || ruta[0]==="filter"))
      || (ruta.length===2 && ruta[0]==="filter" && (Object.hasOwn(emptyLedgerFilter(),ruta[1]) || ruta[1]==="methodLiteral"));
    if (!pathValid) fail("La vista cambió de forma. Revisa el aviso.");
    const current = views[index];
    const field = ruta.reduce((row,key)=>row?.[key],current);
    if (!sameValue(field??null,queda??null)) fail("La vista cambió desde este aviso. Revisa sus filtros actuales antes de resolverlo.");
    const updated = clone(current);
    if (!ponerValor(updated,ruta,descartado)) fail("La vista cambió de forma. Revisa el aviso.");
    // Never fall through to a raw write: the entire settings list must pass
    // the normal validator, including names, ranges and method references.
    return clientApi.patchSettings({ledgerViews:views.map((row,i)=>i===index?updated:row)});
  }
  const enSitio = (model) => {
    const destino = lista ? model[lista]?.find((row) => row.id === fila) : model;
    return destino || fail("Eso ya no existe en tu panel. Puedes cerrar el aviso.");
  };
  // Se prepara el campo entero, por si lo que chocó está dentro (un tope, una cuota).
  const copia = clone(enSitio(loadModel()));
  const valor = (raiz) => ruta.reduce((nodo, paso) => nodo?.[paso], raiz);
  // Si el dato cambió después del aviso, «Usar lo descartado» pisaría lo nuevo
  // sin decirlo (AUD-056): igual que con las vistas y el mapa bancario, no se aplica.
  // Un campo vacío que la app agrega al guardar (p. ej. `cuentaId: null`) no es un cambio.
  const sinVacios = (v) => Array.isArray(v) ? v.map(sinVacios) : v && typeof v === "object"
    ? Object.fromEntries(Object.entries(v).filter(([, x]) => x != null).map(([k, x]) => [k, sinVacios(x)])) : v;
  // Una fila entera (cierre del día) se compara en los campos que el aviso guardó.
  const actual = valor(copia);
  const vigente = !ruta.length && queda && typeof queda === "object" && !Array.isArray(queda)
    ? Object.fromEntries(Object.keys(queda).map((k) => [k, actual?.[k]])) : actual;
  if (!sameValue(sinVacios(vigente ?? null), sinVacios(queda ?? null))) fail("Ese dato cambió desde este aviso. Revísalo antes de resolverlo.");
  // AUD106: el aviso guarda los dos números, no la evidencia atómica que
  // acompaña al descartado. patchDebt(overdueMonths) borraría las marcas
  // vigentes. No confundir resolver ese aviso con una edición manual de
  // meses hecha explícitamente en Pasivos.
  if (lista === "debts" && ruta.length === 1 && ruta[0] === "overdueMonths"
      && normalizeOverdueApplied(copia.overdueApplied)?.length) {
    fail("Revisa los meses en Pasivos; se conservaron ambas versiones.");
  }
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
  persist(model, { replacing: true });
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

const entityApi = createClientEntityApi({ mutate, mutateDestructive, nextId, nextDebtSourceRow, renameUses, fail, requireInvestmentAccount, newCreationId });

/** Cambia un movimiento dentro de una mutación (una o en lote). */
function aplicarPatchTxn(model, id, body) {
  const txn = model.txns.find((row) => row.id === Number(id));
  if (!txn) fail("No encontré ese movimiento");
  const month = model.months.find((row) => row.id === txn.monthId);
  const selection = txnEditIdentity(model.txns,txn,fail);
  if (selection.grouped) {
    if (body.newAccount != null) fail("No puedes cambiar la cuenta de una transferencia por separado");
    if (body.mood != null && body.mood !== "") fail("Una transferencia no lleva emoción");
    const legs = model.txns.filter(row=>selection.ids.includes(row.id));
    if ("amount" in body) {
      const amount = positiveTransferAmount(body.amount, fail);
      for (const leg of legs) leg.amount = amount;
    }
    if ("date" in body || "week" in body || "notes" in body || "time" in body) {
      const { date, week } = editedTxnPlacement(body, txn, month, fail);
      for (const leg of legs) {
        leg.week = week;
        if ("date" in body) leg.date = date;
        if ("time" in body) leg.time = optionalTime(body.time, fail);
        if ("notes" in body) leg.notes = optionalText(body.notes);
      }
    }
    return;
  }
  const { date, week } = editedTxnPlacement(body, txn, month, fail);
  const amount = editedTxnAmount(body, txn.amount, fail);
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
}

/** The deletion plan was resolved against the unchanged book. Preserve
 * reconciliation event order, then invalidate links and filter the ledger
 * once for the same exact IDs (also for the single-movement operation). */
function aplicarDeleteTxns(model, selections) {
  if (!selections.length) return;
  const removed=new Set(),skipped=new Set();
  for(const {txn,grouped,ids} of selections){
    if(!grouped){
      invalidateDeletedReviews(model,ids);
      skipped.add(txn.id);
    }
    for(const id of ids)removed.add(id);
  }
  invalidateAssistedLinks(model,[...removed]);
  model.txns=model.txns.filter(row=>!removed.has(row.id));
  // The ordinary deletion skips its recurring occurrence; transfer groups
  // retain the previous distinction and never infer a recurring relationship.
  for(const draft of model.recurringDrafts||[])if(skipped.has(draft.txnId)){
    draft.txnId=null;draft.status="skipped";
  }
  // Direct plan links are unlinked against the final surviving exact IDs.
  model.plans=livePlans(model);
}

export const clientApi = {
  isClientStore: true,

  exportModel() {
    // loadModel owns a fresh parse (or a new empty seed), never a shared
    // object. Exporting it needs no second full-household clone.
    return loadModel();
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
    const written = persist(model, { fromSync: true });
    if (foto) {
      undoMemory.restore(foto);
      undoExpectedRaw = written;
      saveUndo();
    }
    return statePayload(model);
  },

  /**
   * Al cerrar sesión: saca de este aparato el hogar de la persona que sale y
   * deja uno vacío para la siguiente. Devuelve lo que había para guardarlo aparte.
   * @param {{beforeClear?: (entry: {model: object|null, backup: object|null}) => void}} [options]
   */
  takeOutForSignOut({ beforeClear } = {}) {
    const read = readModel();
    if (read.status === "corrupto") fail("No pude leer el hogar de este aparato. No se cambió nada: descarga la copia dañada antes de salir.");
    const model = read.status === "ok" ? read.raw : null;
    const store = getStorage();
    const entries = [];
    let backup = null;
    try {
      if (!store) throw new Error("sin almacen");
      const modelText = store.getItem(STORAGE_KEY);
      if (model ? !sameValue(JSON.parse(modelText), model) : modelText != null && modelText !== "") throw new Error("hogar cambió");
      const original = store.getItem(BACKUP_KEY);
      if (original !== null) {
        const entry = JSON.parse(original);
        if (typeof entry?.db === "string" && entry.db) backup = { savedAt:entry.savedAt || "",label:entry.label || "",db:entry.db };
        else if (isModelShape(entry?.model)) backup = { savedAt:entry.savedAt || "",label:entry.label || "",model:entry.model };
        else throw new Error("respaldo ilegible");
      }
      entries.push({key:STORAGE_KEY,before:modelText,after:JSON.stringify(seedToModel(initialData()))});
      entries.push({key:BACKUP_KEY,before:original,after:null});
      for (const key of [HISTORY_KEY, DOWNLOAD_KEY, BACKUP_SNOOZE_KEY]) {
        entries.push({key,before:store.getItem(key),after:null});
      }
      if (hayCopiasDb()) entries.push({key:BORRAR_KEY,before:store.getItem(BORRAR_KEY),after:"1"});
    } catch {
      fail("No pude leer todos los datos de este aparato. No se cerró la sesión: revisa el respaldo antes de salir.");
    }
    // The caller must preserve anything not safely synchronized before the
    // only live copy is cleared. A failed stash leaves model and backup intact.
    beforeClear?.({ model, backup });
    replaceStoredEntries(store, entries);
    undoHistory.clear();
    markHouseholdReplacement();
    resetNoticeScope();
    borrarCopiasDelDia();
    return { model, backup };
  },

  /** Devuelve el respaldo de una persona cuando vuelve a entrar en este aparato. */
  restoreBackupEntry(entry) {
    if (entry?.db) {
      if (!writeBackupInfo(entry)) return false;
      const restored = readBackupInfo();
      return restored?.db === entry.db && restored.savedAt === (entry.savedAt || "") && restored.label === (entry.label || "");
    }
    if (!entry?.model) return false;
    const written = writeBackup(entry.model, { label: entry.label || "" });
    const restored = written && readBackup();
    return Boolean(restored && sameValue(written, restored));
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
    // Refuse a stale backup that omits new subscription history. Validate
    // before taking a backup or replacing the current household.
    const preserveSubscriptions=()=>{
      const current=readModel();
      if(current.status==="corrupto")exigirRespaldo("unreadable");
      // Unlike loadModel(), this does not create a seed, take a daily
      // snapshot or trigger a persistence event on an empty browser.
      if(current.status==="ok")assertSubscriptionBookPreserved(current.raw.settings,model.settings);
    };
    preserveSubscriptions();
    return Promise.resolve(conRespaldo("antes de importar JSON", () => {
      preserveSubscriptions();
      return reemplazarHogar(model);
    }));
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

  /** Comprueba la copia en memoria, sin reemplazar el hogar ni escribir otra copia. */
  async inspectBackup(id = null) {
    const generation = getHouseholdGeneration();
    const ficha = id ? (await this.listBackupCopies()).find(copy => (copy.id || copy.day) === id) : readBackupInfo();
    if (!ficha) fail("No hay respaldo que probar");
    const original = id ? null : getStorage()?.getItem(BACKUP_KEY);
    let raw;
    if (id) {
      const guardada = hayCopiasDb() ? await leerCopiaDelDia(id).catch(() => null) : null;
      raw = isModelShape(guardada) ? guardada : readDailyCopy(id)?.model;
      const ahora = (await this.listBackupCopies()).find(copy => (copy.id || copy.day) === id);
      if (!ahora || ahora.savedAt !== ficha.savedAt) fail("La copia cambió; vuelve a probarla.");
    } else {
      raw = ficha.db ? await leerRespaldo(ficha.db).catch(() => null) : readBackup()?.model;
      if (original !== getStorage()?.getItem(BACKUP_KEY)) fail("El respaldo cambió; vuelve a probarlo.");
    }
    exigirMismoHogar(generation);
    // A malformed array would be replaced with [] by migration. Don't call
    // that a verified copy even though an older restoration could accept it.
    if (!isModelShape(raw) || !Array.isArray(raw.txns) || !Array.isArray(raw.accounts)) fail("Ese respaldo no se puede leer completo.");
    const model = migrateModel(clone(raw));
    compute(model, new Date()); // Exercise the same calculation as restore, on memory only.
    return { savedAt: ficha.savedAt, txnCount: model.txns.length, accountCount: model.accounts.length };
  },

  /**
   * Restaura una copia del historial. Antes deja el hogar actual en el
   * respaldo de deshacer, para poder volver si la copia no era la que se quería.
   */
  restoreBackupCopy(id) {
    const generation = getHouseholdGeneration();
    const restaurar = (guardada) => {
      exigirMismoHogar(generation);
      const model = isModelShape(guardada) ? guardada : readDailyCopy(id)?.model;
      if (!model) fail("No hay esa copia");
      return conRespaldo("antes de restaurar una copia", () => reemplazarHogar(migrateModel(clone(model))), generation);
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
    const generation = getHouseholdGeneration();
    const guardado = getStorage()?.getItem(BACKUP_KEY);
    const info = readBackupInfo();
    if (!info) fail("No hay respaldo que restaurar");
    const restaurar = (previo) => {
      exigirMismoHogar(generation);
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
      }, generation);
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
    if ("subscriptionsV1" in body) fail("Usa las acciones de Suscripciones para guardar los cambios");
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
        if (!DEBT_STRATEGIES.includes(body.strategy)) fail("Estrategia no válida");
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
      if ("ledgerViews" in body) {
        const ledgerViews = normalizeLedgerViewUpdate(body.ledgerViews,model.settings.ledgerViews,fail);
        if (ledgerViews) model.settings.ledgerViews = ledgerViews;
        else delete model.settings.ledgerViews;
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

  ...entityApi.catalog,

  createMonth(body = {}) {
    return Promise.resolve(mutate((model) => {
      const year = Number(body.year);
      const month = Number(body.month);
      const kind = body.kind === "history" ? "history" : "plan";
      if (!Number.isInteger(year) || year < 2000 || year > 2100) fail("Año no válido");
      if (!Number.isInteger(month) || month < 1 || month > 12) fail("Mes no válido");
      const label = kind === "history" ? `Hist ${monthLabel(year, month)}` : monthLabel(year, month);
      if (model.months.some((row) => row.label === label || (row.year === year && row.month === month))) fail("Ese mes ya existe");
      const sortOrder = year * 100 + month + (kind === "history" ? 100000 : 0);
      const created = { id: nextId(model.months), label, year, month, kind, sortOrder };
      model.months.push(created);
      proposeDrafts(model, created.id, fail);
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
    proposeDrafts(next, next.months[next.months.length - 1].id, fail);
    // Verificar escrito antes de exponer el mes. No invalida el deshacer
    // de una edición anterior, al igual que el cierre al abrir.
    const written = persist(next);
    if (undoExpectedRaw !== null) undoExpectedRaw = written;
    saveUndo();
    return statePayload(next);
  },

  deleteMonth(id) {
    return Promise.resolve(mutateDestructive("month", (model) => {
      const monthId = Number(id);
      const deleted = model.months.find(row => row.id === monthId);
      if (!deleted) fail("No encontré ese mes");
      const hoy = dayKey(new Date()).slice(0, 7);
      if (deleted?.kind === "plan" && hoy === `${deleted.year}-${String(deleted.month).padStart(2, "0")}`) {
        model.settings.automaticPlanMonth = hoy; // respetar la baja explícita
      }
      const ids=model.txns.filter(t=>t.monthId===monthId).map(t=>t.id);
      invalidateDeletedReviews(model,ids);invalidateAssistedLinks(model,ids);
      { const vistas = forgetLedgerViewRefs(model.settings.ledgerViews, { monthId }); if (vistas.changed) model.settings.ledgerViews = vistas.views; }
      model.txns = model.txns.filter((txn) => txn.monthId !== monthId);
      model.plans = livePlans(model);
      dropDraftsForMonth(model, monthId);
      model.months = model.months.filter((month) => month.id !== monthId);
      // Borrar el mes elegido vuelve a AUTO: si no, el panel queda sin mes
      // activo y el respaldo descargado ya no se puede importar.
      if (deleted?.kind === "plan" && model.settings.monthChoice === deleted.label) model.settings.monthChoice = "AUTO";
    }));
  },

  ...entityApi.assets,

  createTransfer(body = {}) {
    return Promise.resolve(mutate((model) => {
      const fromAccountId = requireAccount(model, body.fromAccountId);
      const toAccountId = requireAccount(model, body.toAccountId);
      if (fromAccountId == null || toAccountId == null) fail("Elige cuenta de origen y destino");
      if (fromAccountId === toAccountId) fail("Origen y destino tienen que ser distintas");
      const amount = positiveTransferAmount(body.amount, fail);
      const monthId = Number(body.monthId);
      const month = model.months.find((row) => row.id === monthId);
      const { date, week, time } = newTxnPlacement(body, month, fail, { transfer: true });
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
      const ids=transferDeletionIds(model.txns,{groupId},fail);
      if (!ids.length) fail("No encontré esa transferencia");
      invalidateAssistedLinks(model,ids);
      model.txns = model.txns.filter(txn=>!ids.includes(txn.id));
      model.plans = livePlans(model);
    }));
  },

  createTxn(body = {}) {
    return Promise.resolve(mutate((model) => {
      const monthId = Number(body.monthId);
      const section = body.section;
      const month = model.months.find((row) => row.id === monthId);
      const { date, week, time } = newTxnPlacement(body, month, fail);
      const sortOrder = Math.max(0, ...model.txns.filter((txn) => txn.monthId === monthId && txn.week === week && txn.section === section).map((txn) => txn.sortOrder || 0)) + 1;
      // The numeric ID is a local reference. Two devices at the same clock
      // tick can create that ID independently, even with identical fields.
      const creationId = newCreationId();
      const txn = {
        id: nextId(model.txns),
        creationId,
        monthId,
        week,
        section,
        name: optionalText(body.name),
        date,
        time,
        mood: optionalMood(body.mood, fail),
        amount: optionalAmount(body.amount),
        notes: optionalText(body.notes),
        paid: body.paid ? 1 : null,
        method: optionalText(body.method),
        sortOrder,
        accountId: txnAccount(model, body),
        transferGroupId: null,
        transferLeg: null,
      };
      const recurrence = captureRecurring(model.recurring, model.recurringDrafts, body.repeatMode, txn, fail);
      model.txns.push(txn);
      if (recurrence) Object.assign(model, recurrence);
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

  patchTxn(id, body = {}, expected) {
    return Promise.resolve(mutate((model) => {
      requireSinglePatchTxnEvidence(model.txns,Number(id),body,expected,fail,model.settings,model);
      aplicarPatchTxn(model, id, body);
    }));
  },

  /**
   * PF-AUDIT-104: el mismo cambio en varios movimientos, todo o nada. Si una
   * fila falla (ya no existe, dato inválido), no se guarda ninguna.
   */
  patchTxns(ids = [], body = {}, expected) {
    return Promise.resolve(mutate((model) => {
      requireBatchTxnEvidence(model.txns,[...new Set(ids.map(Number))],expected,fail,model.settings,model);
      for (const id of new Set(ids.map(Number))) aplicarPatchTxn(model, id, body);
    }));
  },

  deleteTxn(id, expected) {
    return Promise.resolve(mutateDestructive("txn", (model) => {
      requireBatchTxnEvidence(model.txns,[Number(id)],expected,fail,model.settings,model);
      const txn=model.txns.find(row=>row.id===Number(id));
      if (!txn) fail("No encontré ese movimiento");
      aplicarDeleteTxns(model,[txnDeletionIdentity(model.txns,txn,fail)]);
    }));
  },

  /**
   * PF-AUDIT-104: quitar varios movimientos de una vez, todo o nada, en un
   * solo Deshacer. Si uno ya no existe, no se quita ninguno y el aviso lo dice.
   * Las dos patas de una transferencia cuentan como una.
   */
  deleteTxns(ids = [], expected) {
    // La barra de Deshacer cuenta cada baja («Se quitaron 3 movimientos»); una
    // transferencia entera cuenta como una, como al quitarla sola.
    const actuales = loadModel().txns;
    const bajas = new Set([...new Set(ids.map(Number))].map((id) => actuales.find((row) => row.id === id)).filter(Boolean)
      .map((txn) => txn.transferGroupId != null ? `t${txn.transferGroupId}` : `m${txn.id}`)).size;
    return Promise.resolve(mutateDestructive("txn", (model) => {
      const pedidos = [...new Set(ids.map(Number))];
      requireBatchTxnEvidence(model.txns,pedidos,expected,fail,model.settings,model);
      const faltan = pedidos.filter((id) => !model.txns.some((row) => row.id === id));
      if (faltan.length) fail(faltan.length === 1 ? "No encontré uno de los movimientos elegidos; no se quitó ninguno" : `No encontré ${faltan.length} de los movimientos elegidos; no se quitó ninguno`);
      const rows=pedidos.map(id=>model.txns.find(row=>row.id===id));
      const plan=txnDeletionPlan(model.txns,rows,fail);
      aplicarDeleteTxns(model,plan);
    }, Math.max(1, bajas)));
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
      if (!model.manualPayments.some((payment) => payment.id === Number(id))) fail("No encontré ese pago");
      model.manualPayments = model.manualPayments.filter((payment) => payment.id !== Number(id));
    }));
  },
  // --- Modo simple: gastos planeados y cierre del día (reglas en plansJournal.js) ---
  createPlan(body = {}) {
    return Promise.resolve(mutate((model) => {
      validatePlanGoal(model,body,fail);
      const accountId = txnAccount(model, body);
      model.plans = addPlan(livePlans(model), { ...body, accountId }, fail);
      // Only the newly submitted plan receives a new stable operation identity.
      model.plans[model.plans.length - 1].creationId = newCreationId();
    }));
  },

  createAssistedPlans(entries, generation = getHouseholdGeneration(), reviewedProof = "", templates = []) {
    exigirMismoHogar(generation);
    return Promise.resolve(mutate((model) => {
      model.plans=applyAssistedBatch(model,entries,reviewedProof,message=>{fail(message);throw new Error(message);},templates);
    }));
  },

  linkAssistedExisting(planId, txnId, generation = getHouseholdGeneration()) {
    exigirMismoHogar(generation);
    return Promise.resolve(mutate((model) => {
      const selected=model.txns.filter(row=>String(row.id)===String(txnId));
      if(selected.length!==1)fail("Identidad del movimiento no válida");
      const now=new Date(),today=String(now.getFullYear()).padStart(4,"0")+"-"+String(now.getMonth()+1).padStart(2,"0")+"-"+String(now.getDate()).padStart(2,"0");
      if(typeof selected[0].date!=="string"|| selected[0].date>today)fail("El movimiento todavía tiene fecha futura");
      const reviewed=resolveExclusions(model);
      if(reviewed.excludedIds.has(selected[0].id))fail("El movimiento está excluido en Conciliación");
      model.plans = linkAssistedExisting(livePlans(model), model.txns, planId, txnId, message=>{fail(message);throw new Error(message);});
    }));
  },

  linkAssistedPartial(request,generation=getHouseholdGeneration()) {
    exigirMismoHogar(generation);
    return Promise.resolve(mutate(model=>{
      const now=new Date(),today=String(now.getFullYear()).padStart(4,"0")+"-"+String(now.getMonth()+1).padStart(2,"0")+"-"+String(now.getDate()).padStart(2,"0");
      model.txns=ensureActualIdentity(model.txns,[request?.txnId],newCreationId,message=>{fail(message);throw new Error(message);});
      const reviewed=resolveExclusions(model);
      if(reviewed.excludedIds.has(request?.txnId))fail("El movimiento está excluido en Conciliación");
      model.plans=applyPartialLink({...model,txns:reviewed.effectiveTxns},request,today,newCreationId,message=>{fail(message);throw new Error(message);});
    }));
  },

  unlinkAssistedPartial(planId,operation,expectedTxnId,generation=getHouseholdGeneration()) {
    exigirMismoHogar(generation);
    return Promise.resolve(mutate(model=>{model.plans=revokePartialLink(livePlans(model),planId,operation,expectedTxnId,message=>{fail(message);throw new Error(message);});}));
  },

  retireAssistedRecord(kind,id,generation=getHouseholdGeneration()) {
    exigirMismoHogar(generation);
    return Promise.resolve(mutate(model=>{model.settings.assistedPlanning=retireAssistedRecord(model.settings.assistedPlanning,kind,id,message=>{fail(message);throw new Error(message);});}));
  },
  linkAssistedTransfer(request,generation=getHouseholdGeneration()) {
    exigirMismoHogar(generation);
    return Promise.resolve(mutate(model=>{
      const now=new Date(),today=String(now.getFullYear()).padStart(4,"0")+"-"+String(now.getMonth()+1).padStart(2,"0")+"-"+String(now.getDate()).padStart(2,"0");
      model.txns=ensureActualIdentity(model.txns,[request?.outId,request?.inId],newCreationId,message=>{fail(message);throw new Error(message);});
      model.settings.assistedPlanning=linkAssistedTransfer({...model,txns:resolveExclusions(model).effectiveTxns},request,today,newCreationId,message=>{fail(message);throw new Error(message);});
    }));
  },
  unlinkAssistedTransfer(id,operation,outId,inId,generation=getHouseholdGeneration()) {
    exigirMismoHogar(generation);
    return Promise.resolve(mutate(model=>{model.settings.assistedPlanning=unlinkAssistedTransfer(model.settings.assistedPlanning,id,operation,outId,inId,message=>{fail(message);throw new Error(message);});}));
  },

  patchPlan(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      validatePlanGoal(model,body,fail);
      const fields = "accountId" in body || body.newAccount != null ? { ...body, accountId: txnAccount(model, body) } : body;
      const plans = livePlans(model);
      model.plans = updatePlan(plans, id, fields, fail, Object.hasOwn(fields,"expectedProjectedAmount")?{txns:resolveExclusions(model).effectiveTxns,today:dayKey(new Date())}:undefined);
      if ("saved" in fields) {
        const index = model.plans.findIndex(row => row.id === Number(id));
        model.plans[index] = resetReservation(plans[index], model.plans[index], newCreationId(), fail);
      }
    }));
  },

  setAsidePlan(id, amount) {
    return Promise.resolve(mutate((model) => {
      const plans = livePlans(model);
      model.plans = setAsidePlan(plans, id, amount, fail);
      const index = model.plans.findIndex(row => row.id === Number(id));
      model.plans[index] = recordReservation(plans[index], model.plans[index], newCreationId(), fail);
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

  storageStatus() {
    return readStorageStatus();
  },

  requestPersistentStorage() {
    return requestPersistentStorage();
  },

  changeSubscription(body = {}, generation = getHouseholdGeneration()) {
    if (generation !== getHouseholdGeneration()) fail("El hogar cambió. No se guardaron los cambios de Suscripciones.");
    // Metadata-only: no automatic month closing and no financial row writes.
    invalidateStaleUndo();
    const model = loadModel();
    const result = applySubscriptionAction(model, body, isoDate(new Date()));
    if (!result.changed) return Promise.resolve(statePayload(model));
    model.settings[SUBSCRIPTION_BOOK_KEY] = result.book;
    const written = persist(model);
    undoHistory.noteWrite();
    undoExpectedRaw = undoHistory.info() ? written : null;
    saveUndo();
    return Promise.resolve(statePayload(model));
  },

  async previewSubscriptionPlan(body = {}, generation = getHouseholdGeneration()) {
    const derived = await subscriptionPlanId(body.contractId, body.cycle);
    if (generation !== getHouseholdGeneration()) fail("El hogar cambió. No se preparó el previsto.");
    return previewSubscriptionPlan(loadModel(), body, isoDate(new Date()), derived);
  },

  async createSubscriptionPlan(body = {}, generation = getHouseholdGeneration()) {
    const derived = await subscriptionPlanId(body.contractId, body.cycle);
    if (generation !== getHouseholdGeneration()) fail("El hogar cambió. No se guardó el previsto.");
    invalidateStaleUndo();
    const model = loadModel();
    const result = applySubscriptionPlan(model, body, isoDate(new Date()), derived);
    if (!result.changed) return statePayload(model);
    model.plans = result.plans;
    const written = persist(model);
    undoHistory.noteWrite();
    undoExpectedRaw = undoHistory.info() ? written : null;
    saveUndo();
    return statePayload(model);
  },

  createRecurring(body = {}) {
    return Promise.resolve(mutate((model) => {
      const accountId = "accountId" in body || body.newAccount != null ? txnAccount(model, body) : (body.accountId ?? null);
      model.recurring = addRecurring(model.recurring || [], { ...body, accountId }, fail);
    }));
  },

  patchRecurring(id, body = {}) {
    return Promise.resolve(mutate((model) => {
      model.recurring = updateRecurring(model.recurring || [], id, body, fail);
      reconcilePendingDrafts(model, id);
    }));
  },

  deleteRecurring(id) {
    return Promise.resolve(mutateDestructive("recurring", (model) => {
      model.recurring = removeRecurring(model.recurring || [], id, fail);
      model.recurringDrafts = (model.recurringDrafts || []).filter((draft) => Number(draft.recurringId) !== Number(id));
    }));
  },

  proposeRecurringDrafts(body = {}) {
    invalidateStaleUndo();
    const model = loadModel();
    const created = proposeDrafts(model, Number(body.monthId), fail);
    if (!created) return Promise.resolve(statePayload(model));
    const written = persist(model);
    undoHistory.noteWrite();
    undoExpectedRaw = undoHistory.info() ? written : null;
    saveUndo();
    return Promise.resolve(statePayload(model));
  },

  confirmRecurringDraft(id) {
    return Promise.resolve(mutate((model) => {
      const txn = confirmDraft(model, id, fail);
      txn.creationId ??= newCreationId();
    }));
  },

  skipRecurringDraft(id) {
    return Promise.resolve(mutate((model) => {
      skipDraft(model, id, fail);
    }));
  },
};

function livePlans(model) {
  return unlinkDeletedTxns(model.plans || [], model.txns.map((txn) => txn.id));
}
