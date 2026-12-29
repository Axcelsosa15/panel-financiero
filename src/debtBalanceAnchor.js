/**
 * Ancla del saldo confirmado de una deuda.
 * Al guardar un saldo (a mano o con «Usar este saldo») se anota la fecha y
 * las identidades de los pagos ya vistos, para no volver a restarlos.
 */
import { asDate, isoDate } from "../server/financePrimitives.js";

const fechaOk = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && isoDate(asDate(value)) === value;

export function hoyIso(today = new Date()) {
  return isoDate(today instanceof Date ? today : new Date());
}

export function maxId(rows) {
  let max = 0;
  for (const row of rows || []) {
    const id = Number(row?.id);
    if (Number.isSafeInteger(id) && id > max) max = id;
  }
  return max;
}

/** Identidad estable de un pago: el id solo no basta si se reutiliza. */
export function clavePago(row, kind) {
  const name = kind === "pay" ? row?.debtName : row?.name;
  return `${row?.id ?? ""}|${row?.date ?? ""}|${row?.amount ?? ""}|${name ?? ""}`;
}

// The immutable operation ID survives cloud ID remapping and same-day edits.
// Keep a name-independent legacy fingerprint only for storage formats (such
// as SQLite) that cannot carry creationId. A *new* creationId must not match it.
function creationKey(row) {
  return typeof row?.creationId === "string" && /^[a-f0-9]{32}$/.test(row.creationId)
    ? `c:${row.creationId}` : null;
}
function legacyKey(row) {
  return `v2:${row?.id ?? ""}|${row?.date ?? ""}|${row?.amount ?? ""}`;
}
export function pagoVisto(keys, row, kind) {
  const creation = creationKey(row);
  return creation ? keys.has(creation) || keys.has(clavePago(row, kind))
    : keys.has(legacyKey(row)) || keys.has(clavePago(row, kind));
}
function anchorKeys(rows, name, kind, today) {
  return (rows || []).filter(row => fechaOk(row?.date) && row.date <= today && (kind === "pay" ? row.debtName : row.name) === name)
    .flatMap(row => [row.date === today ? legacyKey(row) : null, creationKey(row)].filter(Boolean));
}

function listaClaves(value) {
  if (typeof value === "string" && value.trim()) {
    try { value = JSON.parse(value); } catch { return null; }
  }
  return Array.isArray(value) && value.every(key => typeof key === "string" && key.length > 0)
    ? [...value] : null;
}
const idSeguro = value => Number.isSafeInteger(value) && value >= 0;

/** An imported or stored snapshot with malformed metadata becomes explicitly
 * unconfirmed. Do not coerce it into a new date, watermark zero or string key.
 * The balance itself and its payments stay unchanged. */
export function normalizeBalanceAnchor(debt) {
  const date = debt?.balanceConfirmedAt;
  const txnId = debt?.balanceConfirmedTxnId;
  const payId = debt?.balanceConfirmedPayId;
  const txnKeys = listaClaves(debt?.balanceConfirmedTxnKeys);
  const payKeys = listaClaves(debt?.balanceConfirmedPayKeys);
  const valid = fechaOk(date)
    && (txnId == null ? txnKeys != null : idSeguro(txnId))
    && (payId == null ? payKeys != null : idSeguro(payId))
    && (debt?.balanceConfirmedTxnKeys == null || txnKeys != null)
    && (debt?.balanceConfirmedPayKeys == null || payKeys != null);
  return {
    balanceConfirmedAt: valid ? date : null,
    balanceConfirmedTxnId: valid && idSeguro(txnId) ? txnId : null,
    balanceConfirmedPayId: valid && idSeguro(payId) ? payId : null,
    balanceConfirmedTxnKeys: valid ? txnKeys : null,
    balanceConfirmedPayKeys: valid ? payKeys : null,
  };
}

/** Marca el saldo actual como confirmado hoy, con las identidades ya vistas. */
export function stampBalanceAnchor(debt, model, today = hoyIso()) {
  if (!debt || !fechaOk(today)) return debt;
  debt.balanceConfirmedAt = today;
  debt.balanceConfirmedTxnId = maxId(model?.txns);
  debt.balanceConfirmedPayId = maxId(model?.manualPayments);
  debt.balanceConfirmedTxnKeys = anchorKeys(model?.txns, debt.name, "txn", today);
  debt.balanceConfirmedPayKeys = anchorKeys(model?.manualPayments, debt.name, "pay", today);
  return debt;
}

export function leerAncla(debt) {
  const normalized = normalizeBalanceAnchor(debt);
  return {
    date: normalized.balanceConfirmedAt,
    txnId: normalized.balanceConfirmedTxnId ?? 0,
    payId: normalized.balanceConfirmedPayId ?? 0,
    txnKeys: normalized.balanceConfirmedTxnKeys ? new Set(normalized.balanceConfirmedTxnKeys) : null,
    payKeys: normalized.balanceConfirmedPayKeys ? new Set(normalized.balanceConfirmedPayKeys) : null,
  };
}
