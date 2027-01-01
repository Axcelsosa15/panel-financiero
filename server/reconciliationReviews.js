import { partialTxnIds } from "./partialPlanLinks.js";
import {isTransfer} from "./ledgerRules.js";
import { AMOUNT_MAX } from "./fieldParsers.js";
import { exactTransferCents, transferIdentityKey, duplicateCreationIdentity } from "../src/transferEvidence.js";
import { validDate } from "../src/financialMap.js";
import {isPlanConfirmationPair,normalizePlanConfirmationConflicts} from "./planConfirmationConflicts.js";
/**
 * Persistent, reversible reconciliation decisions. Each event has its own
 * UUID so concurrent offline decisions merge field-by-field instead of replacing
 * the complete history. A reopening cancels only decisions it has observed.
 */
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validId = id => Number.isSafeInteger(id) && id > 0;
// Preserve previous conservative collisions for malformed retained values,
// and also fence equivalent numeric strings such as 02. Never upgrade them.
const identityKey = id => transferIdentityKey(id) ?? String(id);
// Numeric/string aliases are not separate trustworthy identities. Build a
// unique index once for each projection, never select first/last duplicate.
function identityIndex(rows) {
  const counts = new Map(), unique = new Map(), repeated=duplicateCreationIdentity(rows||[]);
  for (const row of rows || []) {
    const key=identityKey(row?.id);
    counts.set(key,(counts.get(key)||0)+1);
    if(validId(row?.id)&&!repeated(row)) unique.set(row.id,row);
  }
  for (const id of unique.keys()) if(counts.get(identityKey(id))!==1) unique.delete(id);
  return { unique, counts };
}
// Keep reconciliation and account widgets on the canonical predicate; a
// retained snake_case transfer must never be treated as an ordinary candidate.
export {isTransfer};
export const hasAmount = t => t.amount != null && t.amount !== "";
export const baseKey = t => JSON.stringify([t.date, t.section, String(t.name || "").trim().toLowerCase(), t.amount]);
export const eligible = t => !isTransfer(t) && t.date && String(t.name || "").trim() && hasAmount(t);
export const hasKnownAccount = (t, accountIds) => t.accountId != null && accountIds.has(t.accountId);
/** El banco los trae como dos filas distintas de la misma cuenta: no son un duplicado. */
export const bankDistinct = (a, b) => Boolean(a.bank && b.bank && a.accountId === b.accountId && a.bank.ref !== b.bank.ref);
/**
 * Un cargo que trajo el banco y un gasto anotado a mano con el mismo importe,
 * a pocos días (PF-AUDIT-085). Suele ser el mismo gasto: el banco lo asienta
 * días después y con otro concepto. Es solo una sospecha para Conciliación;
 * nada se enlaza ni se excluye sin que la persona lo decida.
 */
export const DIAS_BANCO_MANUAL = 7;
const diaNum = iso => validDate(iso) ? Date.parse(iso + "T00:00:00Z") / 86400000 : null;
export function isBankManualPair(a, b, accountIds) {
  if (!a || !b || a.id === b.id || Boolean(a.bank) === Boolean(b.bank)) return false;
  if (isTransfer(a) || isTransfer(b) || !hasAmount(a) || !hasAmount(b)) return false;
  if (baseKey(a) === baseKey(b)) return false; // ya es una coincidencia normal
  if ((a.section === "ingreso") !== (b.section === "ingreso")) return false;
  const ca = exactTransferCents(a.amount), cb = exactTransferCents(b.amount);
  if (ca == null || ca <= 0 || ca !== cb) return false;
  const da = diaNum(a.date), db = diaNum(b.date);
  if (da == null || db == null || Math.abs(da - db) > DIAS_BANCO_MANUAL) return false;
  return !hasKnownAccount(a, accountIds) || !hasKnownAccount(b, accountIds) || a.accountId === b.accountId;
}
/**
 * Los pares banco contra anotado a mano que se enseñan. Para no llenar la
 * lista con un café de $5 que se repite cada día, solo se junta cada cargo con
 * el anotado más cercano en fecha, y al revés (los más cercanos de los dos
 * lados). Orden: fecha del primero, luego ids. Cada par va [id menor, id mayor].
 */
