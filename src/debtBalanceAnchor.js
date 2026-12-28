/**
 * Ancla del saldo confirmado de una deuda.
 * Al guardar un saldo (a mano o con «Usar este saldo») se anota la fecha y
 * las identidades de los pagos ya vistos, para no volver a restarlos.
 */
import { isoDate } from "../server/financePrimitives.js";

const fechaOk = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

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

function listaClaves(value) {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.map(String) : null;
    } catch {
      return null;
    }
  }
  return null;
}

/** Marca el saldo actual como confirmado hoy, con las identidades ya vistas. */
export function stampBalanceAnchor(debt, model, today = hoyIso()) {
  if (!debt || !fechaOk(today)) return debt;
  debt.balanceConfirmedAt = today;
  debt.balanceConfirmedTxnId = maxId(model?.txns);
  debt.balanceConfirmedPayId = maxId(model?.manualPayments);
  debt.balanceConfirmedTxnKeys = (model?.txns || []).map((row) => clavePago(row, "txn"));
  debt.balanceConfirmedPayKeys = (model?.manualPayments || []).map((row) => clavePago(row, "pay"));
  return debt;
}

export function leerAncla(debt) {
  const date = fechaOk(debt?.balanceConfirmedAt) ? debt.balanceConfirmedAt : null;
  const txnId = Number(debt?.balanceConfirmedTxnId);
  const payId = Number(debt?.balanceConfirmedPayId);
  const txnKeys = listaClaves(debt?.balanceConfirmedTxnKeys);
  const payKeys = listaClaves(debt?.balanceConfirmedPayKeys);
  return {
    date,
    txnId: Number.isSafeInteger(txnId) && txnId >= 0 ? txnId : 0,
    payId: Number.isSafeInteger(payId) && payId >= 0 ? payId : 0,
    txnKeys: txnKeys ? new Set(txnKeys) : null,
    payKeys: payKeys ? new Set(payKeys) : null,
  };
}
