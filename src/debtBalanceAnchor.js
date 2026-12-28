/**
 * Ancla del saldo confirmado de una deuda.
 * Al guardar un saldo (a mano o con «Usar este saldo») se anota la fecha y
 * el último movimiento/pago visto, para no volver a restar esos pagos.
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

/** Marca el saldo actual como confirmado hoy, con las marcas de agua del libro. */
export function stampBalanceAnchor(debt, model, today = hoyIso()) {
  if (!debt || !fechaOk(today)) return debt;
  debt.balanceConfirmedAt = today;
  debt.balanceConfirmedTxnId = maxId(model?.txns);
  debt.balanceConfirmedPayId = maxId(model?.manualPayments);
  return debt;
}

export function leerAncla(debt) {
  const date = fechaOk(debt?.balanceConfirmedAt) ? debt.balanceConfirmedAt : null;
  const txnId = Number(debt?.balanceConfirmedTxnId);
  const payId = Number(debt?.balanceConfirmedPayId);
  return {
    date,
    txnId: Number.isSafeInteger(txnId) && txnId >= 0 ? txnId : 0,
    payId: Number.isSafeInteger(payId) && payId >= 0 ? payId : 0,
  };
}
