/**
 * Próximos: cálculos puros para la página (sin React), para poder probarlos.
 */

export const PAID = "Pagado ✓";

function plain(value) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

/** Cuándo vence, en palabras: "Hoy", "Mañana", "En 5 días", "Venció ayer", "Venció hace 3 días". */
export function whenLabel(days) {
  if (days == null || (typeof days === "string" && !days.trim())) return "";
  const d = Number(days);
  if (!Number.isFinite(d)) return "";
  if (d === 0) return "Hoy";
  if (d === 1) return "Mañana";
  if (d > 1) return `En ${d} días`;
  if (d === -1) return "Venció ayer";
  return `Venció hace ${-d} días`;
}

/** true si la fila coincide con el filtro elegido. */
export function matchesFilter(row, filter) {
  switch (filter) {
    case "all": return true;
    case "paid": return row.status === PAID;
    case "pending": return row.status !== PAID;
    case "late": return (row.days < 0 || Boolean(row.contractualLate)) && row.status !== PAID;
    default: return row.source === filter;
  }
}

/** Filtra por texto (sin acentos) y por filtro. */
export function filterRows(rows, query, filter) {
  const needle = plain(query);
  return (rows || []).filter((row) => plain(row.name).includes(needle) && matchesFilter(row, filter));
}

/** Cuántas filas tiene cada filtro, para mostrarlo en la lista. */
export function filterCounts(rows) {
  const counts = {};
  for (const key of ["all", "pending", "late", "paid", "deuda", "fijo"]) {
    counts[key] = (rows || []).filter((row) => matchesFilter(row, key)).length;
  }
  return counts;
}

/** El siguiente pago pendiente (vencidos primero, luego por fecha), o null. */
export function nextPayment(rows) {
  const pending = (rows || []).filter((row) => row.status !== PAID && Number(row.remaining) > 0);
  if (!pending.length) return null;
  return [...pending].sort((a, b) => Number(matchesFilter(b, "late")) - Number(matchesFilter(a, "late")) || (a.days - b.days) || (b.remaining - a.remaining))[0];
}
