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

import { optionalUserAmount } from "./fieldParsers.js";

export const MAX_TOPES = 100;
export const TOPE_MAX = 100000000;
const SECCIONES = ["fijo", "variable"];

// El nombre se guarda tal como lo tiene la categoría (solo sin espacios en los
// bordes, igual que al crearla): colapsar espacios, cortarlo o ponerle un largo
// máximo que la categoría no tiene haría que el tope ya no coincida con sus
// movimientos, o que renombrar la categoría deje un tope inválido.

function amount(value, fail, what, strict) {
  if (value == null || value === "" || (typeof value === "string" && !value.trim())) return null;
  const reject = message => fail(`${what}: el tope tiene que ser un número de 0 o más. ${message}`);
  // Historical numeric backups were rounded by this parser. Keep that read
  // compatibility, but never reinterpret an ambiguous user-entered string.
  if (!strict && typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) reject("Número no válido");
    if (value > TOPE_MAX) reject("Máximo $100,000,000");
    return Math.round(value * 100) / 100;
  }
  return optionalUserAmount(value, reject);
}

/**
 * @param {unknown} raw  [{ categoria, seccion, dia, semana }] o null
 * @param {(message: string) => never} fail
 * @returns {object[] | null}  null cuando no hay ningún tope
 */
export function normalizeTopes(raw, fail, {strict = false} = {}) {
  if (raw == null) return null;
  if (!Array.isArray(raw)) fail("Los topes no son válidos");
  if (raw.length > MAX_TOPES) fail(`Caben hasta ${MAX_TOPES} topes`);
  const seen = new Set();
  const out = [];
  for (const row of raw) {
    if (!row || typeof row !== "object" || Array.isArray(row)) fail("Un tope no es válido");
    const categoria = String(row.categoria ?? "").trim();
    if (!categoria) fail("Un tope necesita su categoría");
    const seccion = SECCIONES.includes(row.seccion) ? row.seccion : "variable";
    const id = `${seccion}:${categoria.toLocaleLowerCase("es")}`;
    if (seen.has(id)) fail(`${categoria} tiene dos topes`);
    seen.add(id);
    const dia = amount(row.dia, fail, `Tope de día de ${categoria}`, strict);
    const semana = amount(row.semana, fail, `Tope de semana de ${categoria}`, strict);
    // Cuenta de donde sale el dinero de esta categoría (id de accounts).
    let cuentaId = null;
    if (row.cuentaId != null && row.cuentaId !== "") {
      if (typeof row.cuentaId !== "number" && typeof row.cuentaId !== "string") fail(`Cuenta de ${categoria}: no es válida`);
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

/**
 * Al renombrar una categoría, su tope la sigue. `section` limita el cambio a
 * fijo o variable, como renameUses. Si ya había un tope con el nombre nuevo,
 * se queda ese y toma del viejo solo lo que le falte.
 */
export function renameTopes(topes, oldName, newName, section = null) {
  const list = Array.isArray(topes) ? topes : [];
  const from = String(oldName ?? "").trim();
  const to = String(newName ?? "").trim();
  if (!from || !to || from === to) return list.length ? list : null;
  const k = (row) => `${row.seccion}:${row.categoria.toLocaleLowerCase("es")}`;
  const out = [];
  const byKey = new Map();
  const moved = [];
  for (const row of list) {
    if (row.categoria === from && (!section || row.seccion === section)) moved.push({ ...row, categoria: to });
    else {
      const copy = { ...row };
      out.push(copy);
      byKey.set(k(copy), copy);
    }
  }
  for (const row of moved) {
    const target = byKey.get(k(row));
    if (!target) {
      out.push(row);
      byKey.set(k(row), row);
      continue;
    }
    for (const field of ["dia", "semana", "cuentaId"]) {
      if (target[field] == null && row[field] != null) target[field] = row[field];
    }
  }
  return out.length ? out : null;
}


/** Keep account-category links valid on new writes, without losing the limits
 * themselves when reading a historical orphaned assignment. */
export function assertTopesAccounts(topes, accounts, fail) {
  const ids = new Set((accounts || []).map(a => Number(a.id)));
  for (const row of topes || []) if (row.cuentaId != null && !ids.has(row.cuentaId))
    fail(`Cuenta vinculada de ${row.categoria}: no es válida`);
}
export function pruneTopesAccounts(topes, accounts) {
  const ids = new Set((accounts || []).map(a => Number(a.id)));
  const rows = (topes || []).map(row=>row.cuentaId != null && !ids.has(row.cuentaId)?{...row,cuentaId:null}:row)
    .filter(row=>row.dia != null||row.semana != null||row.cuentaId != null);
  return rows.length?rows:null;
}
export function topesLinkedToAccount(topes, id) {
  return (topes || []).filter(row=>row.cuentaId != null && Number(row.cuentaId)===Number(id));
}

/**
 * Quita el tope del renglón que se acaba de borrar, si era el último con ese
 * nombre en su sección. El editor de topes va por renglones: sin esto el tope
 * seguía en Hoy, no se podía quitar desde Presupuesto y bloqueaba borrar la
 * cuenta ligada. Los demás topes no se tocan, aunque no tengan renglón: borrar
 * una categoría conserva sus referencias (#664). null si no queda ninguno.
 */
export function pruneTopesOfDeletedLine(topes, deleted, budgetLines) {
  const list = Array.isArray(topes) ? topes : [];
  const same = (row) => row.group === deleted.group && row.name === deleted.name;
  const out = (budgetLines || []).some(same)
    ? list
    : list.filter((row) => row.seccion !== deleted.group || row.categoria !== deleted.name);
  return out.length ? out : null;
}
