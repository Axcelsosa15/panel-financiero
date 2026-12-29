/**
 * Registrar un pago y actualizar en segundo paso el atraso manual.
 * Si la segunda escritura falla, la primera ya existe. Entregar ese estado
 * a App conserva el movimiento visible y evita pedir al usuario que lo repita.
 * No reintentar createTxn de forma automática.
 */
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

export async function submitDebtPayment(api, { txn, debtId, overdueMonths }) {
  const created = await api.createTxn(txn);
  if (overdueMonths == null) return { state: created, overdueError: null };
  try {
    return { state: await api.patchDebt(debtId, { overdueMonths }), overdueError: null };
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
