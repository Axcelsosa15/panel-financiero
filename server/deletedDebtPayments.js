/**
 * PF-AUDIT-020 (decisión de Axcel, 31 dic 2026: «Empezar de cero»). Los pagos
 * se ligan a una deuda por su nombre. Al borrar una deuda sus pagos se quedan
 * como historial, pero una deuda nueva con el mismo nombre los heredaba y
 * nacía ya pagada. Al borrar, se guarda la identidad de esos pagos en
 * `settings.pagosDeudasBorradas[nombre]`; ninguna deuda los vuelve a contar.
 * Un pago anotado después sí cuenta, aunque lleve el mismo nombre.
 */
export const DELETED_DEBT_PAYMENTS_KEY = "pagosDeudasBorradas";

const CREATION = /^[a-f0-9]{32}$/;
// La misma identidad que el ancla de saldo: el creationId sobrevive a que la
// nube cambie el id; sin él (SQLite) queda la huella id|fecha|monto.
export function deletedPaymentKey(row) {
  return typeof row?.creationId === "string" && CREATION.test(row.creationId)
    ? `c:${row.creationId}` : `v2:${row?.id ?? ""}|${row?.date ?? ""}|${row?.amount ?? ""}`;
}

const keyList = (value) => Array.isArray(value) && value.every((key) => typeof key === "string" && key.length > 0) ? value : null;

/** @returns {Record<string, {txn: string[], pay: string[]}> | null} */
export function leerPagosDeudasBorradas(raw) {
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) return null;
  /** @type {Record<string, {txn: string[], pay: string[]}>} */
  const out = {};
  for (const [name, entry] of Object.entries(raw)) {
    const txn = keyList(entry?.txn), pay = keyList(entry?.pay);
    if (!name || !txn || !pay) continue;
    out[name] = { txn: [...new Set(txn)], pay: [...new Set(pay)] };
  }
  return Object.keys(out).length ? out : null;
}

/** Junta las identidades de los pagos de `name` y las suma a lo ya guardado. */
export function withDeletedDebtPayments(raw, name, { txns = [], manualPayments = [] } = {}) {
  const current = leerPagosDeudasBorradas(raw) || {};
  const txnKeys = txns.filter((row) => row?.name === name && row.section !== "ingreso").map(deletedPaymentKey);
  const payKeys = manualPayments.filter((row) => row?.debtName === name).map(deletedPaymentKey);
  if (!name || (!txnKeys.length && !payKeys.length)) return leerPagosDeudasBorradas(raw);
  const prev = current[name] || { txn: [], pay: [] };
  return { ...current, [name]: { txn: [...new Set([...prev.txn, ...txnKeys])], pay: [...new Set([...prev.pay, ...payKeys])] } };
}

/** Devuelve `(row, kind) => true` para un pago de una deuda ya borrada. */
export function deletedDebtPaymentLookup(settings) {
  const saved = leerPagosDeudasBorradas(settings?.[DELETED_DEBT_PAYMENTS_KEY]);
  if (!saved) return () => false;
  const sets = new Map(Object.entries(saved).map(([name, entry]) => [name, { txn: new Set(entry.txn), pay: new Set(entry.pay) }]));
  return (row, kind) => {
    const entry = sets.get(kind === "pay" ? row?.debtName : row?.name);
    return Boolean(entry && (kind === "pay" ? entry.pay : entry.txn).has(deletedPaymentKey(row)));
  };
}

/** Los previstos de una deuda que aún no se pagaron se van con ella. */
export function pendingPlansOfDebt(plans, name) {
  return (plans || []).filter((plan) => plan?.section === "deuda" && plan.category === name && plan.paidTxnId == null);
}

/** El aviso antes de borrar dice qué se va y qué se queda. */
export function deleteDebtConfirmMessage(name, pendingCount = 0) {
  const previstos = pendingCount === 1 ? " También se quita su previsto pendiente."
    : pendingCount > 1 ? ` También se quitan sus ${pendingCount} previstos pendientes.` : "";
  return `¿Eliminar ${name}? Sus pagos se quedan como historial y una deuda nueva con este nombre empieza sin pagos.${previstos}`;
}