export function bankManualPairs(rows, accountIds) {
  const manual = new Map(), bank = [];
  for (const t of rows || []) {
    if (isTransfer(t) || !hasAmount(t)) continue;
    const day=diaNum(t.date), cents=exactTransferCents(t.amount);
    if (day == null || cents == null || cents <= 0) continue;
    const entry={row:t,day,cents};
    if (t.bank) bank.push(entry);
    else { if (!manual.has(cents)) manual.set(cents, []); manual.get(cents).push(entry); }
  }
  // Busca solamente la ventana civil de +/-7 días por importe. Antes se
  // cruzaban años enteros de compras del mismo precio en cada render.
  for (const list of manual.values()) list.sort((a,b)=>a.day-b.day);
  const lowerBound=(list,day)=>{
    let lo=0,hi=list.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(list[mid].day<day)lo=mid+1;else hi=mid;}
    return lo;
  };
  const candidates = [], best = new Map();
  const keep = (id, d) => { if (!best.has(id) || d < best.get(id)) best.set(id, d); };
  for (const {row:t,day,cents} of bank) {
    const list=manual.get(cents)||[];
    for(let i=lowerBound(list,day-DIAS_BANCO_MANUAL);i<list.length&&list[i].day<=day+DIAS_BANCO_MANUAL;i++){
      const {row:m,day:manualDay}=list[i];
      if (!isBankManualPair(t, m, accountIds)) continue;
      const d = Math.abs(day-manualDay);
      candidates.push({ t, m, d });
      keep("b" + t.id, d); keep("m" + m.id, d);
    }
  }
  return candidates
    .filter(({ t, m, d }) => best.get("b" + t.id) === d && best.get("m" + m.id) === d)
    .map(({ t, m }) => (m.id < t.id ? [m, t] : [t, m]))
    .sort((x, y) => String(x[0].date).localeCompare(String(y[0].date)) || x[0].id - y[0].id || x[1].id - y[1].id);
}
export function isCandidate(a, b, accountIds) {
  return !bankDistinct(a, b) && a.id !== b.id && eligible(a) && eligible(b) && baseKey(a) === baseKey(b) &&
    (!hasKnownAccount(a, accountIds) || !hasKnownAccount(b, accountIds) || a.accountId === b.accountId);
}
const evidence = t => [t.id, t.monthId, t.week ?? null, t.section, t.name ?? null,
  t.date ?? null, t.amount ?? null, t.accountId ?? null, t.time ?? null,
  t.method ?? null, t.notes ?? null, Boolean(t.paid), t.sortOrder ?? null];
export const pairKey = (a, b) => JSON.stringify([a, b].sort((x,y) => x.id - y.id).map(evidence));

export function normalizeReviewEvents(raw, fail = () => {}) {
  if (raw == null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) { fail("Historial de conciliación no válido"); return {}; }
  const out = {};
  for (const [id, event] of Object.entries(raw)) {
    const common = uuid.test(id) && event && typeof event === "object" &&
      typeof event.at === "string" && Number.isFinite(Date.parse(event.at));
    let clean = null;
    if (common && ["distinct","exclude"].includes(event.action) && Array.isArray(event.ids) &&
        event.ids.length === 2 && event.ids.every(validId) && event.ids[0] < event.ids[1] &&
        typeof event.key === "string") {
      try {
        const pair = JSON.parse(event.key);
        if (Array.isArray(pair) && pair.length === 2 && pair.every((row,i) =>
          Array.isArray(row) && row.length === 13 && row[0] === event.ids[i])) {
          if (event.action === "distinct") clean = { action: "distinct", ids: [...event.ids], key: event.key, at: event.at };
          else if (event.ids.includes(event.keepId) && event.ids.includes(event.excludeId) && event.keepId !== event.excludeId &&
              typeof event.reason === "string" && event.reason.trim() && event.reason.length <= 300) {
            clean = { action: "exclude", ids: [...event.ids], key: event.key, at: event.at,
              keepId: event.keepId, excludeId: event.excludeId, reason: event.reason.trim() };
          }
        }
      } catch { /* Invalid evidence must never suppress a candidate. */ }
    }
    if (common && event.action === "reopen" && Array.isArray(event.targets) &&
        event.targets.length > 0 && event.targets.every(id => typeof id === "string" && uuid.test(id))) {
      clean = { action: "reopen", targets: [...new Set(event.targets)], at: event.at };
    }
    if (clean) out[id] = clean;
    else fail("Evento de conciliación no válido");
  }
  return out;
}

