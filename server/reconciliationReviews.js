/**
 * Persistent, non-financial reconciliation decisions. Each event has its own
 * UUID so concurrent offline decisions merge field-by-field instead of replacing
 * the complete history. A reopening cancels only decisions it has observed.
 */
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validId = id => Number.isSafeInteger(id) && id > 0;
export const isTransfer = t => t.section === "transferencia" || t.transferGroupId != null;
export const hasAmount = t => t.amount != null && t.amount !== "";
export const baseKey = t => JSON.stringify([t.date, t.section, String(t.name || "").trim().toLowerCase(), t.amount]);
export const eligible = t => !isTransfer(t) && t.date && String(t.name || "").trim() && hasAmount(t);
export const hasKnownAccount = (t, accountIds) => t.accountId != null && accountIds.has(t.accountId);
export function isCandidate(a, b, accountIds) {
  return a.id !== b.id && eligible(a) && eligible(b) && baseKey(a) === baseKey(b) &&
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
    if (common && event.action === "distinct" && Array.isArray(event.ids) &&
        event.ids.length === 2 && event.ids.every(validId) && event.ids[0] < event.ids[1] &&
        typeof event.key === "string") {
      try {
        const pair = JSON.parse(event.key);
        if (Array.isArray(pair) && pair.length === 2 && pair.every((row,i) =>
          Array.isArray(row) && row.length === 13 && row[0] === event.ids[i])) {
          clean = { action: "distinct", ids: [...event.ids], key: event.key, at: event.at };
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

function activeEvents(raw) {
  const events = normalizeReviewEvents(raw);
  const cancelled = new Set(Object.values(events).filter(e => e.action === "reopen").flatMap(e => e.targets));
  return Object.entries(events).filter(([id,e]) => e.action === "distinct" && !cancelled.has(id));
}
export function activeReviewIndex(raw) {
  const active = new Map();
  for (const [id,event] of activeEvents(raw)) {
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

/** Re-check the pair against current data, rather than trusting stale UI. */
export function applyDuplicateReview(model, body, fail) {
  const { action, ids, key } = body || {};
  if (!["distinct","reopen"].includes(action) || !Array.isArray(ids) ||
      ids.length !== 2 || !ids.every(validId) || ids[0] === ids[1] || typeof key !== "string")
    return fail("Decisión de conciliación no válida");
  const a = model.txns.find(t => t.id === ids[0]);
  const b = model.txns.find(t => t.id === ids[1]);
  const accountIds = new Set(model.accounts.map(a => a.id));
  if (!a || !b || !isCandidate(a,b,accountIds) || pairKey(a,b) !== key)
    return fail("La coincidencia cambió. Actualiza la revisión antes de decidir.", 409);
  const targets = activeReviewIndex(model.settings.reconciliationReviews).get(key) || [];
  if (action === "distinct" && !targets.length)
    append(model, { action, ids: [...ids].sort((a,b) => a-b), key });
  if (action === "reopen" && targets.length)
    append(model, { action, targets });
}

/** A deleted transaction cannot confer its previous review to a reused ID. */
export function invalidateDeletedReviews(model, ids) {
  const deleted = new Set(ids);
  const targets = activeEvents(model.settings.reconciliationReviews)
    .filter(([,e]) => e.ids.some(id => deleted.has(id))).map(([id]) => id);
  if (targets.length) append(model, { action: "reopen", targets });
}
