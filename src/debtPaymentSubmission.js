/**
 * Registrar un pago y actualizar en segundo paso el atraso manual.
 * Si la segunda escritura falla, la primera ya existe. Entregar ese estado
 * a App conserva el movimiento visible y evita pedir al usuario que lo repita.
 * No reintentar createTxn de forma automática.
 */
import { overdueKey, withOverdueApplied } from "./overdueApplied.js";

const rows = (state) => (Array.isArray(state?.ledger) ? state.ledger : [])
  .flatMap(month => Array.isArray(month?.transactions) ? month.transactions : []);
const paymentFields = ["monthId", "section", "name", "date", "amount", "accountId"];
const samePayment = (a, b) => a && b && paymentFields.every(key => (a[key] ?? null) === (b[key] ?? null));
const immutableId = value => typeof value === "string" && /^[a-f0-9]{32}$/.test(value);

/** A successful read is not always the newer snapshot. Confirm the identities
 * of the matching acknowledged payments, not just one equivalent amount.
 * Numeric references may move during cloud merge; SQLite has no creationId. */
function retainsPayment(created, read, txn) {
  const expected = rows(created).filter(row => samePayment(row, txn));
  if (!expected.length) return false;
  const observed = rows(read);
  return expected.every(row => {
    const sameIdentity = immutableId(row.creationId)
      ? other => other?.creationId === row.creationId
      : other => row.creationId == null && other?.creationId == null
        && Number.isSafeInteger(row.id) && row.id > 0 && other?.id === row.id;
    const matches = observed.filter(sameIdentity);
    return matches.length === 1 && samePayment(matches[0], row);
  });
}

/** PF-AUDIT-106: el movimiento que acaba de crearse, si se puede señalar sin
 * dudas (exactamente uno igual que no estaba antes). Sin certeza, null. */
export function newPaymentRow(before, created, txn) {
  if (!before || !Array.isArray(before.ledger)) return null;
  const old = rows(before);
  const known = row => old.some(other => immutableId(row.creationId)
    ? other?.creationId === row.creationId
    : other?.creationId == null && Number.isSafeInteger(row.id) && other?.id === row.id);
  const fresh = rows(created).filter(row => samePayment(row, txn) && !known(row));
  return fresh.length === 1 && overdueKey(fresh[0]) ? fresh[0] : null;
}

/** `overdueMonths` llega solo cuando el pago cubre mínimos enteros. Junto con
 * los meses se guarda qué pago los bajó (`appliedAmount` = meses bajados ×
 * mínimo), para que el motor no vuelva a restar ese mismo dinero del atraso.
 * Si el movimiento nuevo no se puede señalar, los meses no se tocan: el motor
 * ya resta el pago del atraso, que es el cálculo correcto sin la marca. */
export async function submitDebtPayment(api, { txn, debtId, overdueMonths, before = null, appliedAmount = null, debt = null }) {
  const created = await api.createTxn(txn);
  if (overdueMonths == null) return { state: created, overdueError: null };
  const row = newPaymentRow(before, created, txn);
  const amount = row ? Math.min(Number(appliedAmount), Number(row.amount)) : NaN;
  const marks = Number.isFinite(amount) && amount > 0 ? withOverdueApplied(debt, overdueKey(row), amount) : null;
  if (!marks) return { state: created, overdueError: null };
  try {
    return { state: await api.patchDebt(debtId, { overdueMonths, overdueApplied: marks }), overdueError: null };
  } catch (error) {
    // A network response can fail after a write. Read current state if possible,
    // otherwise return the acknowledged transaction rather than stale UI data.
    let state = created;
    try {
      const read = await api.state();
      if (retainsPayment(created, read, txn)) state = read;
    } catch { /* The confirmed transaction state remains available. */ }
    return { state, overdueError: error };
  }
}
