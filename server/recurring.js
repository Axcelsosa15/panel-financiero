/**
 * Movimientos recurrentes y plantillas.
 *
 * Un recurrente (mensual, cada dos semanas o semanal) no entra al libro solo:
 * al abrir un mes el panel propone borradores. Hasta que la persona confirma,
 * ningún total cambia. Una plantilla solo rellena Gasto rápido.
 *
 * Las reglas viven aquí para que SQLite y el almacén del navegador apliquen
 * las mismas. No toca finance.js: los borradores no son movimientos.
 */
import { optionalUserAmount as optionalAmount, optionalAmount as storedAmount, optionalDate, optionalText, SECTIONS } from "./fieldParsers.js";
import { asDate, weekOf } from "./finance.js";
import { nextIdAbove } from "./plansJournal.js";
import { isTransfer } from "./ledgerRules.js";

export const RECURRING_KINDS = new Set(["recurring", "template"]);
export const RECURRING_CADENCES = new Set(["monthly", "biweekly", "weekly"]);
export const DRAFT_STATUSES = new Set(["pending", "confirmed", "skipped"]);

const defaultFail = (message) => {
  throw new Error(message);
};

function cents(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function isoDate(year, month, day) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

function addDays(iso, days) {
  const [year, month, day] = String(iso).split("-").map(Number);
  const next = new Date(year, month - 1, day + days);
  return isoDate(next.getFullYear(), next.getMonth() + 1, next.getDate());
}

function validIso(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

// Display may represent damaged stored evidence as unknown; it must not
// round or manufacture money. Writes and imports validate the raw fields.
function displayedAmount(value) {
  try { return storedAmount(value,defaultFail); } catch { return null; }
}
function checkedStoredAmount(value,fail) {
  const amount=storedAmount(value,message=>{fail(`Monto recurrente: ${message}`);throw new Error(message);});
  if(!(amount>0))fail("Monto recurrente no válido");
  return amount;
}
function checkedCivilDate(raw,fail) {
  if(!validIso(raw))fail("Fecha recurrente no válida");
  return raw;
}
function checkedDraft(raw,index,model,fail) {
  if(!DRAFT_STATUSES.has(raw?.status)||!SECTIONS.has(raw?.section))fail("Estado o sección de borrador recurrente no válido");
  const draft={...normalizeDraft(raw,index),amount:checkedStoredAmount(raw.amount,fail),date:checkedCivilDate(raw.date,fail)};
  if(draft.status==="confirmed"){
    if(!Number.isSafeInteger(draft.txnId)||(model.txns||[]).filter(row=>row.id===draft.txnId&&!isTransfer(row)).length!==1)fail("Borrador recurrente: movimiento confirmado no válido");
  }else if(draft.txnId!=null)fail("Borrador recurrente: enlace al movimiento no válido");
  return draft;
}

function nextId(rows) {
  return nextIdAbove((rows || []).reduce((max, row) => Math.max(max, Number(row.id) || 0), 0));
}

function creationIdOf(item) {
  return typeof item?.creationId === "string" && /^[a-f0-9]{32}$/.test(item.creationId) ? item.creationId : undefined;
}

// Identidad de operación, no un secreto: una regla aleatoria de 128 bits y
// una fecha civil identifican una ocurrencia aunque cambien los IDs locales.
export function occurrenceIdentity(rule, date, kind) {
  const identity = creationIdOf(rule);
  if (!identity || !validIso(date)) return undefined;
  const mask = (BigInt(kind === "draft" ? 1 : 2) << 64n) | BigInt(date.replaceAll("-", ""));
  return (BigInt("0x" + identity) ^ mask).toString(16).padStart(32, "0");
}

/** Día 31 en un mes corto cae en el último día de ese mes. */
export function clampDay(year, month, day) {
  const last = daysInMonth(year, month);
  const wanted = Number(day);
  if (!Number.isInteger(wanted) || wanted < 1) return 1;
  return Math.min(last, wanted);
}

export function normalizeRecurring(item, index = 0) {
  const kind = RECURRING_KINDS.has(item?.kind) ? item.kind : "template";
  const cadence = kind === "recurring" && RECURRING_CADENCES.has(item?.cadence) ? item.cadence : (kind === "recurring" ? "monthly" : null);
  const startDate = validIso(item?.startDate) ? item.startDate : null;
  const dayOfMonth = Number.isInteger(Number(item?.dayOfMonth)) && Number(item.dayOfMonth) >= 1 && Number(item.dayOfMonth) <= 31
    ? Number(item.dayOfMonth)
    : (startDate ? Number(startDate.slice(-2)) : null);
  return {
    id: Number(item?.id ?? index + 1),
    ...(creationIdOf(item) ? { creationId: item.creationId } : {}),
    kind,
    cadence,
    name: String(item?.name || "").trim(),
    amount: displayedAmount(item?.amount),
    section: SECTIONS.has(item?.section) ? item.section : "variable",
    category: item?.category == null || item?.category === "" ? null : String(item.category),
    notes: item?.notes == null || item?.notes === "" ? null : String(item.notes),
    method: item?.method == null || item?.method === "" ? null : String(item.method),
    accountId: item?.accountId == null || item?.accountId === "" ? null : Number(item.accountId),
    startDate,
    dayOfMonth: kind === "recurring" ? dayOfMonth : null,
    weekday: item?.weekday == null || item?.weekday === "" ? null : Number(item.weekday),
    active: item?.active === false || item?.active === 0 ? false : true,
    sortOrder: Number(item?.sortOrder ?? index + 1),
  };
}

export function normalizeDraft(item, index = 0) {
  return {
    id: Number(item?.id ?? index + 1),
    ...(creationIdOf(item) ? { creationId: item.creationId } : {}),
    recurringId: Number(item?.recurringId),
    monthId: Number(item?.monthId),
    txnId: item?.txnId == null || item?.txnId === "" ? null : Number(item.txnId),
    date: validIso(item?.date) ? item.date : null,
    amount: displayedAmount(item?.amount),
    section: SECTIONS.has(item?.section) ? item.section : "variable",
    name: item?.name == null || item?.name === "" ? null : String(item.name),
    notes: item?.notes == null || item?.notes === "" ? null : String(item.notes),
    method: item?.method == null || item?.method === "" ? null : String(item.method),
    accountId: item?.accountId == null || item?.accountId === "" ? null : Number(item.accountId),
    status: DRAFT_STATUSES.has(item?.status) ? item.status : null,
    sortOrder: Number(item?.sortOrder ?? index + 1),
  };
}

function readRuleFields(body, fail) {
  const kind = body.kind === "recurring" ? "recurring" : "template";
  let cadence = null;
  if (kind === "recurring") {
    const value = String(body.cadence || "");
    if (!RECURRING_CADENCES.has(value)) fail("Elige cada cuánto se repite: mensual, cada dos semanas o semanal.");
    cadence = value;
  }
  const name = optionalText(body.name) || optionalText(body.category);
  if (!name) fail("Ponle un nombre a la plantilla o al recurrente.");
  const amount = optionalAmount(body.amount, fail);
  if (!(amount > 0)) fail("El monto tiene que ser mayor que cero.");
  const section = SECTIONS.has(body.section) ? body.section : "variable";
  const startDate = optionalDate(body.startDate ?? body.date, fail);
  if (kind === "recurring" && !startDate) fail("El recurrente necesita la fecha de inicio.");
  const dayOfMonth = kind === "recurring"
    ? (body.dayOfMonth == null || body.dayOfMonth === "" ? Number(startDate.slice(-2)) : Number(body.dayOfMonth))
    : null;
  if (kind === "recurring" && (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31)) {
    fail("El día del mes tiene que estar entre 1 y 31.");
  }
  return {
    kind,
    cadence,
    name,
    amount,
    section,
    category: optionalText(body.category),
    notes: optionalText(body.notes),
    method: optionalText(body.method),
    accountId: body.accountId == null || body.accountId === "" ? null : Number(body.accountId),
    startDate,
    dayOfMonth,
    weekday: startDate ? asDate(startDate).getDay() : null,
    active: body.active === false ? false : true,
  };
}

export function addRecurring(list, body = {}, fail) {
  if (typeof fail !== "function") fail = defaultFail;
  const fields = readRuleFields(body, fail);
  if (fields.accountId != null && !Number.isInteger(fields.accountId)) fail("Cuenta no válida");
  const sortOrder = (list || []).reduce((max, row) => Math.max(max, row.sortOrder || 0), 0) + 1;
  return [...(list || []), { id: nextId(list), creationId: Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, "0")).join(""), ...fields, sortOrder }];
}

