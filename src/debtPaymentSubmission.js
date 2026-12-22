/**
 * Registrar un pago y actualizar en segundo paso el atraso manual.
 * Si la segunda escritura falla, la primera ya existe. Entregar ese estado
 * a App conserva el movimiento visible y evita pedir al usuario que lo repita.
 * No reintentar createTxn de forma automática.
 */
export async function submitDebtPayment(api, { txn, debtId, overdueMonths }) {
  const created = await api.createTxn(txn);
  if (overdueMonths == null) return { state: created, overdueError: null };
  try {
    return { state: await api.patchDebt(debtId, { overdueMonths }), overdueError: null };
  } catch (error) {
    // A network response can fail after a write. Read current state if possible,
    // otherwise return the acknowledged transaction rather than stale UI data.
    let state = created;
    try { state = await api.state(); } catch { /* The confirmed transaction state remains available. */ }
    return { state, overdueError: error };
  }
}
