import {requireBatchTxnEvidence,requireSinglePatchTxnEvidence} from "../src/batchTxnEvidence.js";
import { transferDeletionIds, txnDeletionIdentity, txnDeletionPlan, txnEditIdentity } from "../src/transferEvidence.js";
import { assertAccountKindChange } from "./accountKindChange.js";
import { localApiGuard } from "./localApiGuard.js";
import { retireAssistedRecord, linkAssistedTransfer, unlinkAssistedTransfer, invalidateAssistedTransferLinks, assistedRecordsUsingAccount } from "./assistedMetadata.js";
import { applyPartialLink, revokePartialLink, ensureActualIdentity, invalidatePartialTxnLinks } from "./partialPlanLinks.js";
import { applyAssistedBatch, linkAssistedExisting, plannerId } from "./assistedPlanning.js";
import { DEBT_STRATEGIES } from "./debtStrategy.js";
import { renameLedgerViewMethod } from "./ledgerViewsSettings.js";
import { applyGoalContribution, normalizeGoalPaused } from "./goalProgress.js";
import { newTxnPlacement, editedTxnPlacement, positiveTransferAmount, editedTxnAmount } from "./txnWriteRules.js";
import { saveBankDirectory, unlinkBankDirectoryAccount } from "./bankDirectory.js";
import { parseDebtAccountLink } from "./debtAccountLink.js";
import { stampBalanceAnchor } from "../src/debtBalanceAnchor.js";
import { normalizeOverdueApplied } from "../src/overdueApplied.js";
import { assertSuggestedBalance } from "../src/deudasStats.js";
import { applyBatchMethod } from "../src/batchMethod.js";
import { budgetRenameCascades } from "../src/clientEntityApi.js";
import { validatePlan } from "./installments.js";
import { applyInstallmentChange } from "./installmentChanges.js";
import { mismoNombre, duplicateCategoryRenameMessage } from "./nombreCategoria.js";
import { applyDuplicateReview, invalidateDeletedReviews, reconciliationStorage, resolveExclusions } from "./reconciliationReviews.js";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openDb, databasePath, loadModel, replaceModel, tx, writePlans, writeJournal, writeRecurring, writeRecurringDrafts, readGoalMetadata, HOUSEHOLD_ID } from "./db.js";
import { captureDailyDbBackup, listDailyDbBackups, readDailyDbBackup, defaultBackupsDir } from "./dbBackups.js";
import { exportJsonName, withFormatVersion } from "../src/backupHistory.js";
import {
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
} from "./plansJournal.js";
import {
  addRecurring,
  captureRecurring,
  confirmDraft,
  proposeDrafts,
  removeRecurring,
  skipDraft,
  updateRecurring,
  reconcilePendingDrafts,
} from "./recurring.js";
import { asDate, compute, isoDate, monthLabel, optionalBudgetWeek, weekOf } from "./finance.js";
import { buildWorkbook } from "./export.js";
import { normalizeImportModel } from "./importModel.js";
import { applySubscriptionAction } from "./subscriptionActions.js";
import { subscriptionPlanId, previewSubscriptionPlan, applySubscriptionPlan } from "./subscriptionPlanBridge.js";
import { createUndoHistory } from "./undoHistory.js";
import { assertApr, findDuplicateBudgetLine, budgetDuplicateMessage, goalsOfDeletedAccountMessage } from "./validation.js";
import { normalizePaycheck } from "./paycheckSettings.js";
import { leerMood, optionalMood } from "./txnMood.js";
import { normalizeRetos, leerRetos, renameRetoCategory } from "./retosSettings.js";
import { leerTopes, normalizeTopes, renameTopes, assertTopesAccounts, topesLinkedToAccount, pruneTopesOfDeletedLine } from "./topesSettings.js";
import { leerReglas, normalizeReglas, renameReglas } from "./reglasSettings.js";
import { forgetLedgerViewRefs, normalizeLedgerViewUpdate } from "./ledgerViewsSettings.js";
import { DELETED_DEBT_PAYMENTS_KEY, withDeletedDebtPayments } from "./deletedDebtPayments.js";
import { DEBT_PAYMENT_SECTIONS, accountsById, countsTowardDebtPaid, debtPaymentView } from "./ledgerRules.js";
import {
  ACCOUNT_KINDS,
  ASSET_CLASSES,
  BUDGET_GROUPS,
  GROUPS,
  PROP_STATUSES,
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
} from "./fieldParsers.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dbPath = databasePath();
const db = openDb(dbPath);
const app = express();

function snapshotDb() {
  try {
    captureDailyDbBackup(db, { dbPath });
  } catch (error) {
    console.error("No se pudo hacer la copia diaria de la base:", error);
  }
}
app.use(localApiGuard());
app.use(express.json({ limit: "2mb" }));

/** @returns {never} */
function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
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

/**
 * Deshacer de la última acción destructiva (memoria del proceso, profundidad 1).
 * Se pierde al reiniciar: para lo irreversible está data/backups.
 */
const undoHistory = createUndoHistory(() => loadModel(db));

/**
 * El cliente manda el mismo X-Undo-Group en todas las peticiones de una misma
 * acción, así que «quitar 12 movimientos» son 12 DELETE pero una sola foto.
 */
app.use((req, res, next) => {
  res.on("finish", () => {
    if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return;
    if (!req.path.startsWith("/api/") || res.statusCode >= 400) return;
    snapshotDb();
  });
  next();
});

app.use((req, res, next) => {
  const group = req.get("X-Undo-Group");
  undoHistory.begin(group || null);
  pendingUndoRollback = null;
  // Un guardado que no es baja (anotar, editar) invalida la foto de deshacer
  // de otra acción: restaurarla borraría lo que se guardó después.
  if (req.method !== "GET" && req.path.startsWith("/api/") && !req.path.startsWith("/api/undo")) {
    res.on("finish", () => {
      if (res.statusCode < 400 && !recordedThisRequest.has(req)) undoHistory.noteWrite();
    });
  }
  next();
});

/** Registra una baja ANTES de ejecutarla, para que la foto sea del estado previo. */
/**
 * Registra una baja para poder deshacerla. Va DESPUÉS de los guardias de la
 * ruta (el 404), porque la foto tiene que ser del estado previo a la baja y no
 * queremos ofrecer «Deshacer» de algo que no pasó. Si aun así la ruta revienta
 * más adelante (error de base de datos), el manejador de errores revierte el
 * registro con `rollbackUndo`.
 */
let pendingUndoRollback = null;
/** Peticiones que registraron una baja: esas no invalidan su propia foto. */
const recordedThisRequest = new WeakSet();
let currentRequest = null;
app.use((req, _res, next) => {
  currentRequest = req;
  next();
});
function recordUndo(kind, n = 1) {
  if (currentRequest) recordedThisRequest.add(currentRequest);
  const rollback = undoHistory.record(kind, n);
  const previous = pendingUndoRollback;
  pendingUndoRollback = () => {
    rollback();
    if (previous) previous();
  };
}
function rollbackUndo() {
  if (!pendingUndoRollback) return;
  const rollback = pendingUndoRollback;
  pendingUndoRollback = null;
  rollback();
}

function statePayload() {
  const model = loadModel(db);
  const state = compute(model, new Date());
  return {
    ...state,
    household: model.household,
    settings: model.settings,
    manualPayments: model.manualPayments,
    storedPlans: model.plans || [],
    recurring: model.recurring || [],
    recurringDrafts: model.recurringDrafts || [],
    // Viaja con el estado para que save() lo adopte sin una llamada extra.
    undo: undoHistory.info(),
  };
}

function sendState(_req, res) {
  res.json(statePayload());
}