/** Guarda la regla del movimiento que se acaba de registrar. La primera
 * ocurrencia queda vinculada por ID, nunca por parecido de importe/nombre.
 * El llamador guarda libro y regla dentro de una sola transacción.
 * @param {any[]} recurring
 * @param {any[]} recurringDrafts
 * @param {string} mode
 * @param {any} txn
 * @param {(message: string) => void} fail
 */
export function captureRecurring(recurring, recurringDrafts, mode, txn, fail = defaultFail) {
  if (mode == null || mode === "") return null;
  if (mode !== "template" && !RECURRING_CADENCES.has(mode)) fail("Elige una frecuencia válida.");
  const kind = mode === "template" ? "template" : "recurring";
  const next = addRecurring(recurring || [], {
    kind, cadence: kind === "recurring" ? mode : null,
    name: txn.name || txn.notes || (txn.section === "ingreso" ? "Ingreso" : "Gasto"),
    amount: txn.amount, section: txn.section, category: txn.name,
    notes: txn.notes, method: txn.method, accountId: txn.accountId,
    startDate: txn.date,
  }, fail);
  const rule = next.at(-1);
  const drafts = recurringDrafts || [];
  if (kind === "template") return { recurring:next, recurringDrafts:drafts };
  if (!Number.isSafeInteger(txn.id) || !Number.isSafeInteger(txn.monthId)) fail("No se pudo vincular el movimiento a la regla.");
  const draft = {
    id:nextId(drafts), creationId:occurrenceIdentity(rule, txn.date, "draft"),
    recurringId:rule.id, monthId:txn.monthId, txnId:txn.id, date:txn.date,
    amount:txn.amount, section:txn.section, name:txn.name,
    notes:txn.notes, method:txn.method, accountId:txn.accountId,
    status:"confirmed", sortOrder:drafts.reduce((max, row) => Math.max(max, row.sortOrder || 0), 0)+1,
  };
  return { recurring:next, recurringDrafts:[...drafts,draft] };
}