/**
 * A purely technical ID remap during a merge must not invalidate a user's
 * confirmed review. Transform only identifier slots in existing evidence;
 * all other fields remain exactly as reviewed, so actual data changes still
 * cause the fingerprint check to fail closed.
 */
export function remapReconciliationReviews(raw, { txns, months, accounts } = {}) {
  const events = normalizeReviewEvents(raw);
  const lookup = (moves,id) => moves?.get(String(id)) ?? moves?.get(id) ?? id;
  return Object.fromEntries(Object.entries(events).map(([id,event]) => {
    if (event.action === "reopen") return [id,event];
    const evidence = JSON.parse(event.key).map(row => {
      const next = [...row];
      next[0] = lookup(txns,next[0]);
      next[1] = lookup(months,next[1]);
      next[7] = lookup(accounts,next[7]);
      return next;
    }).sort((a,b)=>a[0]-b[0]);
    const ids = evidence.map(row=>row[0]);
    return [id,{...event,ids,key:JSON.stringify(evidence),...(event.action==="exclude" ? {
      keepId:lookup(txns,event.keepId),excludeId:lookup(txns,event.excludeId)
    } : {})}];
  }));
}

// SQLite's existing reconciliation_json keeps the UUID event map backwards
// compatible. Store the additional conflict index under a reserved non-UUID
// key; old readers ignore it, and no SQL/schema or Supabase migration is needed.
const CONFIRMATION_KEY="__planConfirmationConflicts";
export function reconciliationStorage(settings={}){
 const reviews=normalizeReviewEvents(settings.reconciliationReviews);
 const conflicts=normalizePlanConfirmationConflicts(settings.planConfirmationConflicts);
 if(!Object.keys(reviews).length&&!Object.keys(conflicts).length)return null;
 return JSON.stringify({...reviews,...(Object.keys(conflicts).length?{[CONFIRMATION_KEY]:conflicts}:{})});
}
export function reconciliationSettings(raw){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return {};
 const { [CONFIRMATION_KEY]: index, ...reviews }=raw;
 const conflicts=normalizePlanConfirmationConflicts(index);
 return {reconciliationReviews:normalizeReviewEvents(reviews),...(Object.keys(conflicts).length?{planConfirmationConflicts:conflicts}:{})};
}

function activeEvents(raw) {
  const events = normalizeReviewEvents(raw);
  const cancelled = new Set(Object.values(events).filter(e => e.action === "reopen").flatMap(e => e.targets));
  return Object.entries(events).filter(([id,e]) => ["distinct","exclude"].includes(e.action) && !cancelled.has(id));
}
export function activeReviewIndex(raw) {
  const active = new Map();
  for (const [id,event] of activeEvents(raw)) {
    if (event.action !== "distinct") continue;
    if (!active.has(event.key)) active.set(event.key, []);
    active.get(event.key).push(id);
  }
  return active;
}
function append(model, event) {
  const events = normalizeReviewEvents(model.settings.reconciliationReviews);
  events[crypto.randomUUID()] = { ...event, at: new Date().toISOString() };
  model.settings.reconciliationReviews = events;
}

