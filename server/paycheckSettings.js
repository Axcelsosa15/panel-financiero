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
// planPaycheck applies this exact decimal form and $1e9 horizon bound.
// Never normalize invalid text into a different, seemingly valid paycheck.
export function paycheckAmount(value, fail, {legacy = false} = {}) {
  if (value == null || (typeof value === "string" && !value.trim())) return null;
  const reject = () => fail("Los importes de Cheque tienen que ser números de 0 o más, con hasta dos decimales y máximo $1,000,000,000");
  if (typeof value !== "number" && typeof value !== "string") reject();
  if (typeof value === "string" && !/^\d+(?:\.\d{1,2})?$/.test(value.trim())) reject();
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 1e9) reject();
  if (legacy && typeof value === "number") return number;
  const scaled = number * 100;
  if (Math.abs(Math.round(scaled)-scaled) > Math.max(1e-6,Number.EPSILON*Math.abs(scaled)*2)) reject();
  return Math.round(scaled)/100;
}
export function normalizePaycheck(raw, fail, options) {
  if (raw == null) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) fail("El escenario de Cheque no es válido");
  const out = {};
  for (const key of PAYCHECK_KEYS) {
    out[key] = paycheckAmount(raw[key], fail, options);
  }
  return PAYCHECK_KEYS.some((key) => out[key] != null) ? out : null;
}