export function updateRecurring(list, id, body = {}, fail) {
  if (typeof fail !== "function") fail = defaultFail;
  const index = (list || []).findIndex((row) => row.id === Number(id));
  if (index < 0) fail("No encontré ese recurrente o plantilla");
  const current = list[index];
  const next = { ...current };
  if ("active" in body) next.active = body.active !== false;
  if ("name" in body) {
    const name = optionalText(body.name);
    if (!name) fail("Ponle un nombre a la plantilla o al recurrente.");
    next.name = name;
  }
  if ("amount" in body) {
    const amount = optionalAmount(body.amount, fail);
    if (!(amount > 0)) fail("El monto tiene que ser mayor que cero.");
    next.amount = amount;
  }
  if ("notes" in body) next.notes = optionalText(body.notes);
  if ("method" in body) next.method = optionalText(body.method);
  if ("cadence" in body && current.kind === "recurring") {
    if (!RECURRING_CADENCES.has(String(body.cadence))) fail("Elige cada cuánto se repite: mensual, cada dos semanas o semanal.");
    next.cadence = body.cadence;
  }
  const copy = [...list];
  copy[index] = next;
  return copy;
}

/**
 * Tras editar un recurrente (AUD-029): los borradores pendientes de esa regla
 * que ya no le corresponden (otra cadencia, regla pausada) se quitan, y los
 * que siguen valiendo toman el monto, la nota y el método nuevos. Nunca toca
 * los confirmados ni los saltados. Devuelve cuántos cambió.
 */