/** Only a verified keeper can replace a duplicate. A linked payment stays intact. */
export function exclusionBlocker(keep, exclude, accounts, plans = []) {
  if (!keep || !exclude) return "Falta uno de los registros.";
  const {unique:accountIds,counts} = identityIndex(accounts);
  if (!validId(keep.id) || !validId(exclude.id) ||
      [keep,exclude].some(t => t.accountId != null && (!validId(t.accountId) || (counts.get(identityKey(t.accountId))||0)>1)))
    return "La identidad de un movimiento o cuenta no está confirmada.";
  if (!isCandidate(keep,exclude,accountIds)) return isBankManualPair(keep,exclude,accountIds)
    ? "El cargo del banco y el anotado a mano tienen otra fecha o concepto. Revísalos antes de excluir."
    : "Ya no son movimientos comparables.";
  if (keep.name !== exclude.name) return "Iguala exactamente el concepto antes de excluir; el presupuesto y las deudas usan ese nombre.";
  if ([keep,exclude].some(t=>t.paid!=null && ![0,1,true,false].includes(t.paid))) return "La marca de pago requiere confirmación.";
  if (exclude.paid && !keep.paid) return "Conserva el registro marcado como pagado o corrige su estado primero.";
  if (!hasKnownAccount(keep,accountIds)) return "El registro que conservas necesita una cuenta válida.";
  if (keep.monthId !== exclude.monthId || keep.week !== exclude.week) return "Los registros pertenecen a periodos distintos; corrige su periodo primero.";
  if (!validDate(keep.date) || !validDate(exclude.date)) return "La fecha no es válida para excluir.";
  if (!["ingreso","fijo","variable","ahorro","deuda"].includes(exclude.section) ||
      [keep,exclude].some(t => {const cents=exactTransferCents(t.amount);return cents==null||cents<=0||cents>AMOUNT_MAX*100;}))
    return "El importe o la sección no son válidos para excluir.";
  if ((plans || []).some(p => [p.paidTxnId,p.paid_txn_id,...partialTxnIds(p)].some(id=>id!=null && identityKey(id)===identityKey(exclude.id)))) return "Este registro confirma el pago de un plan. Conserva ese pago o corrige su vínculo.";
  return null;
}

/**
 * Effective ledger: validated exclusions never mutate the underlying rows.
 * Conflicting offline decisions are disabled, never resolved by deleting money.
 * A keeper can justify several exclusions; an excluded row cannot be a keeper.
 */
export function resolveExclusions(model) {
  const rows = model.txns || [];
  const {unique:byId} = identityIndex(rows);
  const events = activeEvents(model.settings?.reconciliationReviews);
  const distinctKeys = new Set(events.filter(([,e])=>e.action === "distinct").map(([,e])=>e.key));
  const grouped = new Map();
  for (const [id,event] of events) {
    if (event.action !== "exclude") continue;
    const groupKey = JSON.stringify([event.key,event.keepId,event.excludeId]);
    if (!grouped.has(groupKey)) {
      const keep = byId.get(event.keepId) || null, exclude = byId.get(event.excludeId) || null;
      const blocker = !keep || !exclude || pairKey(keep,exclude) !== event.key
        ? "La evidencia cambió o ya no está disponible."
        : exclusionBlocker(keep,exclude,model.accounts,model.plans);
      grouped.set(groupKey,{...event,eventIds:[],keep,exclude,status:blocker ? "stale" : "active",blocker});
    }
    grouped.get(groupKey).eventIds.push(id);
  }
  const records = [...grouped.values()];
  const valid = records.filter(e=>e.status === "active");
  const keepers = new Set(valid.map(e=>e.keepId));
  const exclusionsById = new Map();
  for (const e of valid) {
    if (!exclusionsById.has(e.excludeId)) exclusionsById.set(e.excludeId,new Set());
    exclusionsById.get(e.excludeId).add(e.keepId);
  }
  const excluded = new Set(exclusionsById.keys());
  const conflictKeys = new Set();
  for (const e of valid) {
    if (distinctKeys.has(e.key) || keepers.has(e.excludeId) || excluded.has(e.keepId) ||
        exclusionsById.get(e.excludeId).size > 1) {
      e.status = "conflict";
      e.blocker = "Decisiones incompatibles entre dispositivos. Ambos registros vuelven a contar hasta resolverlas.";
      conflictKeys.add(e.key);
    }
  }
  const excludedIds = new Set(records.filter(e=>e.status === "active").map(e=>e.excludeId));
  return { records, excludedIds, conflictKeys, effectiveTxns: rows.filter(t=>!excludedIds.has(t.id)) };
}

