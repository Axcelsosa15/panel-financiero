/**
 * PF-AUDIT-106: qué pago ya bajó los meses de atraso.
 *
 * La hoja «Pagar» baja `overdueMonths` por cada mínimo completo que cubre el
 * pago. El motor, además, resta lo pagado en el ciclo al calcular el atraso.
 * Sin una marca, el mismo pago cuenta dos veces y el atraso pendiente sale
 * más bajo de lo real (con $300 de 4 meses × $150 quedaba en $0, no en $300).
 *
 * La deuda guarda `overdueApplied`: [{ key, amount }]. `key` identifica el
 * movimiento del libro (creationId inmutable cuando existe; si no, id y fecha,
 * como en SQLite) y `amount` es la parte de ese pago que ya bajó meses
 * (meses bajados × mínimo). El motor solo descuenta esa parte; el resto del
 * pago sigue reduciendo el atraso como siempre.
 *
 * Una edición manual de los meses sin marca borra las marcas: el número que
 * escribe la persona ya es el atraso real.
 */
const CREATION = /^[a-f0-9]{32}$/;
// Cada marca puede representar un mes completo; optionalMonths acepta 0–600.
const MAX_ENTRIES = 600;

export function overdueKey(row) {
  if (typeof row?.creationId === "string" && CREATION.test(row.creationId)) return `c:${row.creationId}`;
  if (Number.isSafeInteger(row?.id) && row.id > 0 && typeof row?.date === "string" && row.date) return `i:${row.id}|${row.date}`;
  return null;
}

const centsOk = (value) => {
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(number) || number <= 0) return null;
  const cents = Math.round(number * 100);
  return cents > 0 && cents <= 1e13 ? cents : null;
};

/** Normaliza lo guardado (arreglo o texto JSON). Devuelve null si no hay marcas válidas. */
export function normalizeOverdueApplied(value) {
  if (typeof value === "string") {
    if (!value.trim()) return null;
    try { value = JSON.parse(value); } catch { return null; }
  }
  if (!Array.isArray(value)) return null;
  const byKey = new Map();
  for (const entry of value) {
    const key = typeof entry?.key === "string" && /^(c:[a-f0-9]{32}|i:\d+\|\d{4}-\d{2}-\d{2})$/.test(entry.key) ? entry.key : null;
    const cents = centsOk(entry?.amount);
    if (!key || cents == null) continue;
    byKey.set(key, (byKey.get(key) || 0) + cents);
  }
  const list = [...byKey].slice(-MAX_ENTRIES).map(([key, cents]) => ({ key, amount: cents / 100 }));
  return list.length ? list : null;
}

/** Centavos de los pagos del ciclo que ya bajaron meses, sin pasar de cada pago. */
export function appliedCentsIn(debt, cycleRows) {
  const marks = normalizeOverdueApplied(debt?.overdueApplied);
  if (!marks || !Array.isArray(cycleRows) || !cycleRows.length) return 0;
  const want = new Map(marks.map(mark => [mark.key, Math.round(mark.amount * 100)]));
  const seen = new Map();
  for (const row of cycleRows) {
    const key = overdueKey(row);
    if (!key || !want.has(key)) continue;
    const cents = centsOk(row?.amount);
    if (cents == null) continue;
    seen.set(key, (seen.get(key) || 0) + cents);
  }
  let total = 0;
  for (const [key, paid] of seen) total += Math.min(paid, want.get(key));
  return total;
}

/** Agrega una marca nueva a las que ya tiene la deuda. */
export function withOverdueApplied(debt, key, amount) {
  const cents = centsOk(amount);
  if (!key || cents == null) return normalizeOverdueApplied(debt?.overdueApplied);
  return normalizeOverdueApplied([...(normalizeOverdueApplied(debt?.overdueApplied) || []), { key, amount: cents / 100 }]);
}

/** Cheque: la parte de un pago que ya bajó meses no vuelve a abonarse a
 * ningún vencimiento (esos meses ya no están en ninguna reserva). Devuelve
 * las filas con esa parte descontada; las que quedan en $0 salen. */
export function withoutAppliedPortion(rows, debts) {
  const left = new Map();
  for (const debt of Array.isArray(debts) ? debts : []) {
    if (debt?.overdueMonths == null || debt.overdueMonths === "") continue;
    for (const mark of normalizeOverdueApplied(debt.overdueApplied) || []) {
      left.set(mark.key, (left.get(mark.key) || 0) + Math.round(mark.amount * 100));
    }
  }
  if (!left.size || !Array.isArray(rows)) return rows;
  const out = [];
  for (const row of rows) {
    const key = overdueKey(row);
    const pending = key ? left.get(key) || 0 : 0;
    const cents = centsOk(row?.amount);
    if (!pending || cents == null) { out.push(row); continue; }
    const used = Math.min(pending, cents);
    left.set(key, pending - used);
    if (cents - used > 0) out.push({ ...row, amount: (cents - used) / 100 });
  }
  return out;
}