export function reconcilePendingDrafts(model, id) {
  const rule = (model.recurring || []).find((row) => row.id === Number(id));
  if (!rule || rule.kind !== "recurring" || !Array.isArray(model.recurringDrafts)) return 0;
  const months = new Map((model.months || []).map((month) => [month.id, month]));
  let changed = 0;
  const kept = [];
  for (const draft of model.recurringDrafts) {
    if (Number(draft.recurringId) !== rule.id || draft.status !== "pending") { kept.push(draft); continue; }
    const month = months.get(Number(draft.monthId));
    if (!month) { kept.push(draft); continue; }
    if (!occurrencesInMonth(rule, month.year, month.month).includes(draft.date)) { changed += 1; continue; }
    const next = { ...draft, amount: rule.amount, notes: rule.notes ?? null, method: rule.method ?? null };
    if (next.amount !== draft.amount || next.notes !== (draft.notes ?? null) || next.method !== (draft.method ?? null)) changed += 1;
    kept.push(next);
  }
  if (changed) model.recurringDrafts = kept;
  return changed;
}

export function removeRecurring(list, id, fail) {
  if (typeof fail !== "function") fail = defaultFail;
  const next = (list || []).filter((row) => row.id !== Number(id));
  if (next.length === (list || []).length) fail("No encontré ese recurrente o plantilla");
  return next;
}

/** Fechas de un recurrente que caen dentro de un mes civil. */
export function occurrencesInMonth(rule, year, month) {
  if (!rule || rule.kind !== "recurring" || rule.active === false) return [];
  if (!RECURRING_CADENCES.has(rule.cadence) || !validIso(rule.startDate)) return [];
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return [];
  const last = daysInMonth(year, month);
  const monthStart = isoDate(year, month, 1);
  const monthEnd = isoDate(year, month, last);
  if (rule.cadence === "monthly") {
    const date = isoDate(year, month, clampDay(year, month, rule.dayOfMonth || Number(rule.startDate.slice(-2))));
    return date >= rule.startDate ? [date] : [];
  }
  const step = rule.cadence === "weekly" ? 7 : 14;
  const dates = [];
  let cursor = rule.startDate;
  while (cursor < monthStart) cursor = addDays(cursor, step);
  while (cursor <= monthEnd) {
    if (cursor >= rule.startDate && cursor >= monthStart) dates.push(cursor);
    cursor = addDays(cursor, step);
  }
  return dates;
}

/**
 * Crea los borradores que falten para un mes. No toca movimientos ni totales.
 * Un borrador ya confirmado o saltado no se vuelve a proponer.
 */
export function proposeDrafts(model, monthId, fail) {
  if (typeof fail !== "function") fail = defaultFail;
  const month = (model.months || []).find((row) => row.id === Number(monthId));
  if (!month) fail("No encontré ese mes");
  if (month.kind === "history") return 0;
  const sourceRules=Array.isArray(model.recurring)?model.recurring:[];
  const sourceDrafts=Array.isArray(model.recurringDrafts)?model.recurringDrafts:[];
  // Validate every relevant raw row before proposing any new draft.
  const rules=sourceRules.map(raw=>{
    const rule=normalizeRecurring(raw);
    if(rule.active&&(!RECURRING_KINDS.has(raw?.kind)||!SECTIONS.has(raw?.section)||!rule.name||
       (raw.kind==="recurring"&&!RECURRING_CADENCES.has(raw.cadence))))fail("Regla recurrente no válida");
    return rule.kind==="recurring"&&rule.active
      ? {...rule,amount:checkedStoredAmount(raw.amount,fail),startDate:checkedCivilDate(raw.startDate,fail)} : rule;
  });
  for(const [index,raw] of sourceDrafts.entries())if(Number(raw.monthId)===month.id)checkedDraft(raw,index,model,fail);
  if(!Array.isArray(model.recurring)) model.recurring=[];
  if(!Array.isArray(model.recurringDrafts)) model.recurringDrafts=[];
  let created = 0;
  for (const rule of rules) {
    if (rule.kind !== "recurring" || !rule.active) continue;
    for (const date of occurrencesInMonth(rule, month.year, month.month)) {
      const exists = model.recurringDrafts.some((draft) => Number(draft.recurringId) === rule.id && draft.date === date);
      if (exists) continue;
      if (recordedOccurrence(model, rule, date)) continue;
      const sortOrder = model.recurringDrafts.reduce((max, row) => Math.max(max, row.sortOrder || 0), 0) + 1;
      model.recurringDrafts.push({
        id: nextId(model.recurringDrafts),
        ...(occurrenceIdentity(rule, date, "draft") ? { creationId: occurrenceIdentity(rule, date, "draft") } : {}),
        recurringId: rule.id,
        monthId: month.id,
        txnId: null,
        date,
        amount: rule.amount,
        section: rule.section,
        name: rule.category,
        notes: rule.notes,
        method: rule.method,
        accountId: rule.accountId,
        status: "pending",
        sortOrder,
      });
      created += 1;
    }
  }
  return created;
}

