/**
 * Escenario de Cheque guardado con el hogar (y sincronizado con la nube):
 * lo que se repite cada cobro. El saldo de hoy, la fecha y las horas extra
 * salen de los datos o cambian cada vez, así que no se guardan.
 * Lo usan las dos vistas de Cheque (diseño nuevo y panel clásico).
 */
export const PAYCHECK_KEYS = ["net", "hourlyNet", "essentials", "weekly", "floor"];

/**
 * @param {unknown} raw  objeto con algunas de PAYCHECK_KEYS, o null
 * @param {(message: string) => never} fail
 * @returns {Record<string, number|null>|null}
 */
export function normalizePaycheck(raw, fail) {
  if (raw == null) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) fail("El escenario de Cheque no es válido");
  const out = {};
  for (const key of PAYCHECK_KEYS) {
    const value = raw[key];
    if (value == null || value === "") {
      out[key] = null;
      continue;
    }
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) fail("Los importes de Cheque tienen que ser números de 0 o más");
    out[key] = number;
  }
  return PAYCHECK_KEYS.some((key) => out[key] != null) ? out : null;
}
