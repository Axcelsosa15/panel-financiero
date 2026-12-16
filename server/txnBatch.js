// The same validation and transfer pairing apply to SQLite and Pages.
export function planBatch(rows, ids, action) {
  if (!["delete", "paid"].includes(action) || !Array.isArray(ids) || !ids.length ||
      ids.some(id => !Number.isSafeInteger(id) || id < 1)) {
    throw new Error("Selección no válida");
  }
  const targets = new Set(ids);
  const groups = new Set();
  const indexed = new Map(rows.map(row => [row.id, row]));
  for (const id of targets) {
    const row = indexed.get(id);
    if (!row) throw new Error("Faltan movimientos. Actualiza la vista y revisa la selección.");
    if (action === "paid" && (row.section !== "fijo" || row.transferGroupId != null)) {
      throw new Error("Solo se pueden marcar gastos fijos.");
    }
    if (row.transferGroupId != null) groups.add(row.transferGroupId);
  }
  for (const row of rows) if (groups.has(row.transferGroupId)) targets.add(row.id);
  return targets;
}

export function batchSQLite(db, householdId, ids, action) {
  atomicWrite(db, () => {
    const rows = db.prepare("SELECT id, section, transfer_group_id AS transferGroupId FROM txn WHERE household_id = ?").all(householdId);
    const targets = planBatch(rows, ids, action);
    const statement = db.prepare(action === "delete"
      ? "DELETE FROM txn WHERE household_id = ? AND id = ?"
      : "UPDATE txn SET paid = 1 WHERE household_id = ? AND id = ?");
    for (const id of targets) {
      if (statement.run(householdId, id).changes !== 1) throw new Error("No se pudo aplicar la selección.");
    }
  });
}

export function atomicWrite(db, write) {
  db.exec("BEGIN IMMEDIATE");
  try {
    write();
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