// Coincidir en cuenta, fecha, nombre y cantidad es solo una pista: dos
// obligaciones independientes pueden costar exactamente lo mismo. Suprimir
// solo cuando la identidad estable demuestra la ocurrencia ya registrada.
function recordedOccurrence(model, rule, date) {
  const identity = occurrenceIdentity(rule, date, "txn");
  if (!identity) return false;
  const matches = (model.txns || []).filter(row=>creationIdOf(row)===identity);
  return matches.length===1 && matches[0].date===date && !isTransfer(matches[0]);
}

function possibleRecorded(txns, draft) {
  return txns.some(txn=>txn && !isTransfer(txn) && txn.date===draft.date &&
    typeof txn.amount==="number" && Number.isFinite(txn.amount) && Math.abs(txn.amount*100-Math.round(txn.amount*100))<1e-5 &&
    cents(txn.amount)===draft.amount && txn.section===draft.section &&
    (txn.accountId ?? null)===(draft.accountId ?? null) && (txn.name||null)===(draft.name||null));
}

export function pendingDraftsForMonth(model, monthId) {
  const txns=Array.isArray(model.txns)?model.txns:(model.ledger || []).flatMap(block=>block.transactions||[]);
  return (model.recurringDrafts || [])
    .map((row, index) => normalizeDraft(row, index))
    .filter((draft) => draft.monthId === Number(monthId) && draft.status === "pending" && draft.date)
    .map(draft=>{
      const matches=(model.recurring||[]).filter(rule=>rule.id===draft.recurringId);
      return {...draft,displayName:draft.name || (matches.length===1 ? matches[0].name : null) || draft.notes || "Recurrente",possibleRecorded:possibleRecorded(txns,draft)};
    });
}

function monthForDate(model, iso) {
  const [year, month] = String(iso).split("-").map(Number);
  const candidates = (model.months || []).filter((row) => row.year === year && row.month === month);
  return candidates.find((row) => row.kind === "plan") || candidates[0] || null;
}

/** Confirma un borrador: crea UN movimiento real y deja el borrador enlazado. */
export function confirmDraft(model, draftId, fail) {
  if (typeof fail !== "function") fail = defaultFail;
  const drafts = Array.isArray(model.recurringDrafts) ? model.recurringDrafts : [];
  const index = drafts.findIndex((row) => row.id === Number(draftId));
  if (index < 0) fail("No encontré ese borrador");
  const draft = checkedDraft(drafts[index],index,model,fail);
  if (draft.status !== "pending") fail("Ese borrador ya se resolvió");
  if (!draft.date || !(draft.amount > 0)) fail("El borrador no tiene fecha o monto");
  const month = monthForDate(model, draft.date) || (model.months || []).find((row) => row.id === draft.monthId);
  if (!month) fail("No hay un mes creado para esa fecha.");
  const week = weekOf(asDate(draft.date), month.year, month.month) || 1;
  const sortOrder = Math.max(0, ...(model.txns || [])
    .filter((row) => row.monthId === month.id && row.week === week && row.section === draft.section)
    .map((row) => row.sortOrder || 0)) + 1;
  const rules = (model.recurring || []).filter(row => row.id === draft.recurringId);
  if(rules.length!==1||rules[0].kind!=="recurring")fail("Borrador recurrente sin regla válida");
  const rule=rules[0];
  const creationId = occurrenceIdentity(rule, draft.date, "txn");
  if(creationId&&(model.txns||[]).some(row=>row.creationId===creationId))fail("Esa ocurrencia recurrente ya tiene un movimiento. Revisa el borrador.");
  const txn = {
    id: nextId(model.txns),
    ...(creationId ? { creationId } : {}),
    monthId: month.id,
    week,
    section: draft.section,
    name: draft.name,
    date: draft.date,
    time: null,
    mood: null,
    amount: draft.amount,
    notes: draft.notes,
    paid: draft.section === "fijo" ? 1 : null,
    method: draft.method,
    sortOrder,
    accountId: draft.accountId,
    transferGroupId: null,
    transferLeg: null,
  };
  model.txns = [...(model.txns || []), txn];
  drafts[index] = { ...drafts[index], status: "confirmed", txnId: txn.id, monthId: month.id };
  model.recurringDrafts = drafts;
  return txn;
}

