/**
 * Una sola regla para el mes que falta al anotar (problema 9 de la revisión).
 *
 * Gasto rápido creaba el mes que faltaba; «+ Nuevo» y Pagar en Pasivos lo
 * bloqueaban. Ahora todos lo crean, pero solo si la fecha está a un año o
 * menos de hoy: un año mal tecleado (1999, 2062) no inventa un mes.
 */
export const VENTANA_MESES = 12;

function partes(iso) {
  const [year, month] = String(iso || "").slice(0, 7).split("-").map(Number);
  return Number.isFinite(year) && Number.isFinite(month) && month >= 1 && month <= 12 ? { year, month } : null;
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
