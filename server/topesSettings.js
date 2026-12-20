/**
 * Topes por categoría de día y de semana (Presupuesto › Editar límites).
 *
 * El tope del mes ya existe: es el límite de la categoría en Presupuesto (una
 * línea del presupuesto). Aquí solo se guardan los topes de día y de semana,
 * en los ajustes, como los retos, para que viajen con el respaldo, la
 * importación y la nube sin tabla ni migración nueva. Lo gastado nunca se
 * guarda: se calcula al abrir Hoy.
 *
 * Lo usan los dos runtimes (server/index.js y src/clientStore.js) y la
 * importación (server/importModel.js): un JSON viejo sin `topes` entra igual y
 * uno con basura falla con un mensaje claro en vez de guardarse.
 */

export const MAX_TOPES = 100;
export const TOPE_MAX = 100000000;
const SECCIONES = ["fijo", "variable"];

function text(value, max) {
  const out = String(value ?? "").replace(/\s+/g, " ").trim();
  return out.length > max ? out.slice(0, max).trim() : out;
}

function amount(value, fail, what) {
  if (value == null || value === "") return null;
  const number = typeof value === "string" ? Number(value.replace(",", ".")) : Number(value);
  if (!Number.isFinite(number) || number < 0) fail(`${what}: el tope tiene que ser un número de 0 o más`);
  if (number > TOPE_MAX) fail(`${what}: el tope no puede pasar de $100,000,000`);
  return Math.round(number * 100) / 100;
}

/**
 * @param {unknown} raw  [{ categoria, seccion, dia, semana }] o null
 * @param {(message: string) => never} fail
 * @returns {object[] | null}  null cuando no hay ningún tope
 */
export function normalizeTopes(raw, fail) {
  if (raw == null) return null;
  if (!Array.isArray(raw)) fail("Los topes no son válidos");
  if (raw.length > MAX_TOPES) fail(`Caben hasta ${MAX_TOPES} topes`);
  const seen = new Set();
  const out = [];
  for (const row of raw) {
    if (!row || typeof row !== "object" || Array.isArray(row)) fail("Un tope no es válido");
    const categoria = text(row.categoria, 80);
    if (!categoria) fail("Un tope necesita su categoría");
    const seccion = SECCIONES.includes(row.seccion) ? row.seccion : "variable";
    const id = `${seccion}:${categoria.toLocaleLowerCase("es")}`;
    if (seen.has(id)) fail(`${categoria} tiene dos topes`);
    seen.add(id);
    const dia = amount(row.dia, fail, `Tope de día de ${categoria}`);
    const semana = amount(row.semana, fail, `Tope de semana de ${categoria}`);
    // Cuenta de donde sale el dinero de esta categoría (id de accounts).
    let cuentaId = null;
    if (row.cuentaId != null && row.cuentaId !== "") {
      cuentaId = Number(row.cuentaId);
      if (!Number.isInteger(cuentaId) || cuentaId <= 0) fail(`Cuenta de ${categoria}: no es válida`);
    }
    // Sin tope ni cuenta, la fila no dice nada: no se guarda.
    if (dia == null && semana == null && cuentaId == null) continue;
    out.push({ categoria, seccion, dia, semana, cuentaId });
  }
  return out.length ? out : null;
}

/** Lectura tolerante de lo guardado: algo roto cuenta como «sin topes». */
export function leerTopes(raw) {
  try {
    return normalizeTopes(raw, (message) => {
      throw new Error(message);
    });
  } catch {
    return null;
  }
}