/** Re-check the pair against current data, rather than trusting stale UI. */
export function applyDuplicateReview(model, body, fail) {
  const { action, ids, key, keepId, excludeId, eventIds } = body || {};
  if (action === "restore") {
    if (!Array.isArray(eventIds) || !eventIds.length || !eventIds.every(id=>typeof id === "string" && uuid.test(id)))
      return fail("Exclusión no válida");
    const requested = new Set(eventIds);
    // Cancelling one side of a conflict must not silently activate another side.
    const conflicts = resolveExclusions(model).records.filter(e=>e.status === "conflict");
    const idsInConflict = new Set(conflicts.filter(e=>e.eventIds.some(id=>requested.has(id))).flatMap(e=>e.ids));
    let changed = true;
    while (changed) {
      changed = false;
      for (const e of conflicts) if (e.ids.some(id=>idsInConflict.has(id))) {
        for (const id of e.ids) if (!idsInConflict.has(id)) { idsInConflict.add(id); changed = true; }
        for (const id of e.eventIds) requested.add(id);
      }
    }
    const targets = activeEvents(model.settings.reconciliationReviews).filter(([id,e])=>e.action === "exclude" && requested.has(id)).map(([id])=>id);
    if (targets.length) append(model,{ action:"reopen", targets });
    return;
  }
  if (!["distinct","reopen","exclude"].includes(action) || !Array.isArray(ids) ||
      ids.length !== 2 || !ids.every(validId) || ids[0] === ids[1] || typeof key !== "string")
    return fail("Decisión de conciliación no válida");
  const {unique:byId} = identityIndex(model.txns);
  const a = byId.get(ids[0]);
  const b = byId.get(ids[1]);
  const {unique:accountIds} = identityIndex(model.accounts);
  if (!a || !b || (!isCandidate(a,b,accountIds)&&!isBankManualPair(a,b,accountIds)&&!isPlanConfirmationPair(model.settings.planConfirmationConflicts,a,b)) || pairKey(a,b) !== key)
    return fail("La coincidencia cambió. Actualiza la revisión antes de decidir.", 409);
  const targets = activeReviewIndex(model.settings.reconciliationReviews).get(key) || [];
  const projection = resolveExclusions(model);
  if (action === "exclude") {
    const keep = [a,b].find(t=>t.id===keepId), exclude = [a,b].find(t=>t.id===excludeId);
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (!keep || !exclude || keepId === excludeId || !reason || reason.length > 300) return fail("Selecciona los dos registros y escribe un motivo.");
    const blocker = exclusionBlocker(keep,exclude,model.accounts,model.plans);
    if (blocker) return fail(blocker,409);
    if (targets.length) return fail("Primero reabre la decisión de que son distintos.",409);
    const related = projection.records.filter(e=>e.status !== "stale" && (e.keepId === excludeId || e.excludeId === keepId || e.excludeId === excludeId));
    if (related.length) {
      if (related.every(e=>e.status === "active" && e.key === key && e.keepId === keepId && e.excludeId === excludeId)) return;
      return fail("Existe una exclusión relacionada. Restáurala antes de continuar.",409);
    }
    append(model,{action,ids:[...ids].sort((a,b)=>a-b),key,keepId,excludeId,reason});
    return;
  }
  if (action === "distinct" && (projection.excludedIds.has(a.id) || projection.excludedIds.has(b.id) || projection.conflictKeys.has(key)))
    return fail("Primero resuelve la exclusión relacionada.",409);
  if (action === "distinct" && !targets.length)
    append(model, { action, ids: [...ids].sort((a,b) => a-b), key });
  if (action === "reopen" && projection.conflictKeys.has(key)) return fail("Cancela las exclusiones en conflicto primero.",409);
  if (action === "reopen" && targets.length)
    append(model, { action, targets });
}

/** A deleted transaction cannot confer its previous review to a reused ID. */
export function invalidateDeletedReviews(model, ids) {
  const deleted = new Set(ids);
  if(model.settings.planConfirmationConflicts){
    const conflicts=normalizePlanConfirmationConflicts(model.settings.planConfirmationConflicts);
    for(const [key,event] of Object.entries(conflicts))if(event.ids.some(id=>deleted.has(id)))delete conflicts[key];
    if(Object.keys(conflicts).length)model.settings.planConfirmationConflicts=conflicts;
    else delete model.settings.planConfirmationConflicts;
  }
  const targets = activeEvents(model.settings.reconciliationReviews)
    .filter(([,e]) => e.ids.some(id => deleted.has(id))).map(([id]) => id);
  if (targets.length) append(model, { action: "reopen", targets });
}
