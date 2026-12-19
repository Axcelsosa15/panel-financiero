/** Client-only Mes / Semana / Día txn filter helpers. */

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
  return txn.section === sectionId;
}

export function filterTxns(txns, { query = "", sectionId = "all" } = {}) {
  return (txns || []).filter(
    (txn) => txnMatchesSection(txn, sectionId) && txnMatchesQuery(txn, query),
  );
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