export function skipDraft(model, draftId, fail) {
  if (typeof fail !== "function") fail = defaultFail;
  const drafts = Array.isArray(model.recurringDrafts) ? model.recurringDrafts : [];
  const index = drafts.findIndex((row) => row.id === Number(draftId));
  if (index < 0) fail("No encontré ese borrador");
  const draft = drafts[index];
  if (draft.status !== "pending") fail("Ese borrador ya se resolvió");
  drafts[index] = { ...draft, status: "skipped" };
  model.recurringDrafts = drafts;
  return drafts[index];
}

/**
 * Sugerencias para la sección Repetir de Gasto rápido: plantillas guardadas,
 * recurrentes activos y los últimos movimientos frecuentes.
 * @param {object} model
 * @param {{ today?: string, limit?: number }} [opts]
 */
export function repeatSuggestions(model, opts = {}) {
  const { today, limit = 6 } = opts;
  const rules = (model?.recurring || []).filter(row=>RECURRING_KINDS.has(row.kind)&&SECTIONS.has(row.section)&&(row.kind!=="recurring"||RECURRING_CADENCES.has(row.cadence))).map((row, index) => normalizeRecurring(row, index)).filter((row) => row.active && row.amount > 0);
  const templates = rules.filter((row) => row.kind === "template");
  const recurrings = rules.filter((row) => row.kind === "recurring");
  const seen = new Set();
  const out = [];
  const push = (item) => {
    const key = `${item.section}:${item.name}:${item.amount}:${String(item.notes || "").toLowerCase()}`;
    if (seen.has(key) || out.length >= limit) return;
    seen.add(key);
    out.push(item);
  };
  for (const row of templates) {
    push({
      source: "template",
      id: row.id,
      name: row.name,
      amount: row.amount,
      section: row.section,
      category: row.category,
      notes: row.notes,
      method: row.method,
      accountId: row.accountId,
    });
  }
  for (const row of recurrings) {
    push({
      source: "recurring",
      id: row.id,
      name: row.name,
      amount: row.amount,
      section: row.section,
      category: row.category,
      notes: row.notes,
      method: row.method,
      accountId: row.accountId,
      cadence: row.cadence,
    });
  }
  const txns = [...(model?.txns || [])]
    .filter((txn) => txn && SECTIONS.has(txn.section) && !isTransfer(txn) && validIso(txn.date) && (!today || txn.date <= today))
    .map(txn=>({...txn,amount:displayedAmount(txn.amount)}))
    .filter(txn=>txn.amount>0)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || (b.id || 0) - (a.id || 0));
  const counts = new Map();
  for (const txn of txns) {
    const key = `${txn.section}:${txn.name || ""}:${txn.amount}:${String(txn.notes || "").trim().toLowerCase()}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  for (const txn of txns) {
    const key = `${txn.section}:${txn.name || ""}:${txn.amount}:${String(txn.notes || "").trim().toLowerCase()}`;
    if ((counts.get(key) || 0) < 2 && out.length >= Math.min(3, limit)) continue;
    push({
      source: "recent",
      id: txn.id,
      name: txn.name || txn.notes || (txn.section === "ingreso" ? "Ingreso" : "Gasto"),
      amount: txn.amount,
      section: txn.section,
      category: txn.name,
      notes: txn.notes,
      method: txn.method,
      accountId: txn.accountId,
    });
  }
  return out;
}

export function dropDraftsForMonth(model, monthId) {
  if (!Array.isArray(model.recurringDrafts)) return;
  model.recurringDrafts = model.recurringDrafts.filter((draft) => Number(draft.monthId) !== Number(monthId));
}