function renameUses(oldName, newName, { section = null } = {}) {
  if (!oldName || oldName === newName) return;
  const topesRow = db.prepare("SELECT topes_json FROM settings WHERE household_id = ?").get(HOUSEHOLD_ID);
  if (topesRow?.topes_json) {
    let saved = null;
    try { saved = leerTopes(JSON.parse(topesRow.topes_json)); } catch { saved = null; }
    const topes = renameTopes(saved, oldName, newName, section);
    db.prepare("UPDATE settings SET topes_json = ? WHERE household_id = ?").run(topes ? JSON.stringify(topes) : null, HOUSEHOLD_ID);
  }
  const reglasRow = db.prepare("SELECT reglas_json FROM settings WHERE household_id = ?").get(HOUSEHOLD_ID);
  if (reglasRow?.reglas_json) {
    let saved;
    try { saved = leerReglas(JSON.parse(String(reglasRow.reglas_json))); } catch { saved = null; }
    const reglas = renameReglas(saved, oldName, newName, section);
    db.prepare("UPDATE settings SET reglas_json = ? WHERE household_id = ?").run(reglas ? JSON.stringify(reglas) : null, HOUSEHOLD_ID);
  }
  if (section) {
    const row = db.prepare("SELECT retos_json FROM settings WHERE household_id = ?").get(HOUSEHOLD_ID);
    if (row?.retos_json) {
      let saved = null;
      try { saved = leerRetos(JSON.parse(row.retos_json)); } catch { /* preserve unreadable legacy value */ }
      if (saved) db.prepare("UPDATE settings SET retos_json=? WHERE household_id=?")
        .run(JSON.stringify(renameRetoCategory(saved,oldName,newName,section)),HOUSEHOLD_ID);
    }
  }
  const scope = section ? " AND section = ?" : "";
  const args = section ? [newName, HOUSEHOLD_ID, oldName, section] : [newName, HOUSEHOLD_ID, oldName];
  db.prepare("UPDATE recurring SET category = ? WHERE household_id = ? AND category = ?" + scope).run(...args);
  db.prepare("UPDATE recurring SET name = ? WHERE household_id = ? AND name = ?" + scope).run(...args);
  db.prepare("UPDATE recurring_draft SET name = ? WHERE household_id = ? AND name = ?" + scope).run(...args);
  db.prepare("UPDATE plan SET category=? WHERE household_id=? AND section=? AND category=?")
    .run(newName,HOUSEHOLD_ID,section||"deuda",oldName);
  if (section) {
    db.prepare("UPDATE txn SET name = ? WHERE household_id = ? AND section = ? AND name = ?").run(newName, HOUSEHOLD_ID, section, oldName);
    db.prepare("UPDATE budget_line SET name = ? WHERE household_id = ? AND grp = ? AND name = ?").run(newName, HOUSEHOLD_ID, section, oldName);
    db.prepare("UPDATE category SET name = ? WHERE household_id = ? AND grp = ? AND name = ?").run(newName, HOUSEHOLD_ID, section, oldName);
    // Los pagos sueltos solo existen para deudas: se ligan por su nombre.
    if (section === "deuda") db.prepare("UPDATE manual_payment SET debt_name = ? WHERE household_id = ? AND debt_name = ?").run(newName, HOUSEHOLD_ID, oldName);
    return;
  }
  db.prepare("UPDATE txn SET name = ? WHERE household_id = ? AND name = ?").run(newName, HOUSEHOLD_ID, oldName);
  db.prepare("UPDATE manual_payment SET debt_name = ? WHERE household_id = ? AND debt_name = ?").run(newName, HOUSEHOLD_ID, oldName);
  db.prepare("UPDATE budget_line SET name = ? WHERE household_id = ? AND name = ?").run(newName, HOUSEHOLD_ID, oldName);
  db.prepare("UPDATE category SET name = ? WHERE household_id = ? AND name = ?").run(newName, HOUSEHOLD_ID, oldName);
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/api/state", sendState);

function assignActualIdentities(model,ids){
 const next=ensureActualIdentity(model.txns,ids,plannerId,message=>{fail(message);throw new Error(message);});
 for(let i=0;i<next.length;i++)if(next[i]!==model.txns[i])db.prepare("UPDATE txn SET creation_id=? WHERE id=? AND household_id=?").run(next[i].creationId,next[i].id,HOUSEHOLD_ID);
 model.txns=next;
}
function invalidateAssistedLinks(model,ids){
 const plans=invalidatePartialTxnLinks(model.plans||[],ids);
 if(plans.some((p,i)=>p!==model.plans[i])){
  db.prepare("DELETE FROM plan WHERE household_id=?").run(HOUSEHOLD_ID);writePlans(db,plans,HOUSEHOLD_ID);
 }
 const metadata=invalidateAssistedTransferLinks(model.settings.assistedPlanning,ids);
 if(metadata!==model.settings.assistedPlanning)db.prepare("UPDATE settings SET assisted_planning_json=? WHERE household_id=?").run(JSON.stringify(metadata),HOUSEHOLD_ID);
}
function saveReviewEvents(model) {
  db.prepare("UPDATE settings SET reconciliation_json = ? WHERE household_id = ?")
    .run(reconciliationStorage(model.settings), HOUSEHOLD_ID);
}

app.post("/api/reconciliation/reviews", (req, res) => {
  tx(db, () => {
    const model = loadModel(db);
    applyDuplicateReview(model, req.body, fail);
    saveReviewEvents(model);
  });
  if (["exclude","restore"].includes(req.body?.action)) undoHistory.clear();
  sendState(req, res);
});

app.post("/api/installments/change", (req,res)=>{
  tx(db,()=>{
    const model=loadModel(db);
    const result=applyInstallmentChange(model,req.body,fail);
    const sql=result.source==="deuda" ? "UPDATE debt SET plan=? WHERE id=? AND household_id=?" : "UPDATE budget_line SET plan=? WHERE id=? AND household_id=?";
    db.prepare(sql).run(JSON.stringify(result.plan),result.id,HOUSEHOLD_ID);
    db.prepare("UPDATE settings SET installment_history_json=? WHERE household_id=?").run(JSON.stringify(result.history),HOUSEHOLD_ID);
  });
  undoHistory.clear();
  sendState(req,res);
});

app.put("/api/bank-directory", (req,res) => {
  tx(db,()=>{
    const model=loadModel(db);
    const directory=saveBankDirectory(model.settings.bankDirectory,req.body,model.accounts);
    db.prepare("UPDATE settings SET bank_directory_json=? WHERE household_id=?").run(JSON.stringify(directory),HOUSEHOLD_ID);
  });
  sendState(req,res);
});

app.patch("/api/settings", (req, res) => {
  const body = req.body || {};
  if ("bankDirectory" in body) fail("Usa el editor del mapa bancario para guardar los cambios");
    if ("subscriptionsV1" in body) fail("Usa las acciones de Suscripciones para guardar los cambios");
  const current = db.prepare("SELECT * FROM settings WHERE household_id = ?").get(HOUSEHOLD_ID);
  let monthChoice = current.month_choice;
  let extra = current.extra_payment;
  let strategy = current.strategy;
  let windowDays = current.window_days;
  let emergency = current.emergency_fund;
  if ("monthChoice" in body) {
    monthChoice = String(body.monthChoice || "AUTO");
    if (monthChoice !== "AUTO") {
      const month = db.prepare("SELECT id FROM month WHERE household_id = ? AND label = ? AND kind = 'plan'").get(HOUSEHOLD_ID, monthChoice);
      if (!month) fail("Ese mes no está en el plan");
    }
  }
  if ("extraPayment" in body) {
    extra = optionalAmount(body.extraPayment);
    if (extra != null && extra < 0) fail("El pago extra no puede ser negativo");
  }
  if ("strategy" in body) {
    if (!DEBT_STRATEGIES.includes(body.strategy)) fail("Estrategia no válida");
    strategy = body.strategy;
  }
  if ("windowDays" in body) {
    const days = Number(body.windowDays);
    if (!Number.isInteger(days) || days < 1 || days > 366) fail("La ventana tiene que estar entre 1 y 366 días");
    windowDays = days;
  }
  if ("emergencyFund" in body) {
    emergency = optionalAmount(body.emergencyFund);
    if (emergency != null && emergency < 0) fail("El fondo no puede ser negativo");
  }
  // Validar el nombre ANTES de escribir: antes, un nombre vacío devolvía error
  // con los ajustes ya guardados, así que la UI mostraba el fallo y el cambio igual entraba.
  let paycheckJson = current.paycheck_json ?? null;
  if ("paycheck" in body) {
    const paycheck = normalizePaycheck(body.paycheck, fail);
    paycheckJson = paycheck ? JSON.stringify(paycheck) : null;
  }
  let retosJson = current.retos_json ?? null;
  if ("retos" in body) {
    const retos = normalizeRetos(body.retos, fail, {strict:true});
    retosJson = retos ? JSON.stringify(retos) : null;
  }
  let topesJson = current.topes_json ?? null;
  if ("topes" in body) {
    const topes = normalizeTopes(body.topes, fail, {strict:true});
    assertTopesAccounts(topes, db.prepare("SELECT id FROM account WHERE household_id=?").all(HOUSEHOLD_ID), fail);
    topesJson = topes ? JSON.stringify(topes) : null;
  }
  /** @type {string | null | undefined} */
  let reglasJson;
  if ("reglas" in body) {
    const reglas = normalizeReglas(body.reglas, fail);
    reglasJson = reglas ? JSON.stringify(reglas) : null;
  }
  /** @type {string | null | undefined} */
  let ledgerViewsJson;
  if ("ledgerViews" in body) {
    const ledgerViews = normalizeLedgerViewUpdate(body.ledgerViews,loadModel(db).settings.ledgerViews,fail);
    ledgerViewsJson = ledgerViews ? JSON.stringify(ledgerViews) : null;
  }
  let householdName = null;
  if ("householdName" in body) {
    householdName = String(body.householdName || "").trim();
    if (!householdName) fail("El hogar necesita un nombre");
  }
  tx(db, () => {
    db.prepare(`UPDATE settings SET month_choice = ?, extra_payment = ?, strategy = ?, window_days = ?, emergency_fund = ?, paycheck_json = ?, retos_json = ?, topes_json = ?
      WHERE household_id = ?`).run(monthChoice, extra, strategy, windowDays, emergency, paycheckJson, retosJson, topesJson, HOUSEHOLD_ID);
    if (reglasJson !== undefined) db.prepare("UPDATE settings SET reglas_json = ? WHERE household_id = ?").run(reglasJson, HOUSEHOLD_ID);
    if (ledgerViewsJson !== undefined) db.prepare("UPDATE settings SET ledger_views_json = ? WHERE household_id = ?").run(ledgerViewsJson, HOUSEHOLD_ID);
    if (householdName != null) {
      db.prepare("UPDATE household SET name = ? WHERE id = ?").run(householdName, HOUSEHOLD_ID);
    }
  });
  sendState(req, res);
});

app.post("/api/debts", (req, res) => {
  const name = String(req.body?.name || "").trim();
  if (!name) fail("Escribe el nombre de la deuda");
  const exists = db.prepare("SELECT id FROM debt WHERE household_id = ? AND name = ?").get(HOUSEHOLD_ID, name);
  if (exists) fail("Ya existe una deuda con ese nombre");
  const next = db.prepare("SELECT COALESCE(MAX(source_row), 17) + 1 AS row, COALESCE(MAX(sort_order), 0) + 1 AS sort FROM debt WHERE household_id = ?").get(HOUSEHOLD_ID);
  db.prepare(`INSERT INTO debt (household_id, name, source_row, sort_order) VALUES (?, ?, ?, ?)`).run(HOUSEHOLD_ID, name, next.row, next.sort);
  sendState(req, res);
});

app.patch("/api/debts/:id", (req, res) => {
  const id = Number(req.params.id);
  const debt = db.prepare("SELECT * FROM debt WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!debt) fail("No encontré esa deuda", 404);
  const body = req.body || {};
  let interestStart = null;
  if (body.applySuggestedBalance === true) {
    if (Object.keys(body).some(key => !["currentBalance", "applySuggestedBalance"].includes(key))) fail("Confirma solo el saldo sugerido");
    interestStart = assertSuggestedBalance(loadModel(db), id, optionalAmount(body.currentBalance), new Date(), fail).interestStart;
  }
  if (body.confirmCurrentBalance === true) {
    if (Object.keys(body).some(key => !["currentBalance", "confirmCurrentBalance"].includes(key))
      || optionalAmount(body.currentBalance) == null || optionalAmount(body.currentBalance) !== debt.current_balance) fail("El saldo guardado cambió. Revisa el estado de cuenta.");
  }
  const next = {
    name: debt.name,
    debt_type: debt.debt_type,
    original_balance: debt.original_balance,
    current_balance: debt.current_balance,
    apr: debt.apr,
    min_payment: debt.min_payment,
    due_day: debt.due_day,
    status: debt.status,
    notes: debt.notes,
    in_collection: debt.in_collection,
    collector: debt.collector,
    collection_date: debt.collection_date,
    settlement_offer: debt.settlement_offer,
    settlement_deadline: debt.settlement_deadline,
    decision: debt.decision,
    overdue_override: debt.overdue_override,
    overdue_months: debt.overdue_months,
    account_id: debt.account_id ?? null,
    balance_confirmed_at: debt.balance_confirmed_at ?? null,
    balance_confirmed_txn_id: debt.balance_confirmed_txn_id ?? null,
    balance_confirmed_pay_id: debt.balance_confirmed_pay_id ?? null,
    balance_confirmed_txn_keys: debt.balance_confirmed_txn_keys ?? null,
    balance_confirmed_pay_keys: debt.balance_confirmed_pay_keys ?? null,
    balance_anchor_evidence: debt.balance_anchor_evidence ?? null,
    overdue_applied: debt.overdue_applied ?? null,
  };
  let renameFrom = null;
  if ("name" in body) {
    const name = String(body.name || "").trim();
    if (!name) fail("El nombre no puede quedar vacío");
    const exists = db.prepare("SELECT id FROM debt WHERE household_id = ? AND name = ? AND id != ?").get(HOUSEHOLD_ID, name, id);
    if (exists) fail("Ya existe una deuda con ese nombre");
    if (name !== debt.name) renameFrom = debt.name;
    next.name = name;
  }
  if ("debtType" in body) next.debt_type = optionalText(body.debtType);
  if ("originalBalance" in body) next.original_balance = optionalAmount(body.originalBalance);
  if ("currentBalance" in body) {
    next.current_balance = optionalAmount(body.currentBalance);
    const live = loadModel(db);
    const stamped = stampBalanceAnchor({ name: debt.name, currentBalance: next.current_balance }, live, undefined, interestStart ?? undefined);
    next.balance_confirmed_at = stamped.balanceConfirmedAt;
    next.balance_confirmed_txn_id = stamped.balanceConfirmedTxnId;
    next.balance_confirmed_pay_id = stamped.balanceConfirmedPayId;
    next.balance_confirmed_txn_keys = stamped.balanceConfirmedTxnKeys ? JSON.stringify(stamped.balanceConfirmedTxnKeys) : null;
    next.balance_confirmed_pay_keys = stamped.balanceConfirmedPayKeys ? JSON.stringify(stamped.balanceConfirmedPayKeys) : null;
    next.balance_anchor_evidence = stamped.balanceAnchorEvidence ? JSON.stringify(stamped.balanceAnchorEvidence) : null;
  }
  if ("apr" in body) next.apr = assertApr(optionalNumber(body.apr), fail);
  if ("minPayment" in body) next.min_payment = optionalAmount(body.minPayment);
  if ("dueDay" in body) next.due_day = optionalDay(body.dueDay);
  if ("status" in body) next.status = optionalText(body.status);
  if ("notes" in body) next.notes = optionalText(body.notes);
  if ("inCollection" in body) {
    if (isEmpty(body.inCollection)) next.in_collection = null;
    else if (!["No", "Sí"].includes(body.inCollection)) fail("En colección usa Sí o No");
    else next.in_collection = body.inCollection;
  }
  if ("collector" in body) next.collector = optionalText(body.collector);
  if ("collectionDate" in body) next.collection_date = optionalDate(body.collectionDate);
  if ("settlementOffer" in body) next.settlement_offer = optionalAmount(body.settlementOffer);
  if ("settlementDeadline" in body) next.settlement_deadline = optionalDate(body.settlementDeadline);
  if ("decision" in body) next.decision = optionalText(body.decision);
  if ("overdueOverride" in body) next.overdue_override = optionalAmount(body.overdueOverride);
  if ("overdueMonths" in body) {
    next.overdue_months = optionalMonths(body.overdueMonths);
    // PF-AUDIT-106: solo un pago desde «Pagar» trae la marca; una edición a mano la borra.
    const marks = "overdueApplied" in body && next.overdue_months != null ? normalizeOverdueApplied(body.overdueApplied) : null;
    next.overdue_applied = marks ? JSON.stringify(marks) : null;
  }
  if ("accountId" in body) {
    const model = loadModel(db);
    next.account_id = parseDebtAccountLink(body.accountId, model, id, fail);
  }
  // Renombrar toca deuda + movimientos + pagos sueltos + presupuesto + categorías:
  // a medias dejaría pagos huérfanos que ya no suman al total pagado.
  tx(db, () => {
    // Solo las secciones que pagan la deuda, igual que el almacén del navegador.
    if (renameFrom) for (const section of DEBT_PAYMENT_SECTIONS) renameUses(renameFrom, next.name, { section });
    db.prepare(`UPDATE debt SET name=?, debt_type=?, original_balance=?, current_balance=?, apr=?, min_payment=?, due_day=?,
      status=?, notes=?, in_collection=?, collector=?, collection_date=?, settlement_offer=?, settlement_deadline=?, decision=?,
      overdue_override=?, overdue_months=?, account_id=?, plan=?,
      balance_confirmed_at=?, balance_confirmed_txn_id=?, balance_confirmed_pay_id=?,
      balance_confirmed_txn_keys=?, balance_confirmed_pay_keys=?, balance_anchor_evidence=?, overdue_applied=?
      WHERE id=?`).run(
      next.name, next.debt_type, next.original_balance, next.current_balance, next.apr, next.min_payment, next.due_day,
      next.status, next.notes, next.in_collection, next.collector, next.collection_date, next.settlement_offer,
      next.settlement_deadline, next.decision, next.overdue_override, next.overdue_months, next.account_id,
      JSON.stringify(validatePlan("plan" in body ? body.plan : JSON.parse(debt.plan), next.min_payment, fail)),
      next.balance_confirmed_at, next.balance_confirmed_txn_id, next.balance_confirmed_pay_id,
      next.balance_confirmed_txn_keys, next.balance_confirmed_pay_keys, next.balance_anchor_evidence, next.overdue_applied, id,
    );
  });
  sendState(req, res);
});

app.delete("/api/debts/:id", (req, res) => {
  const id = Number(req.params.id);
  const debt = db.prepare("SELECT id, name FROM debt WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!debt) fail("No encontré esa deuda", 404);
  const name = String(debt.name ?? "");
  // PF-AUDIT-020: con otra deuda del mismo nombre, previstos y pagos siguen siendo de ella.
  const sole = name && !db.prepare("SELECT 1 FROM debt WHERE household_id = ? AND name = ? AND id <> ?").get(HOUSEHOLD_ID, name, id);
  const model = sole ? loadModel(db) : null;
  const saved = model ? withDeletedDebtPayments(model.settings?.[DELETED_DEBT_PAYMENTS_KEY], name, {
    txns: debtPaymentView(model.txns, { debts: model.debts, accounts: model.accounts }).filter((txn) => countsTowardDebtPaid(txn, accountsById(model.accounts))),
    manualPayments: model.manualPayments,
  }) : null;
  recordUndo("debt");
  tx(db, () => {
    if (sole) db.prepare("DELETE FROM plan WHERE household_id = ? AND section = 'deuda' AND category = ? AND paid_txn_id IS NULL").run(HOUSEHOLD_ID, name);
    if (saved) db.prepare("UPDATE settings SET pagos_deudas_borradas_json = ? WHERE household_id = ?").run(JSON.stringify(saved), HOUSEHOLD_ID);
    db.prepare("DELETE FROM debt WHERE id = ? AND household_id = ?").run(id, HOUSEHOLD_ID);
  });
  sendState(req, res);
});

app.post("/api/categories", (req, res) => {
  const group = req.body?.group;
  const name = String(req.body?.name || "").trim();
  if (!GROUPS.has(group)) fail("Grupo de categoría no válido");
  if (!name) fail("Escribe el nombre");
  const exists = db.prepare("SELECT name FROM category WHERE household_id = ? AND grp = ?").all(HOUSEHOLD_ID, group).some((row) => mismoNombre(row.name, name));
  if (exists) fail("Esa categoría ya existe");
  const sort = db.prepare("SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM category WHERE household_id = ? AND grp = ?").get(HOUSEHOLD_ID, group).n;
  db.prepare("INSERT INTO category (household_id, grp, name, sort_order) VALUES (?, ?, ?, ?)").run(HOUSEHOLD_ID, group, name, sort);
  sendState(req, res);
});

app.patch("/api/categories/:id", (req, res) => {
  const id = Number(req.params.id);
  const category = db.prepare("SELECT * FROM category WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!category) fail("No encontré esa categoría", 404);
  const name = String(req.body?.name || "").trim();
  if (!name) fail("El nombre no puede quedar vacío");
  if (name !== category.name) {
    const peer = db.prepare("SELECT id FROM category WHERE household_id = ? AND grp = ? AND name = ? AND id != ?").get(HOUSEHOLD_ID, category.grp, category.name, id);
    if (peer) fail(duplicateCategoryRenameMessage);
    const exists = db.prepare("SELECT name FROM category WHERE household_id = ? AND grp = ? AND id != ?").all(HOUSEHOLD_ID, category.grp, id).some((row) => mismoNombre(row.name, name));
    if (exists) fail("Esa categoría ya existe");
  }
  // Renombrar arrastra movimientos y presupuesto: una sola unidad.
  tx(db, () => {
    if (name !== category.name) {
      if (category.grp === "metodo") {
        db.prepare("UPDATE txn SET method = ? WHERE household_id = ? AND method = ?").run(name, HOUSEHOLD_ID, category.name);
        const vistas = renameLedgerViewMethod(loadModel(db).settings.ledgerViews, String(category.name), name);
        if (vistas.changed) db.prepare("UPDATE settings SET ledger_views_json = ? WHERE household_id = ?").run(JSON.stringify(vistas.views), HOUSEHOLD_ID);
      } else {
        renameUses(category.name, name, { section: category.grp });
        // Movimientos de otra sección anotados con esta categoría, salvo que
        // esa sección tenga su propia categoría o renglón con el nombre viejo.
        db.prepare(`UPDATE txn SET name = ? WHERE household_id = ? AND name = ? AND section <> ? AND section <> 'transferencia'
          AND NOT EXISTS (SELECT 1 FROM category c WHERE c.household_id = txn.household_id AND c.grp = txn.section AND c.name = ? AND c.id <> ?)
          AND NOT EXISTS (SELECT 1 FROM budget_line b WHERE b.household_id = txn.household_id AND b.grp = txn.section AND b.name = ?)
          AND NOT (txn.section = 'deuda' AND EXISTS (SELECT 1 FROM debt d WHERE d.household_id = txn.household_id AND d.name = ?))`)
          .run(name, HOUSEHOLD_ID, category.name, category.grp, category.name, id, category.name, category.name);
      }
    }
    db.prepare("UPDATE category SET name = ? WHERE id = ?").run(name, id);
  });
  sendState(req, res);
});

app.delete("/api/categories/:id", (req, res) => {
  const id = Number(req.params.id);
  const category = db.prepare("SELECT id FROM category WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!category) fail("No encontré esa categoría", 404);
  recordUndo("category");
  db.prepare("DELETE FROM category WHERE id = ? AND household_id = ?").run(id, HOUSEHOLD_ID);
  sendState(req, res);
});

app.post("/api/budget", (req, res) => {
  const body = req.body || {};
  const group = body.group;
  const name = String(body.name || "").trim();
  if (!BUDGET_GROUPS.has(group)) fail("Grupo de presupuesto no válido");
  if (!name) fail("Escribe la categoría");
  const week = "week" in body ? optionalBudgetWeek(body.week) : null;
  if ("week" in body && body.week != null && body.week !== "" && week == null) {
    fail("La semana tiene que ser 1, 2, 3 o 4");
  }
  if (!body.allowDuplicate) {
    const existing = db.prepare("SELECT id, grp, name, week FROM budget_line WHERE household_id = ?")
      .all(HOUSEHOLD_ID)
      .map((row) => ({ id: row.id, group: row.grp, name: row.name, week: row.week }));
    if (findDuplicateBudgetLine(existing, { name, group, week })) fail(budgetDuplicateMessage());
  }
  const sort = db.prepare("SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM budget_line WHERE household_id = ? AND grp = ?").get(HOUSEHOLD_ID, group).n;
  db.prepare("INSERT INTO budget_line (household_id, grp, name, monthly_amount, due_day, week, sort_order, plan) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
    HOUSEHOLD_ID, group, name, optionalAmount(body.monthlyAmount), group === "fijo" ? optionalDay(body.dueDay) : null, week, sort,
    group === "fijo" ? JSON.stringify(validatePlan(body.plan, optionalAmount(body.monthlyAmount), fail)) : null,
  );
  sendState(req, res);
});

app.patch("/api/budget/:id", (req, res) => {
  const id = Number(req.params.id);
  const line = db.prepare("SELECT * FROM budget_line WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!line) fail("No encontré esa línea", 404);
  const body = req.body || {};
  const name = "name" in body ? String(body.name || "").trim() : line.name;
  if (!name) fail("La categoría no puede quedar vacía");
  const amount = "monthlyAmount" in body ? optionalAmount(body.monthlyAmount) : line.monthly_amount;
  const due = line.grp === "fijo" && "dueDay" in body ? optionalDay(body.dueDay) : line.due_day;
  let week = line.week;
  if ("week" in body) {
    week = optionalBudgetWeek(body.week);
    if (body.week != null && body.week !== "" && week == null) fail("La semana tiene que ser 1, 2, 3 o 4");
  }
  if (!body.allowDuplicate && ("name" in body || "week" in body)) {
    const existing = db.prepare("SELECT id, grp, name, week FROM budget_line WHERE household_id = ?")
      .all(HOUSEHOLD_ID)
      .map((row) => ({ id: row.id, group: row.grp, name: row.name, week: row.week }));
    if (findDuplicateBudgetLine(existing, { name, group: line.grp, week, excludeId: id })) {
      fail(budgetDuplicateMessage());
    }
  }
  const plan = JSON.stringify(validatePlan("plan" in body ? body.plan : JSON.parse(line.plan), amount, fail));
  const cascade = budgetRenameCascades(loadModel(db), { id, group: line.grp, name: line.name }, name, body.allowDuplicate);
  tx(db, () => {
    if (cascade) renameUses(line.name, name, { section: line.grp });
    db.prepare("UPDATE budget_line SET name = ?, monthly_amount = ?, due_day = ?, week = ?, plan = ? WHERE id = ?").run(name, amount, due, week, plan, id);
  });
  sendState(req, res);
});

/** El tope del renglón borrado se va con él (igual que en el navegador). */
function pruneTopesOfDeletedLineInDb(line) {
  const row = db.prepare("SELECT topes_json FROM settings WHERE household_id = ?").get(HOUSEHOLD_ID);
  if (!row?.topes_json) return;
  let saved;
  try { saved = leerTopes(JSON.parse(String(row.topes_json))); } catch { return; /* valor viejo ilegible: se conserva */ }
  if (!saved) return;
  const lines = db.prepare("SELECT grp AS \"group\", name FROM budget_line WHERE household_id = ?").all(HOUSEHOLD_ID);
  const topes = pruneTopesOfDeletedLine(saved, line, lines);
  db.prepare("UPDATE settings SET topes_json = ? WHERE household_id = ?").run(topes ? JSON.stringify(topes) : null, HOUSEHOLD_ID);
}

app.delete("/api/budget/:id", (req, res) => {
  const id = Number(req.params.id);
  const line = db.prepare("SELECT grp AS \"group\", name FROM budget_line WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!line) fail("No encontré esa línea", 404);
  recordUndo("budget");
  tx(db, () => {
    db.prepare("DELETE FROM budget_line WHERE id = ? AND household_id = ?").run(id, HOUSEHOLD_ID);
    pruneTopesOfDeletedLineInDb(line);
  });
  sendState(req, res);
});

app.post("/api/months", (req, res) => {
  const year = Number(req.body?.year);
  const month = Number(req.body?.month);
  const kind = req.body?.kind === "history" ? "history" : "plan";
  if (!Number.isInteger(year) || year < 2000 || year > 2100) fail("Año no válido");
  if (!Number.isInteger(month) || month < 1 || month > 12) fail("Mes no válido");
  const label = kind === "history" ? `Hist ${monthLabel(year, month)}` : monthLabel(year, month);
  const exists = db.prepare("SELECT id FROM month WHERE household_id = ? AND (label = ? OR (year = ? AND month = ?))").get(HOUSEHOLD_ID, label, year, month);
  if (exists) fail("Ese mes ya existe");
  const sort = year * 100 + month + (kind === "history" ? 100000 : 0);
  const info = db.prepare("INSERT INTO month (household_id, label, year, month, kind, sort_order) VALUES (?, ?, ?, ?, ?, ?)").run(
    HOUSEHOLD_ID, label, year, month, kind, sort,
  );
  const createdMonthId = Number(info.lastInsertRowid);
  saveRecurringState((model) => {
    proposeDrafts(model, createdMonthId, fail);
  });
  res.json({ ...statePayload(), createdMonthId });
});

app.delete("/api/months/:id", (req, res) => {
  const id = Number(req.params.id);
  const month = db.prepare("SELECT id, label, kind FROM month WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!month) fail("No encontré ese mes", 404);
  // Borrar el mes y sus movimientos juntos: si no, quedan movimientos sin mes.
  recordUndo("month");
  tx(db, () => {
    const model = loadModel(db);
    const ids=model.txns.filter(t=>t.monthId===id).map(t=>t.id);
    invalidateDeletedReviews(model,ids);invalidateAssistedLinks(model,ids);
    saveReviewEvents(model);
    const vistasMes = forgetLedgerViewRefs(model.settings.ledgerViews, { monthId: id });
    if (vistasMes.changed) db.prepare("UPDATE settings SET ledger_views_json = ? WHERE household_id = ?").run(JSON.stringify(vistasMes.views), HOUSEHOLD_ID);
    db.prepare("DELETE FROM txn WHERE month_id = ? AND household_id = ?").run(id, HOUSEHOLD_ID);
    persistUnlinkedPlans();
    db.prepare("DELETE FROM recurring_draft WHERE month_id = ? AND household_id = ?").run(id, HOUSEHOLD_ID);
    db.prepare("DELETE FROM month WHERE id = ? AND household_id = ?").run(id, HOUSEHOLD_ID);
    // El mes elegido que se borra vuelve a AUTO (igual que en el navegador).
    if (month.kind === "plan") db.prepare("UPDATE settings SET month_choice = 'AUTO' WHERE household_id = ? AND month_choice = ?").run(HOUSEHOLD_ID, month.label);
  });
  sendState(req, res);
});

function optionalAccountId(value) {
  if (isEmpty(value)) return null;
  const id = Number(value);
  if (!Number.isInteger(id)) fail("Cuenta no válida");
  const account = db.prepare("SELECT id FROM account WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!account) fail("Cuenta no válida");
  return id;
}

function optionalInvestmentAccountId(value) {
  if (isEmpty(value)) return null;
  const id = Number(value);
  if (!Number.isInteger(id)) fail("Cuenta de inversión no válida");
  const account = db.prepare("SELECT id FROM investment_account WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!account) fail("Cuenta de inversión no válida");
  return id;
}

// Ejecutar dentro de tx(): una cuenta nueva y su movimiento son una sola escritura.
function txnAccount(body) {
  if (body.newAccount == null) return optionalAccountId(body.accountId);
  const input = parseNewTxnAccount(body, db.prepare("SELECT name FROM account WHERE household_id = ?").all(HOUSEHOLD_ID), fail);
  const sort = db.prepare("SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM account WHERE household_id = ?").get(HOUSEHOLD_ID).n;
  return Number(db.prepare("INSERT INTO account (household_id, name, kind, opening_balance, sort_order) VALUES (?, ?, ?, ?, ?)").run(HOUSEHOLD_ID, input.name, input.kind, input.openingBalance, sort).lastInsertRowid);
}

app.post("/api/accounts", (req, res) => {
  const name = parseAccountName(req.body?.name, db.prepare("SELECT id, name FROM account WHERE household_id = ?").all(HOUSEHOLD_ID), fail);
  const kind = req.body?.kind || "otro";
  if (!ACCOUNT_KINDS.has(kind)) fail("Tipo de cuenta no válido");
  const opening = optionalAmount(req.body?.openingBalance, { allowNegative: true });
  const sort = db.prepare("SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM account WHERE household_id = ?").get(HOUSEHOLD_ID).n;
  db.prepare("INSERT INTO account (household_id, name, kind, opening_balance, sort_order) VALUES (?, ?, ?, ?, ?)").run(
    HOUSEHOLD_ID, name, kind, opening, sort,
  );
  sendState(req, res);
});

app.patch("/api/accounts/:id", (req, res) => {
  const id = Number(req.params.id);
  const account = db.prepare("SELECT * FROM account WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!account) fail("No encontré esa cuenta", 404);
  const body = req.body || {};
  let name = account.name;
  let kind = account.kind;
  let opening = account.opening_balance;
  let kindEvidence = null;
  if (body.kindChangeConfirmation!=null&&!("kind" in body))fail("La confirmación no corresponde a un cambio de tipo.");
  if ("name" in body) {
    name = parseAccountName(body.name, db.prepare("SELECT id, name FROM account WHERE household_id = ?").all(HOUSEHOLD_ID), fail, account);
  }
  if ("kind" in body) {
    if (!ACCOUNT_KINDS.has(body.kind)) fail("Tipo de cuenta no válido");
    kind = body.kind;
    const linked = db.prepare("SELECT id,name,current_balance AS currentBalance,account_id AS accountId FROM debt WHERE household_id=? AND account_id=?").all(HOUSEHOLD_ID,id);
    kindEvidence=assertAccountKindChange({id,name:account.name,kind:account.kind,openingBalance:account.opening_balance},kind,linked,body.kindChangeConfirmation,fail);
  }
  if ("openingBalance" in body) opening = optionalAmount(body.openingBalance, { allowNegative: true });
  if(kindEvidence)recordUndo("accountKind");
  tx(db, () => {
    db.prepare("UPDATE account SET name=?, kind=?, opening_balance=? WHERE id=?").run(name, kind, opening, id);
    // Una deuda solo se liga a una tarjeta: si deja de serlo, la deuda queda sin tarjeta.
    if (kind !== "tarjeta") db.prepare("UPDATE debt SET account_id=NULL WHERE household_id=? AND account_id=?").run(HOUSEHOLD_ID, id);
  });
  sendState(req, res);
});

app.delete("/api/accounts/:id", (req, res) => {
  const id = Number(req.params.id);
  const account = db.prepare("SELECT id FROM account WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!account) fail("No encontré esa cuenta", 404);
  const topeSettings = db.prepare("SELECT topes_json FROM settings WHERE household_id=?").get(HOUSEHOLD_ID);
  let mappedTopes = null;
  try { mappedTopes = leerTopes(JSON.parse(topeSettings?.topes_json || "null")); } catch { /* old malformed value */ }
  if (topesLinkedToAccount(mappedTopes, id).length) fail("Desvincula la cuenta de las categorías en Presupuesto antes de borrarla");
  const used = db.prepare("SELECT COUNT(*) AS n FROM txn WHERE household_id = ? AND account_id = ?").get(HOUSEHOLD_ID, id).n;
  if (used || db.prepare("SELECT COUNT(*) AS n FROM plan WHERE household_id = ? AND account_id = ?").get(HOUSEHOLD_ID, id).n) fail("Quita o cambia los movimientos y planes de esa cuenta antes de borrarla");
  const accountModel=loadModel(db);
  if (assistedRecordsUsingAccount(accountModel.settings.assistedPlanning, id)) fail("Quita o cambia las transferencias previstas de esa cuenta antes de borrarla");
  const directory=accountModel.settings.bankDirectory;
  const unlinked=directory==null?null:unlinkBankDirectoryAccount(directory,id);
  recordUndo("account");
  const vistasCuenta=forgetLedgerViewRefs(accountModel.settings.ledgerViews,{accountId:id});
  tx(db,()=>{
    if(unlinked)db.prepare("UPDATE settings SET bank_directory_json=? WHERE household_id=?").run(JSON.stringify(unlinked),HOUSEHOLD_ID);
    if(vistasCuenta.changed)db.prepare("UPDATE settings SET ledger_views_json=? WHERE household_id=?").run(JSON.stringify(vistasCuenta.views),HOUSEHOLD_ID);
    db.prepare("UPDATE debt SET account_id=NULL WHERE household_id=? AND account_id=?").run(HOUSEHOLD_ID, id);
    db.prepare("UPDATE recurring SET account_id=NULL WHERE household_id=? AND account_id=?").run(HOUSEHOLD_ID,id);
    db.prepare("UPDATE recurring_draft SET account_id=NULL WHERE household_id=? AND account_id=?").run(HOUSEHOLD_ID,id);
    db.prepare("DELETE FROM account WHERE id = ? AND household_id = ?").run(id, HOUSEHOLD_ID);
  });
  sendState(req, res);
});

app.post("/api/prop-evals", (req, res) => {
  const firmName = String(req.body?.firmName || "").trim();
  if (!firmName) fail("Pon el nombre de la prop firm");
  const status = req.body?.status || "activa";
  if (!PROP_STATUSES.has(status)) fail("Estado no válido");
  const sort = db.prepare("SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM prop_eval WHERE household_id = ?").get(HOUSEHOLD_ID).n;
  db.prepare(`INSERT INTO prop_eval (
    household_id, firm_name, label, cost, purchase_date, status, payout_amount, payout_date, notes, sort_order
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    HOUSEHOLD_ID,
    firmName,
    optionalText(req.body?.label),
    optionalAmount(req.body?.cost),
    optionalDate(req.body?.purchaseDate),
    status,
    optionalAmount(req.body?.payoutAmount),
    optionalDate(req.body?.payoutDate),
    optionalText(req.body?.notes),
    sort,
  );
  sendState(req, res);
});

app.patch("/api/prop-evals/:id", (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare("SELECT * FROM prop_eval WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!row) fail("No encontré esa evaluación", 404);
  const body = req.body || {};
  let firmName = row.firm_name;
  let status = row.status;
  if ("firmName" in body) {
    firmName = String(body.firmName || "").trim();
    if (!firmName) fail("Pon el nombre de la prop firm");
  }
  if ("status" in body) {
    if (!PROP_STATUSES.has(body.status)) fail("Estado no válido");
    status = body.status;
  }
  const markingPaid = row.status !== "pagada" && status === "pagada";
  const payoutDate = "payoutDate" in body ? optionalDate(body.payoutDate) : row.payout_date;
  db.prepare(`UPDATE prop_eval SET firm_name=?, label=?, cost=?, purchase_date=?, status=?, payout_amount=?, payout_date=?, notes=? WHERE id=?`).run(
    firmName,
    "label" in body ? optionalText(body.label) : row.label,
    "cost" in body ? optionalAmount(body.cost) : row.cost,
    "purchaseDate" in body ? optionalDate(body.purchaseDate) : row.purchase_date,
    status,
    "payoutAmount" in body ? optionalAmount(body.payoutAmount) : row.payout_amount,
    markingPaid ? payoutDate || row.payout_date || isoDate(new Date()) : payoutDate,
    "notes" in body ? optionalText(body.notes) : row.notes,
    id,
  );
  sendState(req, res);
});

app.delete("/api/prop-evals/:id", (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare("SELECT id FROM prop_eval WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!row) fail("No encontré esa evaluación", 404);
  recordUndo("propEval");
  db.prepare("DELETE FROM prop_eval WHERE id = ? AND household_id = ?").run(id, HOUSEHOLD_ID);
  sendState(req, res);
});

app.post("/api/investment-accounts", (req, res) => {
  const name = String(req.body?.name || "").trim();
  if (!name) fail("Ponle nombre a la cuenta de inversión");
  const sort = db.prepare("SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM investment_account WHERE household_id = ?").get(HOUSEHOLD_ID).n;
  db.prepare("INSERT INTO investment_account (household_id, name, notes, sort_order) VALUES (?, ?, ?, ?)").run(
    HOUSEHOLD_ID,
    name,
    optionalText(req.body?.notes),
    sort,
  );
  sendState(req, res);
});

app.patch("/api/investment-accounts/:id", (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare("SELECT * FROM investment_account WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!row) fail("No encontré esa cuenta de inversión", 404);
  const body = req.body || {};
  let name = row.name;
  if ("name" in body) {
    name = String(body.name || "").trim();
    if (!name) fail("Ponle nombre a la cuenta de inversión");
  }
  db.prepare("UPDATE investment_account SET name=?, notes=? WHERE id=?").run(
    name,
    "notes" in body ? optionalText(body.notes) : row.notes,
    id,
  );
  sendState(req, res);
});

app.delete("/api/investment-accounts/:id", (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare("SELECT id FROM investment_account WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!row) fail("No encontré esa cuenta de inversión", 404);
  // Una meta sin cuenta mide todo el portafolio: no la cambies en silencio.
  const goalsUsing = db.prepare("SELECT name FROM investment_goal WHERE household_id = ? AND investment_account_id = ? ORDER BY sort_order, id")
    .all(HOUSEHOLD_ID, id).map((goal) => String(goal.name ?? ""));
  if (goalsUsing.length) fail(goalsOfDeletedAccountMessage(goalsUsing));
  // Desligar las posiciones antes de borrar la cuenta: todo o nada.
  recordUndo("investmentAccount");
  tx(db, () => {
    db.prepare("UPDATE investment SET investment_account_id = NULL WHERE household_id = ? AND investment_account_id = ?")
      .run(HOUSEHOLD_ID, id);
    db.prepare("DELETE FROM investment_account WHERE id = ? AND household_id = ?").run(id, HOUSEHOLD_ID);
  });
  sendState(req, res);
});

app.post("/api/investment-goals", (req, res) => {
  const name = String(req.body?.name || "").trim();
  if (!name) fail("Ponle nombre a la meta");
  const targetAmount = optionalAmount(req.body?.targetAmount);
  if (targetAmount == null || targetAmount <= 0) fail("La meta necesita un monto mayor que cero");
  const sort = db.prepare("SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM investment_goal WHERE household_id = ?").get(HOUSEHOLD_ID).n;
  db.prepare(`INSERT INTO investment_goal (household_id, name, target_amount, target_date, investment_account_id, notes, sort_order, paused, creation_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    HOUSEHOLD_ID,
    name,
    targetAmount,
    optionalDate(req.body?.targetDate),
    optionalInvestmentAccountId(req.body?.investmentAccountId),
    optionalText(req.body?.notes),
    sort,
    Object.hasOwn(req.body||{},"paused") ? Number(normalizeGoalPaused(req.body.paused,fail)) : null,
    crypto.randomUUID().replace(/-/g,""),
  );
  sendState(req, res);
});

app.patch("/api/investment-goals/:id", (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare("SELECT * FROM investment_goal WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!row) fail("No encontré esa meta", 404);
  const body = req.body || {};
  if ("addContribution" in body || "editContribution" in body || "removeContributionId" in body) {
    const rows=applyGoalContribution(readGoalMetadata(row),body,fail);
    if ("removeContributionId" in body) recordUndo("investmentGoal");
    db.prepare("UPDATE investment_goal SET contributions_json=?, creation_id=COALESCE(creation_id,?) WHERE id=? AND household_id=?").run(JSON.stringify(rows),crypto.randomUUID().replace(/-/g,""),id,HOUSEHOLD_ID);
    sendState(req,res);return;
  }
  let name = row.name;
  let targetAmount = row.target_amount;
  if ("name" in body) {
    name = String(body.name || "").trim();
    if (!name) fail("Ponle nombre a la meta");
  }
  if ("targetAmount" in body) {
    targetAmount = optionalAmount(body.targetAmount);
    if (targetAmount == null || targetAmount <= 0) fail("La meta necesita un monto mayor que cero");
  }
  db.prepare(`UPDATE investment_goal SET name=?, target_amount=?, target_date=?, investment_account_id=?, notes=?, paused=?, creation_id=? WHERE id=? AND household_id=?`).run(
    name,
    targetAmount,
    "targetDate" in body ? optionalDate(body.targetDate) : row.target_date,
    "investmentAccountId" in body ? optionalInvestmentAccountId(body.investmentAccountId) : row.investment_account_id,
    "notes" in body ? optionalText(body.notes) : row.notes,
    "paused" in body ? Number(normalizeGoalPaused(body.paused,fail)) : row.paused,
    row.creation_id??("paused" in body?crypto.randomUUID().replace(/-/g,""):null),
    id,HOUSEHOLD_ID,
  );
  sendState(req, res);
});

app.delete("/api/investment-goals/:id", (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare("SELECT id FROM investment_goal WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!row) fail("No encontré esa meta", 404);
  recordUndo("investmentGoal");
  tx(db,()=>{
    // The additive planned-goal reference is installed by the plan runtime.
    if(db.prepare("PRAGMA table_info(plan)").all().some(column=>column.name==="investment_goal_id"))
      db.prepare("UPDATE plan SET investment_goal_id=NULL WHERE investment_goal_id=? AND household_id=?").run(id,HOUSEHOLD_ID);
    db.prepare("DELETE FROM investment_goal WHERE id = ? AND household_id = ?").run(id, HOUSEHOLD_ID);
  });
  sendState(req, res);
});

app.post("/api/investments", (req, res) => {
  const name = String(req.body?.name || "").trim();
  if (!name) fail("Ponle nombre a la inversión");
  const assetClass = req.body?.assetClass || "otro";
  if (!ASSET_CLASSES.has(assetClass)) fail("Clase de activo no válida");
  const sort = db.prepare("SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM investment WHERE household_id = ?").get(HOUSEHOLD_ID).n;
  db.prepare(`INSERT INTO investment (household_id, name, asset_class, current_value, cost_basis, notes, sort_order, investment_account_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
    HOUSEHOLD_ID,
    name,
    assetClass,
    optionalAmount(req.body?.currentValue),
    optionalAmount(req.body?.costBasis),
    optionalText(req.body?.notes),
    sort,
    optionalInvestmentAccountId(req.body?.investmentAccountId),
  );
  sendState(req, res);
});

app.patch("/api/investments/:id", (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare("SELECT * FROM investment WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!row) fail("No encontré esa inversión", 404);
  const body = req.body || {};
  let name = row.name;
  let assetClass = row.asset_class;
  if ("name" in body) {
    name = String(body.name || "").trim();
    if (!name) fail("Ponle nombre a la inversión");
  }
  if ("assetClass" in body) {
    if (!ASSET_CLASSES.has(body.assetClass)) fail("Clase de activo no válida");
    assetClass = body.assetClass;
  }
  db.prepare(`UPDATE investment SET name=?, asset_class=?, current_value=?, cost_basis=?, notes=?, investment_account_id=? WHERE id=?`).run(
    name,
    assetClass,
    "currentValue" in body ? optionalAmount(body.currentValue) : row.current_value,
    "costBasis" in body ? optionalAmount(body.costBasis) : row.cost_basis,
    "notes" in body ? optionalText(body.notes) : row.notes,
    "investmentAccountId" in body ? optionalInvestmentAccountId(body.investmentAccountId) : row.investment_account_id,
    id,
  );
  sendState(req, res);
});

app.delete("/api/investments/:id", (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare("SELECT id FROM investment WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!row) fail("No encontré esa inversión", 404);
  recordUndo("investment");
  db.prepare("DELETE FROM investment WHERE id = ? AND household_id = ?").run(id, HOUSEHOLD_ID);
  sendState(req, res);
});

app.post("/api/savings", (req, res) => {
  const name = String(req.body?.name || "").trim();
  if (!name) fail("Ponle nombre al ahorro");
  const sort = db.prepare("SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM saving WHERE household_id = ?").get(HOUSEHOLD_ID).n;
  db.prepare("INSERT INTO saving (household_id, name, balance, apr, notes, sort_order) VALUES (?, ?, ?, ?, ?, ?)").run(
    HOUSEHOLD_ID,
    name,
    optionalAmount(req.body?.balance),
    assertApr(optionalNumber(req.body?.apr), fail),
    optionalText(req.body?.notes),
    sort,
  );
  sendState(req, res);
});

app.patch("/api/savings/:id", (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare("SELECT * FROM saving WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!row) fail("No encontré ese ahorro", 404);
  const body = req.body || {};
  let name = row.name;
  if ("name" in body) {
    name = String(body.name || "").trim();
    if (!name) fail("Ponle nombre al ahorro");
  }
  db.prepare("UPDATE saving SET name=?, balance=?, apr=?, notes=? WHERE id=?").run(
    name,
    "balance" in body ? optionalAmount(body.balance) : row.balance,
    "apr" in body ? assertApr(optionalNumber(body.apr), fail) : row.apr,
    "notes" in body ? optionalText(body.notes) : row.notes,
    id,
  );
  sendState(req, res);
});

app.delete("/api/savings/:id", (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare("SELECT id FROM saving WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!row) fail("No encontré ese ahorro", 404);
  recordUndo("saving");
  db.prepare("DELETE FROM saving WHERE id = ? AND household_id = ?").run(id, HOUSEHOLD_ID);
  sendState(req, res);
});

// Identidad de creación estable, independiente del id numérico reutilizable.
function newTxnCreationId() {
  const identity = plannerId();
  if (!/^[a-f0-9]{32}$/.test(identity) || db.prepare("SELECT 1 FROM txn WHERE household_id=? AND LOWER(creation_id)=? LIMIT 1").get(HOUSEHOLD_ID, identity)) {
    fail("No se pudo asignar identidad única al movimiento");
  }
  return identity;
}

app.post("/api/transfers", (req, res) => {
  const fromAccountId = optionalAccountId(req.body?.fromAccountId);
  const toAccountId = optionalAccountId(req.body?.toAccountId);
  if (fromAccountId == null || toAccountId == null) fail("Elige cuenta de origen y destino");
  if (fromAccountId === toAccountId) fail("Origen y destino tienen que ser distintas");
  const amount = positiveTransferAmount(req.body?.amount, fail);
  const monthId = Number(req.body?.monthId);
  const month = db.prepare("SELECT * FROM month WHERE id = ? AND household_id = ?").get(monthId, HOUSEHOLD_ID);
  const { date, week, time } = newTxnPlacement(req.body || {}, month, fail, { transfer: true });
  const notes = optionalText(req.body?.notes);
  const fromName = db.prepare("SELECT name FROM account WHERE id = ?").get(fromAccountId).name;
  const toName = db.prepare("SELECT name FROM account WHERE id = ?").get(toAccountId).name;
  const groupId = Number(db.prepare("SELECT COALESCE(MAX(transfer_group_id), 0) + 1 AS n FROM txn WHERE household_id = ?").get(HOUSEHOLD_ID).n);
  const sortOut = db.prepare("SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM txn WHERE month_id = ? AND week = ? AND section = 'transferencia'").get(monthId, week).n;
  const insert = db.prepare(`INSERT INTO txn (
    household_id, month_id, week, section, name, txn_date, amount, notes, paid, method, sort_order,
    account_id, transfer_group_id, transfer_leg, txn_time, creation_id
  ) VALUES (?, ?, ?, 'transferencia', ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?)`);
  // Las dos patas van juntas o no va ninguna: media transferencia descuadra los saldos.
  tx(db, () => {
    insert.run(HOUSEHOLD_ID, monthId, week, `→ ${toName}`, date, amount, notes, sortOut, fromAccountId, groupId, "out", time, newTxnCreationId());
    insert.run(HOUSEHOLD_ID, monthId, week, `← ${fromName}`, date, amount, notes, sortOut + 1, toAccountId, groupId, "in", time, newTxnCreationId());
  });
  sendState(req, res);
});

function deleteTransferRows(model, ids) {
  invalidateAssistedLinks(model,ids);
  const remove=db.prepare("DELETE FROM txn WHERE household_id = ? AND id = ?");
  for (const id of ids) remove.run(HOUSEHOLD_ID,id);
  persistUnlinkedPlans();
}

app.delete("/api/transfers/:groupId", (req, res) => {
  tx(db,()=>{
    const model=loadModel(db);
    const ids=transferDeletionIds(model.txns,{groupId:req.params.groupId},fail);
    if (!ids.length) fail("No encontré esa transferencia",404);
    recordUndo("transfer");
    deleteTransferRows(model,ids);
  });
  sendState(req, res);
});

app.post("/api/txns", (req, res) => {
  const monthId = Number(req.body?.monthId);
  const section = req.body?.section;
  const month = db.prepare("SELECT id, year, month FROM month WHERE id = ? AND household_id = ?").get(monthId, HOUSEHOLD_ID);
  const { date, week, time } = newTxnPlacement(req.body || {}, month, fail);
  const mood = optionalMood(req.body?.mood, fail);
  const sort = db.prepare("SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM txn WHERE month_id = ? AND week = ? AND section = ?").get(monthId, week, section).n;
  tx(db, () => {
  const accountId = txnAccount(req.body || {});
  const result = db.prepare(`INSERT INTO txn (household_id, month_id, week, section, name, txn_date, amount, notes, paid, method, sort_order, account_id, transfer_group_id, transfer_leg, txn_time, mood, creation_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?)`).run(
    HOUSEHOLD_ID, monthId, week, section,
    optionalText(req.body?.name),
    date,
    optionalAmount(req.body?.amount),
    optionalText(req.body?.notes),
    req.body?.paid ? 1 : null,
    optionalText(req.body?.method),
    sort,
    accountId,
    time,
    mood,
    newTxnCreationId(),
  );
  if (req.body?.repeatMode != null && req.body.repeatMode !== "") {
    const model = loadModel(db);
    const txn = model.txns.find(row => row.id === Number(result.lastInsertRowid));
    if (!txn) fail("No se pudo vincular el movimiento guardado.");
    const recurrence = captureRecurring(model.recurring, model.recurringDrafts, req.body.repeatMode, txn, fail);
    if (recurrence) {
      writeRecurring(db, recurrence.recurring.slice(-1), HOUSEHOLD_ID);
      if (recurrence.recurringDrafts.length > (model.recurringDrafts || []).length) {
        writeRecurringDrafts(db, recurrence.recurringDrafts.slice(-1), HOUSEHOLD_ID);
      }
    }
  }
  });
  sendState(req, res);
});

app.post("/api/txns/batch-method", (req, res) => {
  let inverse;
  tx(db, () => {
    const model = loadModel(db);
    const mode = req.body?.mode === undefined ? "method" : req.body.mode;
    inverse = applyBatchMethod(model, req.body?.entries, fail, mode);
    const field = mode === "method" ? "method" : mode === "category" || mode === "undo-category" ? "name" : "notes";
    // field is an internal 3-value whitelist, never from raw request input.
    const update = db.prepare(`UPDATE txn SET ${field}=? WHERE household_id=? AND id=?`);
    const updated = new Map(model.txns.map(row=>[row.id,row]));
    for (const entry of req.body.entries) update.run(updated.get(entry.id)[field], HOUSEHOLD_ID, entry.id);
  });
  undoHistory.noteWrite();
  res.json({ ...statePayload(), inverse });
});

function requireTxn(id) {
  const txn = db.prepare("SELECT * FROM txn WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!txn) fail("No encontré ese movimiento", 404);
  return txn;
}

/** Validate every field before returning a write to execute inside tx(). */
function prepareTxnPatch(txn, body, plannedAccounts = null, ledger = null) {
  // SQLite's primary key guarantees the identity of an ordinary ungrouped row.
  // Only transfer-related edits require a ledger-wide identity check.
  let selection = {grouped:false,ids:[txn.id]};
  if (txn.transfer_group_id != null || txn.section === "transferencia") {
    const entries = ledger ?? loadModel(db).txns;
    const row = entries.find(item=>item.id===txn.id);
    if (!row) fail("No encontré ese movimiento",404);
    selection = txnEditIdentity(entries,row,fail);
  }
  const month = db.prepare("SELECT * FROM month WHERE id = ? AND household_id = ?").get(txn.month_id, HOUSEHOLD_ID);
  const time = "time" in body ? optionalTime(body.time, fail) : txn.txn_time;
  if (selection.grouped) {
    if (body.newAccount != null) fail("No puedes cambiar la cuenta de una transferencia por separado");
    if (body.mood != null && body.mood !== "") fail("Una transferencia no lleva emoción");
    const amount = "amount" in body ? positiveTransferAmount(body.amount, fail) : null;
    const placement = "date" in body || "week" in body || "notes" in body || "time" in body
      ? editedTxnPlacement(body, { date: txn.txn_date, week: txn.week }, month, fail) : null;
    const notes = "notes" in body ? optionalText(body.notes) : txn.notes;
    return () => {
      for (const id of selection.ids) {
        if ("amount" in body) db.prepare("UPDATE txn SET amount=? WHERE household_id = ? AND id = ?").run(amount, HOUSEHOLD_ID, id);
        if (placement) db.prepare("UPDATE txn SET week=?, txn_date=?, notes=?, txn_time=? WHERE household_id = ? AND id = ?").run(
          placement.week, placement.date, notes, time, HOUSEHOLD_ID, id);
      }
    };
  }
  const { date, week } = editedTxnPlacement(body, { date: txn.txn_date, week: txn.week }, month, fail);
  const amount = editedTxnAmount(body, txn.amount, fail);
  const mood = "mood" in body ? optionalMood(body.mood, fail) : leerMood(txn.mood);
  const name = "name" in body ? optionalText(body.name) : txn.name;
  const notes = "notes" in body ? optionalText(body.notes) : txn.notes;
  const method = "method" in body ? optionalText(body.method) : txn.method;
  if (body.newAccount != null) {
    // Simulate previously proposed accounts in the same batch to reject a
    // duplicate name before any INSERT, just as sequential Pages validation.
    const accounts = plannedAccounts ?? db.prepare("SELECT name FROM account WHERE household_id = ?").all(HOUSEHOLD_ID);
    const input = parseNewTxnAccount(body, accounts, fail);
    if (plannedAccounts) plannedAccounts.push({ name: input.name });
  }
  const accountId = "accountId" in body && body.newAccount == null ? optionalAccountId(body.accountId) : txn.account_id;
  return () => {
    const targetAccountId = body.newAccount != null ? txnAccount(body) : accountId;
    db.prepare(`UPDATE txn SET week=?, name=?, txn_date=?, amount=?, notes=?, paid=?, method=?, account_id=?, txn_time=?, mood=? WHERE id=? AND household_id=?`).run(
      week, name, date, amount, notes, "paid" in body ? (body.paid ? 1 : null) : txn.paid,
      method, targetAccountId, time, mood, txn.id, HOUSEHOLD_ID);
  };
}

function batchTxnIds(value) {
  if (!Array.isArray(value) || !value.length) fail("Elige los movimientos");
  const ids = value.map(id => {
    if ((typeof id !== "number" && typeof id !== "string") || !Number.isSafeInteger(Number(id)) || Number(id) < 1) fail("Movimiento no válido");
    return Number(id);
  });
  return [...new Set(ids)];
}

app.post("/api/txns/batch-patch", (req, res) => {
  const ids = batchTxnIds(req.body?.ids);
  const body = req.body?.patch;
  if (!body || typeof body !== "object" || Array.isArray(body)) fail("Cambio no válido");
  tx(db, () => {
    if(req.body?.expected!==undefined){const model=loadModel(db);requireBatchTxnEvidence(model.txns,ids,req.body.expected,fail,model.settings,model);}
    const rows = ids.map(requireTxn);
    const accounts = db.prepare("SELECT name FROM account WHERE household_id = ?").all(HOUSEHOLD_ID);
    const ledger=rows.some(row=>row.transfer_group_id!=null||row.section==="transferencia")?loadModel(db).txns:null;
    const prepared = rows.map(row => prepareTxnPatch(row, body, accounts,ledger));
    // Both selected transfer legs refer to a single shared change.
    const groups = new Set();
    rows.forEach((row, index) => {
      if (row.transfer_group_id != null) {
        if (groups.has(row.transfer_group_id)) return;
        groups.add(row.transfer_group_id);
      }
      prepared[index]();
    });
  });
  undoHistory.noteWrite();
  sendState(req, res);
});

app.patch("/api/txns/:id", (req, res) => {
  const id = Number(req.params.id);
  tx(db, () => {
    if(req.body?.expected!==undefined){const model=loadModel(db);requireSinglePatchTxnEvidence(model.txns,id,req.body,req.body.expected,fail,model.settings,model);}
    prepareTxnPatch(requireTxn(id), req.body || {})();
  });
  sendState(req, res);
});

/** Persiste la baja del vínculo previsto→movimiento borrado: el id puede
 * reutilizarse y el previsto no debe quedar «pagado» por otro movimiento. */
function persistUnlinkedPlans() {
  db.prepare(`UPDATE plan SET paid_txn_id = NULL, paid_date = NULL WHERE household_id = ? AND paid_txn_id IS NOT NULL
    AND paid_txn_id NOT IN (SELECT id FROM txn WHERE household_id = ?)`).run(HOUSEHOLD_ID, HOUSEHOLD_ID);
}

/** Same deletion semantics for single and batch; caller owns the transaction. */
function removeTxn(selection) {
  const {txn, grouped, ids}=selection;
  const model = loadModel(db);
  if (grouped) deleteTransferRows(model,ids);
  else {
    const id=txn.id;
    invalidateDeletedReviews(model, ids);invalidateAssistedLinks(model,ids);
    saveReviewEvents(model);
    db.prepare("UPDATE recurring_draft SET txn_id=NULL,status='skipped' WHERE household_id=? AND txn_id=?").run(HOUSEHOLD_ID,id);
    db.prepare("DELETE FROM txn WHERE id = ? AND household_id = ?").run(id, HOUSEHOLD_ID);
    persistUnlinkedPlans();
  }
}

/** The batch is already validated against one transaction snapshot. Keep
 * the per-selection review events in order, but persist their final state
 * and link invalidations once. Every delete still runs in the same SQL tx. */
function removeTxnPlan(model,plan) {
  const removed=new Set(),ordinary=new Set();
  for(const {txn,grouped,ids} of plan){
    if(!grouped){
      invalidateDeletedReviews(model,ids);
      ordinary.add(txn.id);
    }
    for(const id of ids)removed.add(id);
  }
  invalidateAssistedLinks(model,[...removed]);
  if(ordinary.size){
    saveReviewEvents(model);
    const skip=db.prepare("UPDATE recurring_draft SET txn_id=NULL,status='skipped' WHERE household_id=? AND txn_id=?");
    for(const id of ordinary)skip.run(HOUSEHOLD_ID,id);
  }
  const remove=db.prepare("DELETE FROM txn WHERE household_id=? AND id=?");
  for(const id of removed)remove.run(HOUSEHOLD_ID,id);
  persistUnlinkedPlans();
}

app.post("/api/txns/batch-delete", (req, res) => {
  const ids = batchTxnIds(req.body?.ids);
  tx(db, () => {
    const model=loadModel(db);
    requireBatchTxnEvidence(model.txns,ids,req.body?.expected,fail,model.settings,model);
    const rows=ids.map(id=>model.txns.find(row=>row.id===id));
    const missing=rows.filter(row=>!row).length;
    if (missing) fail(missing === 1 ? "No encontré uno de los movimientos elegidos; no se quitó ninguno" : `No encontré ${missing} de los movimientos elegidos; no se quitó ninguno`,404);
    const plan=txnDeletionPlan(model.txns,rows,fail);
    recordUndo("txn",plan.length);
    removeTxnPlan(model,plan);
  });
  sendState(req,res);
});

app.delete("/api/txns/:id", (req, res) => {
  const id = Number(req.params.id);
  tx(db, () => {
    const model=loadModel(db);
    requireBatchTxnEvidence(model.txns,[id],req.body?.expected,fail,model.settings,model);
    const txn=model.txns.find(row=>row.id===id);
    if (!txn) fail("No encontré ese movimiento",404);
    const selection=txnDeletionIdentity(model.txns,txn,fail);
    recordUndo(selection.grouped ? "transfer" : "txn");
    removeTxn(selection);
  });
  sendState(req,res);
});

/*
 * Gastos planeados y cierre del día (modo simple). Las reglas viven en
 * plansJournal.js para que el runtime del navegador aplique exactamente las
 * mismas; aquí solo se carga, se aplica y se reescribe la tabla.
 */
function currentPlans() {
  const model = loadModel(db);
  return unlinkDeletedTxns(model.plans, model.txns.map((txn) => txn.id));
}

function savePlans(plans) {
  tx(db, () => {
    db.prepare("DELETE FROM plan WHERE household_id = ?").run(HOUSEHOLD_ID);
    writePlans(db, plans, HOUSEHOLD_ID);
  });
}

function saveJournal(entries) {
  tx(db, () => {
    db.prepare("DELETE FROM journal WHERE household_id = ?").run(HOUSEHOLD_ID);
    writeJournal(db, entries, HOUSEHOLD_ID);
  });
}

function saveRecurringState(mutator) {
  tx(db, () => {
    const model = loadModel(db);
    mutator(model);
    db.prepare("DELETE FROM recurring_draft WHERE household_id = ?").run(HOUSEHOLD_ID);
    db.prepare("DELETE FROM recurring WHERE household_id = ?").run(HOUSEHOLD_ID);
    writeRecurring(db, model.recurring || [], HOUSEHOLD_ID);
    writeRecurringDrafts(db, model.recurringDrafts || [], HOUSEHOLD_ID);
    if (Array.isArray(model.txns)) {
      // confirmDraft puede haber añadido un movimiento: se reescribe el libro.
      const currentIds = new Set(db.prepare("SELECT id FROM txn WHERE household_id = ?").all(HOUSEHOLD_ID).map((row) => row.id));
      for (const txn of model.txns) {
        if (currentIds.has(txn.id)) continue;
        db.prepare(`INSERT INTO txn (id, household_id, month_id, week, section, name, txn_date, amount, notes, paid, method, sort_order, account_id, transfer_group_id, transfer_leg, txn_time, mood, creation_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?)`).run(
          txn.id, HOUSEHOLD_ID, txn.monthId, txn.week, txn.section, txn.name, txn.date, txn.amount,
          txn.notes, txn.paid, txn.method, txn.sortOrder, txn.accountId, txn.time ?? null, txn.mood ?? null, txn.creationId??null,
        );
      }
    }
  });
}

app.post("/api/plans", (req, res) => {
  tx(db, () => {
    const body = req.body || {};
    validatePlanGoal(loadModel(db),body,fail);
    const plans = addPlan(currentPlans(), { ...body, accountId: txnAccount(body) }, fail);
    plans.at(-1).creationId=plannerId();
    db.prepare("DELETE FROM plan WHERE household_id = ?").run(HOUSEHOLD_ID);
    writePlans(db, plans, HOUSEHOLD_ID);
  });
  sendState(req, res);
});

app.post("/api/plans/assisted", (req,res)=>{
  tx(db,()=>{
    const model=loadModel(db);
    const plans=applyAssistedBatch(model,req.body?.entries,req.body?.reviewedProof,message=>{fail(message);throw new Error(message);},req.body?.templates??[]);
    if(model.settings.assistedPlanning)db.prepare("UPDATE settings SET assisted_planning_json=? WHERE household_id=?").run(JSON.stringify(model.settings.assistedPlanning),HOUSEHOLD_ID);
    db.prepare("DELETE FROM plan WHERE household_id = ?").run(HOUSEHOLD_ID);
    writePlans(db,plans,HOUSEHOLD_ID);
  });
  sendState(req,res);
});
app.post("/api/plans/:id/link-existing",(req,res)=>{
  tx(db,()=>{
    const model=loadModel(db),planId=Number(req.params.id),txnId=req.body?.txnId;
    const selected=model.txns.filter(t=>t.id===txnId);
    if(selected.length!==1||!selected[0].date||selected[0].date>isoDate(new Date())||resolveExclusions(model).excludedIds.has(txnId))fail("Movimiento real no disponible");
    const plans=linkAssistedExisting(unlinkDeletedTxns(model.plans,model.txns.map(t=>t.id)),model.txns,planId,txnId,message=>{fail(message);throw new Error(message);});
    db.prepare("DELETE FROM plan WHERE household_id = ?").run(HOUSEHOLD_ID);
    writePlans(db,plans,HOUSEHOLD_ID);
  });
  sendState(req,res);
});
app.post("/api/plans/link-partial",(req,res)=>{
  tx(db,()=>{
    const model=loadModel(db);assignActualIdentities(model,[req.body?.txnId]);const reviewed=resolveExclusions(model);
    if(reviewed.excludedIds.has(req.body?.txnId))fail("El movimiento está excluido en Conciliación");
    const plans=applyPartialLink({...model,txns:reviewed.effectiveTxns},req.body,isoDate(new Date()),plannerId,message=>{fail(message);throw new Error(message);});
    db.prepare("DELETE FROM plan WHERE household_id = ?").run(HOUSEHOLD_ID);
    writePlans(db,plans,HOUSEHOLD_ID);
  });
  sendState(req,res);
});
app.post("/api/plans/unlink-partial",(req,res)=>{
  tx(db,()=>{
    const {planId,operation,expectedTxnId}=req.body||{};
    const plans=revokePartialLink(currentPlans(),planId,operation,expectedTxnId,message=>{fail(message);throw new Error(message);});
    db.prepare("DELETE FROM plan WHERE household_id = ?").run(HOUSEHOLD_ID);
    writePlans(db,plans,HOUSEHOLD_ID);
  });
  sendState(req,res);
});
function writeAssistedPlanning(action){
  tx(db,()=>{const model=loadModel(db),next=action(model);db.prepare("UPDATE settings SET assisted_planning_json=? WHERE household_id=?").run(JSON.stringify(next),HOUSEHOLD_ID);});
}
app.post("/api/plans/retire-assisted",(req,res)=>{
  writeAssistedPlanning(model=>retireAssistedRecord(model.settings.assistedPlanning,req.body?.kind,req.body?.id,message=>{fail(message);throw new Error(message);}));
  sendState(req,res);
});
app.post("/api/plans/link-transfer",(req,res)=>{
  writeAssistedPlanning(model=>{assignActualIdentities(model,[req.body?.outId,req.body?.inId]);return linkAssistedTransfer({...model,txns:resolveExclusions(model).effectiveTxns},req.body,isoDate(new Date()),plannerId,message=>{fail(message);throw new Error(message);});});
  sendState(req,res);
});
app.post("/api/plans/unlink-transfer",(req,res)=>{
  const {id,operation,outId,inId}=req.body||{};
  writeAssistedPlanning(model=>unlinkAssistedTransfer(model.settings.assistedPlanning,id,operation,outId,inId,message=>{fail(message);throw new Error(message);}));
  sendState(req,res);
});
app.patch("/api/plans/:id", (req, res) => {
  tx(db, () => {
    const body = req.body || {};
    const model=loadModel(db);
    validatePlanGoal(model,body,fail);
    const fields = "accountId" in body || body.newAccount != null ? { ...body, accountId: txnAccount(body) } : body;
    const plans = updatePlan(currentPlans(), req.params.id, fields, fail, Object.hasOwn(fields,"expectedProjectedAmount")?{txns:resolveExclusions(model).effectiveTxns,today:isoDate(new Date())}:undefined);
    db.prepare("DELETE FROM plan WHERE household_id = ?").run(HOUSEHOLD_ID);
    writePlans(db, plans, HOUSEHOLD_ID);
  });
  sendState(req, res);
});

app.post("/api/plans/:id/aside", (req, res) => {
  savePlans(setAsidePlan(currentPlans(), req.params.id, req.body?.amount, fail));
  sendState(req, res);
});

app.delete("/api/plans/:id", (req, res) => {
  const plans = currentPlans();
  const next = removePlan(plans, req.params.id, (message) => fail(message, 404));
  recordUndo("plan");
  savePlans(next);
  sendState(req, res);
});

app.post("/api/plans/:id/pay", (req, res) => {
  const plans = currentPlans();
  const { plan, txn } = planPayment(plans, req.params.id, req.body || {}, fail);
  const [year, monthNumber] = txn.date.split("-").map(Number);
  const month = db.prepare(`SELECT id, year, month FROM month WHERE household_id = ? AND year = ? AND month = ?
    ORDER BY CASE kind WHEN 'plan' THEN 0 ELSE 1 END, id LIMIT 1`).get(HOUSEHOLD_ID, year, monthNumber);
  if (!month) fail("No hay un mes creado para esa fecha. Créalo primero en el panel completo.");
  const week = weekOf(asDate(txn.date), month.year, month.month) || 1;
  tx(db, () => {
    const body = req.body || {};
    const accountId = txnAccount("accountId" in body || body.newAccount != null ? body : { accountId: plan.accountId });
    const sort = db.prepare("SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM txn WHERE month_id = ? AND week = ? AND section = ?")
      .get(month.id, week, txn.section).n;
    const result = db.prepare(`INSERT INTO txn (household_id, month_id, week, section, name, txn_date, amount, notes, paid, method, sort_order, account_id, transfer_group_id, transfer_leg, txn_time, creation_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, ?, ?, NULL, NULL, ?, ?)`).run(
      HOUSEHOLD_ID, month.id, week, txn.section, txn.name, txn.date, txn.amount, txn.notes, sort, accountId, txn.time, newTxnCreationId(),
    );
    const next = markPlanPaid(plans, plan.id, Number(result.lastInsertRowid), txn.date);
    db.prepare("DELETE FROM plan WHERE household_id = ?").run(HOUSEHOLD_ID);
    writePlans(db, next, HOUSEHOLD_ID);
  });
  sendState(req, res);
});

app.post("/api/subscriptions/action", (req, res) => {
  let changed=false;
  tx(db, () => {
    const model = loadModel(db);
    let result;
    try { result = applySubscriptionAction(model, req.body || {}, isoDate(new Date())); }
    catch (error) { fail(error instanceof Error ? error.message : "Suscripciones: acción no válida"); }
    changed=result.changed;
    if (changed) db.prepare("UPDATE settings SET subscriptions_v1_json=? WHERE household_id=?")
      .run(JSON.stringify(result.book), HOUSEHOLD_ID);
  });
  // Publish fresh undo state immediately and do not invalidate unrelated undo
  // for an exact no-op retry.
  recordedThisRequest.add(req);
  if (changed) undoHistory.noteWrite();
  sendState(req, res);
});

// Read-only even though POST carries the explicit reviewed cycle in JSON.
app.post("/api/subscriptions/plan-preview", async (req,res,next) => {
  try {
    const body=req.body||{};
    const derived=await subscriptionPlanId(body.contractId,body.cycle);
    const result=previewSubscriptionPlan(loadModel(db),body,isoDate(new Date()),derived);
    recordedThisRequest.add(req);
    res.json(result);
  } catch(error) { next(Object.assign(error,{status:400})); }
});

app.post("/api/subscriptions/plan", async (req,res,next) => {
  try {
    const body=req.body||{};
    const derived=await subscriptionPlanId(body.contractId,body.cycle);
    let changed=false;
    tx(db,()=>{
      const model=loadModel(db);
      const result=applySubscriptionPlan(model,body,isoDate(new Date()),derived);
      changed=result.changed;
      // Insert only the new ordinary plan. All old plans and the entire
      // ledger stay byte-for-byte intact; replay is no-op.
      if(changed)writePlans(db,[result.plans.at(-1)],HOUSEHOLD_ID);
    });
    recordedThisRequest.add(req);
    if(changed)undoHistory.noteWrite();
    sendState(req,res);
  }catch(error){next(Object.assign(error,{status:400}));}
});

app.post("/api/recurring", (req, res) => {
  saveRecurringState((model) => {
    const body = req.body || {};
    const accountId = "accountId" in body || body.newAccount != null ? txnAccount(body) : (body.accountId ?? null);
    model.recurring = addRecurring(model.recurring || [], { ...body, accountId }, fail);
  });
  sendState(req, res);
});

app.patch("/api/recurring/:id", (req, res) => {
  saveRecurringState((model) => {
    model.recurring = updateRecurring(model.recurring || [], req.params.id, req.body || {}, fail);
    reconcilePendingDrafts(model, req.params.id);
  });
  sendState(req, res);
});

app.delete("/api/recurring/:id", (req, res) => {
  recordUndo("recurring");
  saveRecurringState((model) => {
    if (!(model.recurring || []).some((row) => row.id === Number(req.params.id))) fail("No encontré ese recurrente o plantilla", 404);
    model.recurring = removeRecurring(model.recurring || [], req.params.id, fail);
    model.recurringDrafts = (model.recurringDrafts || []).filter((draft) => Number(draft.recurringId) !== Number(req.params.id));
  });
  sendState(req, res);
});

app.post("/api/recurring/propose", (req, res) => {
  const model = loadModel(db);
  const created = proposeDrafts(model, req.body?.monthId, fail);
  if (created) {
    saveRecurringState((live) => {
      proposeDrafts(live, req.body?.monthId, fail);
    });
  }
  sendState(req, res);
});

app.post("/api/recurring/drafts/:id/confirm", (req, res) => {
  saveRecurringState((model) => {
    const txn = confirmDraft(model, req.params.id, fail);
    txn.creationId ??= newTxnCreationId();
  });
  sendState(req, res);
});

app.post("/api/recurring/drafts/:id/skip", (req, res) => {
  saveRecurringState((model) => {
    skipDraft(model, req.params.id, fail);
  });
  sendState(req, res);
});

app.put("/api/journal", (req, res) => {
  saveJournal(upsertJournal(loadModel(db).journal, req.body || {}, fail));
  sendState(req, res);
});

app.delete("/api/journal/:date", (req, res) => {
  const next = removeJournal(loadModel(db).journal, req.params.date, (message) => fail(message, 404));
  recordUndo("journal");
  saveJournal(next);
  sendState(req, res);
});

app.post("/api/payments", (req, res) => {
  const sort = db.prepare("SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM manual_payment WHERE household_id = ?").get(HOUSEHOLD_ID).n;
  db.prepare("INSERT INTO manual_payment (household_id, debt_name, pay_date, amount, notes, sort_order) VALUES (?, ?, ?, ?, ?, ?)").run(
    HOUSEHOLD_ID,
    optionalText(req.body?.debtName),
    optionalDate(req.body?.date),
    optionalAmount(req.body?.amount),
    optionalText(req.body?.notes),
    sort,
  );
  sendState(req, res);
});

app.patch("/api/payments/:id", (req, res) => {
  const id = Number(req.params.id);
  const payment = db.prepare("SELECT * FROM manual_payment WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!payment) fail("No encontré ese pago", 404);
  const body = req.body || {};
  db.prepare("UPDATE manual_payment SET debt_name=?, pay_date=?, amount=?, notes=? WHERE id=?").run(
    "debtName" in body ? optionalText(body.debtName) : payment.debt_name,
    "date" in body ? optionalDate(body.date) : payment.pay_date,
    "amount" in body ? optionalAmount(body.amount) : payment.amount,
    "notes" in body ? optionalText(body.notes) : payment.notes,
    id,
  );
  sendState(req, res);
});

app.delete("/api/payments/:id", (req, res) => {
  const id = Number(req.params.id);
  const payment = db.prepare("SELECT id FROM manual_payment WHERE id = ? AND household_id = ?").get(id, HOUSEHOLD_ID);
  if (!payment) fail("No encontré ese pago", 404);
  recordUndo("payment");
  db.prepare("DELETE FROM manual_payment WHERE id = ? AND household_id = ?").run(id, HOUSEHOLD_ID);
  sendState(req, res);
});

app.get("/api/export.xlsx", async (_req, res, next) => {
  try {
    const buffer = await buildWorkbook(statePayload());
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", "attachment; filename=\"panel-financiero.xlsx\"");
    res.send(buffer);
  } catch (error) {
    next(error);
  }
});

app.get("/api/export.json", (_req, res) => {
  const model = withFormatVersion(loadModel(db));
  res.setHeader("Content-Disposition", `attachment; filename="${exportJsonName()}"`);
  res.json(model);
});

app.get("/api/backups", (_req, res) => {
  const copies = listDailyDbBackups().map(({ id, day, savedAt, txnCount }) => ({ id, day, savedAt, txnCount }));
  res.json({ copies });
});

app.post("/api/backups/:id/restore", (req, res) => {
  const model = readDailyDbBackup(req.params.id);
  const backup = writeImportBackup();
  if (!backup) fail("No pude guardar el respaldo antes de restaurar. No se cambió nada.");
  replaceModel(db, model, HOUSEHOLD_ID);
  undoHistory.clear();
  res.json({ ...statePayload(), backupPath: backup });
});

app.post("/api/undo", (req, res) => {
  const model = undoHistory.take();
  if (!model) fail("No hay nada que deshacer", 404);
  undoHistory.clear();
  replaceModel(db, model, HOUSEHOLD_ID);
  sendState(req, res);
});

app.post("/api/undo/clear", (req, res) => {
  undoHistory.clear();
  sendState(req, res);
});

/**
 * Vuelca el hogar actual a data/backups antes de reemplazarlo.
 * Importar es irreversible y borra todas las tablas; esto deja por dónde volver.
 * @returns {string|null} ruta del respaldo, o null si no se pudo escribir
 */
function writeImportBackup() {
  let temporary=null;
  try {
    const dir=defaultBackupsDir();
    fs.mkdirSync(dir,{recursive:true});
    const stamp=new Date().toISOString().replace(/[:.]/g,"-");
    const file=path.join(dir,`panel-antes-de-importar-${stamp}-${crypto.randomUUID()}.json`);
    temporary=file+".tmp";
    fs.writeFileSync(temporary,JSON.stringify(withFormatVersion(loadModel(db)),null,2),{flag:"wx"});
    fs.renameSync(temporary,file);
    return path.relative(root,file);
  } catch(error) {
    // An import/restore that promised a backup must stop if it cannot save it.
    try{if(temporary)fs.rmSync(temporary,{force:true});}catch{/* Never replace the household on failure. */}
    console.error("No se pudo escribir el respaldo previo a importar:",error);
    return null;
  }
}

app.post("/api/import", (req, res) => {
  const replace = Boolean(req.body?.replace);
  if (!replace) fail("Marca «Reemplazar todo» para restaurar el JSON");
  const model = normalizeImportModel(req.body?.model ?? req.body);
  const backup = writeImportBackup();
  if (!backup) fail("No pude guardar el respaldo antes de importar. No se cambió nada.");
  replaceModel(db, model, HOUSEHOLD_ID);
  undoHistory.clear();
  res.json({ ...statePayload(), backupPath: backup });
});

const dist = path.join(root, "dist");
app.use(express.static(dist));
app.use((req, res, next) => {
  if (req.method !== "GET" || req.path.startsWith("/api")) return next();
  res.sendFile(path.join(dist, "index.html"), (error) => {
    if (error) next();
  });
});

app.use((req, res) => {
  if (req.path.startsWith("/api")) res.status(404).json({ error: "No encontrado" });
  else res.status(404).type("text").send("No encontrado");
});

app.use((error, _req, res, _next) => {
  rollbackUndo();
  const status = error.status || 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ error: error.message || "Error" });
});

snapshotDb();

const port = Number(process.env.PORT || 8787);
// Solo esta computadora por defecto: la API no tiene contraseña, así que no se abre a
// la red (wifi del trabajo, de un café...). Para usarla desde el móvil en tu red de
// casa: PANEL_HOST=0.0.0.0 npm start. En Codespaces el puerto ya es privado de tu cuenta.
const host = process.env.PANEL_HOST || (process.env.CODESPACE_NAME ? "0.0.0.0" : "127.0.0.1");
app.listen(port, host, () => {
  const shown = host === "0.0.0.0" || host === "::" ? "127.0.0.1" : host;
  console.log(`Panel financiero en http://${shown}:${port}`);
  if (process.env.PANEL_HOST && shown !== host) console.log(`Abierto a la red (PANEL_HOST=${host}): cualquiera en tu wifi puede leer y cambiar los datos.`);
});
