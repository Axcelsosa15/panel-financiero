import { partialTxnIds } from "../server/partialPlanLinks.js";
import { normalizeReviewEvents } from "../server/reconciliationReviews.js";
import { batchTransfer, batchIdentityIndex } from "./batch.js";
import { exactTransferCents } from "./transferEvidence.js";

// Method and note are normally metadata, but both are part of review evidence.
// Protect even stale historical pairs: restoring their evidence can change totals.
export function protectedMethodIds(settings = {}) {
  return new Set(Object.values(normalizeReviewEvents(settings.reconciliationReviews)).flatMap(event => event.ids || []));
}
const fields = ["id","monthId","week","section","name","date","time","mood","amount","notes","method","sortOrder","accountId","transferGroupId","transferLeg"];
// Importar un movimiento ya fechado y asignado puede cambiar únicamente su
// procedencia bancaria. Un preview o Deshacer previo también debe caducar.
export const methodSignature = row => JSON.stringify([...fields.map(key => row[key] ?? null), Boolean(row.paid),
  row.bank == null ? null : [row.bank?.ref ?? null, row.bank?.text ?? null]]);
const validMethod = value => value === null || (typeof value === "string" && value.length <= 500);
const validExistingNote = value => value === null || (typeof value === "string" && value.length <= 6000);
const validAddition = value => typeof value === "string" && value === value.trim() && value.length > 0 && value.length <= 500;
export const appendNote = (previous, addition) => previous ? previous + "\n" + addition : addition;
const allowedRow = (row, protectedIds) => !batchTransfer(row) &&
  row.amount != null && !protectedIds.has(row.id);
export const canBatchMethod = (row, protectedIds) => allowedRow(row, protectedIds) && validMethod(row.method ?? null);
export const canBatchNote = (row, protectedIds) => allowedRow(row, protectedIds) && validExistingNote(row.notes ?? null);

// Only literal, existing variable category names are eligible. The engine can
// allocate a same-name transaction to another budget section when its week
// does not fit a variable line; forbid those ambiguous names too.
const canonical = value => typeof value === "string" ? value.trim().toLocaleLowerCase("es") : "";
const listRows = value => Array.isArray(value) ? value : value?.rows || [];
export function batchCategoryContext(model) {
  const categories = listRows(model.categories);
  const budgetLines = Array.isArray(model.budgetLines) ? model.budgetLines :
    Object.values(model.budget || {}).flatMap(group=>group?.lines || []);
  const blocked = new Set([
    ...listRows(model.debts).map(row=>row.name),
    ...listRows(model.manualPayments).map(row=>row.debtName ?? row.debt_name),
    ...categories.filter(row=>row.group!=="variable").map(row=>row.name),
    ...budgetLines.filter(row=>row.group!=="variable").map(row=>row.name)
  ].map(canonical).filter(Boolean));
  const names = [...new Set(categories.filter(row=>row.group==="variable" && typeof row.name==="string" &&
    row.name.trim() && row.name.length<=500 && !blocked.has(canonical(row.name))).map(row=>row.name))];
  const linked = new Set(listRows(model.plans).flatMap(row=>[row.paidTxnId,...partialTxnIds(row)]).filter(id=>id!=null));
  return {names,namesSet:new Set(names),linked};
}
const blankCategory = value => value === null || value === "";
export const canBatchCategory = (row, protectedIds, context) => allowedRow(row, protectedIds) &&
  row.section === "variable" && (exactTransferCents(row.amount)??0)>0 &&
  !row.paid && !context.linked.has(row.id) &&
  (blankCategory(row.name ?? null) || context.namesSet.has(row.name));

/** All entries checked before mutation. Undo changes just the selected field,
 * conditional on exactly the row and composed note originally saved. */
export function applyBatchMethod(model, entries, fail = message => { throw Error(message); }, mode = "method") {
  if (!["method","append-note","undo-note","category","undo-category"].includes(mode)) fail("Edición en grupo no válida.");
  const methods = mode === "method", undoNote = mode === "undo-note", undoCategory = mode === "undo-category";
  const categories = undoCategory || mode === "category";
  const allowedKeys = methods ? ["id","signature","method"] : categories ?
    (undoCategory ? ["id","signature","category","assigned"] : ["id","signature","category"]) :
    undoNote ? ["id","signature","append","notes"] : ["id","signature","append"];
  const validCategory = value => typeof value==="string" && Boolean(value.trim()) && value.length<=500;
  if (!Array.isArray(entries) || !entries.length || entries.length > 41 ||
      entries.some(e => !e || typeof e !== "object" || Array.isArray(e) ||
        Object.keys(e).some(k => !allowedKeys.includes(k)) ||
        !Number.isSafeInteger(e.id) || e.id <= 0 || typeof e.signature !== "string" ||
        (methods ? !validMethod(e.method) : categories ?
          (undoCategory ? !validCategory(e.assigned) || !(validCategory(e.category) || blankCategory(e.category)) : !validCategory(e.category)) :
          !validAddition(e.append) || (undoNote && !validExistingNote(e.notes)))) ||
      new Set(entries.map(e => e.id)).size !== entries.length)
    fail("Selección o edición no válida.");
  const protectedIds = protectedMethodIds(model.settings);
  const lookup = batchIdentityIndex(model.txns);
  const context = categories ? batchCategoryContext(model) : null;
  const changes = entries.map(entry => {
    const row = lookup.get(entry.id);
    if (!row || methodSignature(row) !== entry.signature ||
        !(methods ? canBatchMethod(row, protectedIds) : categories ? canBatchCategory(row, protectedIds, context) : canBatchNote(row, protectedIds)))
      fail("El grupo cambió o contiene un movimiento protegido. Revisa de nuevo.");
    const field = methods ? "method" : categories ? "name" : "notes";
    const previous = row[field] ?? null;
    const next = methods ? entry.method : categories ? entry.category : undoNote ? entry.notes : appendNote(previous,entry.append);
    if (categories && ((undoCategory && previous !== entry.assigned) ||
        !(context.namesSet.has(next) || (undoCategory && blankCategory(next)))))
      fail("La categoría cambió o no es una categoría variable segura.");

    if (undoNote && appendNote(next,entry.append) !== previous)
      fail("La nota no coincide con el cambio añadido. No se eliminó nada.");
    if (!methods && !categories && !validExistingNote(next)) fail("La nota resultante supera 6000 caracteres. Reduce el texto o edita individualmente.");
    if (previous === next) fail("El grupo incluye un registro sin cambios. Revisa de nuevo.");
    return {row, field, next, previous, addition:entry.append};
  });
  return changes.map(({row,field,next,previous,addition}) => {
    row[field] = next;
    const base = {id:row.id,signature:methodSignature(row)};
    if (methods) return {...base,method:previous};
    if (categories) return undoCategory ? {...base,category:previous} : {...base,category:previous,assigned:next};
    if (undoNote) return {...base,append:addition};
    return {...base,append:addition,notes:previous};
  });
}
