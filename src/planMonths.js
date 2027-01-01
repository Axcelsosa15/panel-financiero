/**
 * Una sola regla para el mes que falta al anotar (problema 9 de la revisión).
 *
 * Gasto rápido creaba el mes que faltaba; «+ Nuevo» y Pagar en Pasivos lo
 * bloqueaban. Ahora todos lo crean, pero solo si la fecha está a un año o
 * menos de hoy: un año mal tecleado (1999, 2062) no inventa un mes.
 */
import { optionalDate } from "../server/fieldParsers.js";

export const VENTANA_MESES = 12;

/**
 * El mes del libro al que va una fecha: el del plan; si no hay, el de
 * Historial (PF-AUDIT-105). Captura rápida, Gasto rápido y Pagar deuda usan
 * esta misma regla, así un mes que ya existe como «Hist …» no se parte en dos.
 * @param {{ months?: { plan?: any[], history?: any[] } }} state
 * @param {string} iso
 */
export function mesDelLibro(state, iso) {
  const [year, month] = String(iso || "").slice(0, 7).split("-").map(Number);
  if (!Number.isInteger(year) || !Number.isInteger(month)) return null;
  const mismo = (row) => row.year === year && row.month === month;
  return (state?.months?.plan || []).find(mismo) || (state?.months?.history || []).find(mismo) || null;
}

/** Conservar la selección explícita de un libro legado; si no existe,
 * abrir el libro civil ya creado en vez de crear un duplicado. */
export function existingMonthForCreation(months, year, month, kind, label) {
  const preferred = kind === "history" ? months?.history || [] : months?.plan || [];
  const other = kind === "history" ? months?.plan || [] : months?.history || [];
  const sameCivil = row => row.year === year && row.month === month;
  return [...preferred, ...other].find(row => row.label === label)
    || preferred.find(sameCivil) || other.find(sameCivil) || null;
}

function partes(iso) {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  try { optionalDate(iso, message => { throw new Error(message); }); }
  catch { return null; }
  const [year, month] = iso.split("-").map(Number);
  return { year, month };
}

/** Meses entre hoy y la fecha (positivo hacia adelante). null si alguna no es fecha. */
export function mesesDesdeHoy(todayIso, iso) {
  const hoy = partes(todayIso);
  const otra = partes(iso);
  if (!hoy || !otra) return null;
  return (otra.year - hoy.year) * 12 + (otra.month - hoy.month);
}

/** ¿Se puede crear el mes de esa fecha sin preguntar? */
export function mesCreable(todayIso, iso) {
  const meses = mesesDesdeHoy(todayIso, iso);
  return meses != null && Math.abs(meses) <= VENTANA_MESES;
}

export function mensajeFechaLejana(iso) {
  return `La fecha ${iso} está a más de un año de hoy. Revisa el año antes de guardar.`;
}

/** Al llegar al final del plan, propone solo el mes civil actual.
 * No rellena huecos históricos ni meses borrados a propósito (marcados).
 * La creación real usa el mismo ID y persistencia de los meses manuales.
 */
export function automaticPlanMonthTarget(months, todayIso, reviewedMonth) {
  const today = partes(todayIso);
  if (!today || today.year < 2000 || today.year > 2100) return null;
  const key = todayIso.slice(0, 7);
  if (reviewedMonth === key) return null;
  // Historial puede contener el mes civil actual: jamás crear otro libro.
  if ((months || []).some(row => row.year === today.year && row.month === today.month)) return null;
  const plan = (months || []).filter(row => row.kind === "plan");
  if (!plan.length) return null;
  const current = today.year * 12 + today.month;
  if (plan.some(row => !Number.isInteger(row.year) || !Number.isInteger(row.month) || row.month < 1 || row.month > 12
    || row.year * 12 + row.month >= current)) return null;
  return { year: today.year, month: today.month, key };
}
