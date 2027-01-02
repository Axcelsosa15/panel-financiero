/** Client-only Mes / Semana / Día txn filter helpers. */

import { exactTransferCents } from "./transferEvidence.js";
import { AMOUNT_MAX } from "../server/fieldParsers.js";
import { isTransfer, FLOW_SECTIONS } from "../server/ledgerRules.js";
import { emptyLedgerFilter, leerLedgerFilter } from "../server/ledgerViewsSettings.js";

export { emptyLedgerFilter };

export function txnMatchesQuery(txn, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return true;
  const hay = [txn.name, txn.notes, txn.method, txn.section, txn.date, txn.amount]
    .filter((value) => value != null && value !== "")
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

export function txnMatchesSection(txn, sectionId) {
  if (!sectionId || sectionId === "all") return true;
  if (sectionId === "transferencia") {
    return isTransfer(txn) || txn.transferLeg != null || txn.transfer_leg != null;
  }
  return txn.section === sectionId;
}

function monthRank(months) {
  const ordered = [...(months || [])].sort((a, b) =>
    (Number(a.year) - Number(b.year)) || (Number(a.month) - Number(b.month)) || (Number(a.id) - Number(b.id)));
  return new Map(ordered.map((month, index) => [month.id, index]));
}

function inMonthRange(txn, filter, ranks) {
  if (filter.fromMonthId == null && filter.toMonthId == null) return true;
  const rank = ranks.get(txn.monthId);
  if (rank == null) return false;
  if (filter.fromMonthId != null) {
    const from = ranks.get(filter.fromMonthId);
    if (from == null || rank < from) return false;
  }
  if (filter.toMonthId != null) {
    const to = ranks.get(filter.toMonthId);
    if (to == null || rank > to) return false;
  }
  return true;
}

function matchesAccount(txn, accountId) {
  if (accountId == null || accountId === "all") return true;
  if (accountId === "none") return txn.accountId == null;
  return txn.accountId === accountId;
}

function matchesMethod(txn, method, literal) {
  if (method == null || (method === "all" && !literal)) return true;
  if (txn.method != null && typeof txn.method !== "string") return false;
  const value = (txn.method ?? "").trim();
  if (method === "none" && !literal) return !value;
  return value.toLowerCase() === String(method).trim().toLowerCase();
}

/** An unconfirmed legacy amount is never filtered or tallied as a cent value. */
export function ledgerAmountCents(txn) {
  const cents = exactTransferCents(txn.amount);
  return cents != null && cents >= 0 && cents <= AMOUNT_MAX * 100 ? cents : null;
}

function matchesAmount(txn, minAmount, maxAmount) {
  if (minAmount == null && maxAmount == null) return true;
  const cents = ledgerAmountCents(txn);
  if (cents == null) return false;
  const abs = Math.abs(cents);
  if (minAmount != null && abs < Math.round(minAmount * 100)) return false;
  if (maxAmount != null && abs > Math.round(maxAmount * 100)) return false;
  return true;
}

function matchesPaid(txn, paid) {
  if (!paid || paid === "all") return true;
  if (paid === "paid") return txn.paid === 1 || txn.paid === true;
  return txn.paid !== 1 && txn.paid !== true;
}

function matchesAvisos(txn, avisos, avisoIds) {
  if (!avisos || avisos === "all") return true;
  const flagged = avisoIds instanceof Set ? avisoIds.has(txn.id) : false;
  return avisos === "with" ? flagged : !flagged;
}

export function normalizeLedgerFilter(raw) {
  const parsed = leerLedgerFilter(raw);
  if (parsed) return parsed;
  const empty = emptyLedgerFilter();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return empty;
  // Una búsqueda de más de 80 caracteres puede usarse en directo, pero
  // no se guarda truncada. Un filtro inválido no amplía el resultado.
  if (typeof raw.query === "string") {
    const retry = leerLedgerFilter({ ...raw, query: raw.query.slice(0,80) });
    if (retry) return { ...retry, query: raw.query };
  }
  return { ...empty, ...raw, query: typeof raw.query === "string" ? raw.query : "", invalid: true };
}

export function ledgerFilterIsActive(filter) {
  const current = normalizeLedgerFilter(filter);
  const empty = emptyLedgerFilter();
  return Boolean(current.invalid || current.methodLiteral || Object.keys(empty).some((key) => current[key] !== empty[key]));
}

/**
 * Filtro combinable. Los llamadores viejos siguen pasando solo query y
 * sectionId: el resto queda en «todas» y no cambia el resultado.
 */
export function txnMatchesFilter(txn, filter = {}, context = {}) {
  const current = normalizeLedgerFilter(filter);
  if (current.invalid || !txnMatchesSection(txn, current.sectionId)) return false;
  if (!txnMatchesQuery(txn, current.query)) return false;
  const ranks = context.monthRanks || monthRank(context.months);
  if (!inMonthRange(txn, current, ranks)) return false;
  if (!matchesAccount(txn, current.accountId)) return false;
  if (!matchesMethod(txn, current.method, current.methodLiteral)) return false;
  if (!matchesAmount(txn, current.minAmount, current.maxAmount)) return false;
  if (!matchesPaid(txn, current.paid)) return false;
  if (!matchesAvisos(txn, current.avisos, context.avisoIds)) return false;
  return true;
}

export function filterTxns(txns, filter = {}, context = {}) {
  const current = normalizeLedgerFilter(filter);
  const ranks = context.monthRanks || monthRank(context.months);
  const next = { ...context, monthRanks: ranks };
  return (txns || []).filter((txn) => txnMatchesFilter(txn, current, next));
}

/** Totales de lectura del recorte. No toca el libro ni finance.js. */
export function ledgerFilterTotals(txns) {
  let count = 0;
  let income = 0;
  let outflow = 0;
  let unknown = 0;
  for (const txn of txns || []) {
    count += 1;
    const cents = ledgerAmountCents(txn);
    if (cents == null) {
      unknown += 1;
      continue;
    }
    if (isTransfer(txn) || txn.transferLeg != null || txn.transfer_leg != null) continue;
    if (!FLOW_SECTIONS.has(txn.section)) { unknown += 1; continue; }
    if (txn.section === "ingreso") income += cents;
    else outflow += cents;
  }
  return {
    count,
    income: income / 100,
    outflow: outflow / 100,
    net: (income - outflow) / 100,
    unknown,
  };
}

export function ledgerMonths(state) {
  return [...(state?.months?.plan || []), ...(state?.months?.history || [])]
    .slice()
    .sort((a, b) => (Number(a.year) - Number(b.year)) || (Number(a.month) - Number(b.month)) || (Number(a.id) - Number(b.id)));
}

export function ledgerTxnRows(state) {
  return (state?.ledger || []).flatMap((block) =>
    (block.transactions || []).map((txn) => ({
      ...txn,
      monthId: txn.monthId ?? block.month?.id,
      monthLabel: block.month?.label || "",
    })));
}

export function ledgerMethods(txns) {
  const names = new Set();
  for (const txn of txns || []) {
    const method = typeof txn.method === "string" ? txn.method.trim() : "";
    if (method) names.add(method);
  }
  return [...names].sort((a, b) => a.localeCompare(b, "es"));
}

export function toggleId(selected, id) {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function selectAllIds(ids) {
  return new Set(ids);
}

export function clearSelection() {
  return new Set();
}

/**
 * Ids a borrar de una selección: una sola pata por transferencia.
 * Borrar una pata ya quita las dos, así que la segunda daba «No encontré ese
 * movimiento» después de que todo se había borrado bien.
 */
export function deletableIds(ids, txns) {
  const byId = new Map((txns || []).map((txn) => [txn.id, txn]));
  const groups = new Set();
  const out = [];
  for (const id of ids) {
    const group = byId.get(id)?.transferGroupId;
    if (group != null) {
      if (groups.has(group)) continue;
      groups.add(group);
    }
    out.push(id);
  }
  return out;
}

/** Después de un lote rechazado no reutilizamos IDs sin evidencia. Conserva
 * únicamente selecciones aún presentes, de identidad y contenido idénticos.
 * Los registros cambiados, remapeados o legados requieren nueva selección. */
export function recoverBatchSelection(selected, previousRows, refreshed) {
  if (!refreshed || !Array.isArray(refreshed.ledger)) return clearSelection();
  const previous = new Map(), previousAmbiguous = new Set(), previousCreation = new Map();
  for (const row of previousRows || []) {
    if (previous.has(row.id)) previousAmbiguous.add(row.id);
    previous.set(row.id,row);
    if (row.creationId) previousCreation.set(row.creationId,(previousCreation.get(row.creationId)||0)+1);
  }
  const rows = new Map();
  const ambiguous = new Set(), byCreation = new Map();
  for (const block of refreshed.ledger) for (const row of block.transactions || []) {
    if (rows.has(row.id)) ambiguous.add(row.id);
    rows.set(row.id,row);
    if (row.creationId) byCreation.set(row.creationId, (byCreation.get(row.creationId) || 0) + 1);
  }
  const same = (a,b) => {
    const keys = new Set([...Object.keys(a),...Object.keys(b)]);
    for (const k of keys) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) return false;
    return true;
  };
  return new Set([...selected].filter(id => {
    const before = previous.get(id), after = rows.get(id);
    return !ambiguous.has(id) && !previousAmbiguous.has(id) && typeof before?.creationId === "string" && /^[a-f0-9]{32}$/i.test(before.creationId)
      && previousCreation.get(before.creationId) === 1 && before.creationId === after?.creationId && byCreation.get(before.creationId) === 1 && same(before,after);
  }));
}
