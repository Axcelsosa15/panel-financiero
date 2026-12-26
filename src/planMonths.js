/**
 * Una sola regla para el mes que falta al anotar (problema 9 de la revisión).
 *
 * Gasto rápido creaba el mes que faltaba; «+ Nuevo» y Pagar en Pasivos lo
 * bloqueaban. Ahora todos lo crean, pero solo si la fecha está a un año o
 * menos de hoy: un año mal tecleado (1999, 2062) no inventa un mes.
 */
import { optionalDate } from "../server/fieldParsers.js";

export const VENTANA_MESES = 12;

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
export function automaticPlanMonthTarget(planMonths, todayIso, reviewedMonth) {
  const today = partes(todayIso);
  if (!today || today.year < 2000 || today.year > 2100) return null;
  const key = todayIso.slice(0, 7);
  if (reviewedMonth === key) return null;
  const plan = (planMonths || []).filter(row => row.kind === "plan");
  if (!plan.length) return null;
  const current = today.year * 12 + today.month;
  if (plan.some(row => !Number.isInteger(row.year) || !Number.isInteger(row.month) || row.month < 1 || row.month > 12
    || row.year * 12 + row.month >= current)) return null;
  return { year: today.year, month: today.month, key };
}
