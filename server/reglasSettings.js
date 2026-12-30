/**
 * Reglas «ordénalo una vez» (Herramientas › Reglas, 25 dic).
 *
 * Una regla dice: si el texto del banco contiene estas palabras, el movimiento
 * va a esta categoría. Al importar del banco, la regla propone la categoría
 * (sigue sin guardarse nada hasta que la persona aprueba); en Reglas se pueden
 * ordenar con ella los movimientos ya importados.
 *
 * Se guardan en los ajustes, como los topes, para que viajen con el respaldo,
 * la importación y la nube sin tabla ni migración nueva. Lo usan los dos
 * runtimes (server/index.js y src/clientStore.js) y la importación
 * (server/importModel.js): un JSON viejo sin `reglas` entra igual y uno con
 * basura falla con un mensaje claro en vez de guardarse.
 */

export const MAX_REGLAS = 100;
export const TEXTO_MAX = 60;
export const SECCIONES_REGLA = ["fijo", "variable", "ahorro", "deuda", "ingreso"];

/**
 * Las palabras con las que se compara: sin acentos, mayúsculas, cifras ni
 * signos. «SUPER 0123 #4», «Súper» y «super» son lo mismo.
 * @param {unknown} texto
 */
export function textoRegla(texto) {
  return String(texto ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").replace(/\d+/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * @param {unknown} raw  [{ texto, seccion, categoria }] o null
 * @param {(message: string) => any} fail
 * @returns {Array<{ texto: string, seccion: string, categoria: string }> | null}  null cuando no hay ninguna
 */
export function normalizeReglas(raw, fail) {
  if (raw == null) return null;
  if (!Array.isArray(raw)) fail("Las reglas no son válidas");
  const lista = /** @type {any[]} */ (raw);
  if (lista.length > MAX_REGLAS) fail(`Caben hasta ${MAX_REGLAS} reglas`);
  const seen = new Set();
  const out = [];
  for (const row of lista) {
    if (!row || typeof row !== "object" || Array.isArray(row)) fail("Una regla no es válida");
    const texto = String(row.texto ?? "").replace(/\s+/g, " ").trim();
    if (!texto) fail("Una regla necesita las palabras que busca");
    if (texto.length > TEXTO_MAX) fail(`Las palabras de una regla caben en ${TEXTO_MAX} caracteres`);
    if (!textoRegla(texto)) fail(`«${texto}» no tiene letras para buscar`);
    if (!SECCIONES_REGLA.includes(row.seccion)) fail(`La regla «${texto}» no tiene un tipo válido`);
    const categoria = String(row.categoria ?? "").trim();
    if (!categoria) fail(`La regla «${texto}» necesita su categoría`);
    // Entra y sale pueden tener la misma palabra con reglas distintas.
    const clave = `${row.seccion === "ingreso" ? "+" : "-"}${textoRegla(texto)}`;
    if (seen.has(clave)) fail(`Ya hay una regla para «${texto}»`);
    seen.add(clave);
    out.push({ texto, seccion: row.seccion, categoria });
  }
  return out.length ? out : null;
}

/** Lectura tolerante de lo guardado: algo roto cuenta como «sin reglas». @param {unknown} raw */
export function leerReglas(raw) {
  try {
    return normalizeReglas(raw, (message) => {
      throw new Error(message);
    });
  } catch {
    return null;
  }
}

/**
 * La regla que ordena un texto del banco, o null. Un ingreso solo toma reglas
 * de ingreso y un gasto solo de gasto. Si varias encajan, gana la que busca
 * más palabras (la más precisa); empate, la primera de la lista.
 * @param {string} texto  texto del banco
 * @param {number} centavos  con signo: negativo sale, positivo entra
 * @param {Array<{ texto: string, seccion: string, categoria: string }> | null | undefined} reglas
 */
export function reglaPara(texto, centavos, reglas) {
  if (!centavos || !Array.isArray(reglas) || !reglas.length) return null;
  const donde = ` ${textoRegla(texto)} `;
  if (!donde.trim()) return null;
  let mejor = null;
  let largo = -1;
  for (const regla of reglas) {
    if ((regla.seccion === "ingreso") !== (centavos > 0)) continue;
    const busca = textoRegla(regla.texto);
    if (busca && donde.includes(` ${busca} `) && busca.length > largo) {
      mejor = regla;
      largo = busca.length;
    }
  }
  return mejor;
}

/** Propuesta para captura escrita a mano. Solo usa categorías existentes
 * del tipo elegido; nunca asigna automáticamente un acreedor o una cuenta.
 * La persona puede mantener su elección explícita o quitar la sugerencia.
 */
export function reglaParaCaptura(texto, direction, raw, categories) {
  if (!["variable", "ingreso", "ahorro"].includes(direction) || !Array.isArray(categories)) return null;
  const allowed = direction === "variable" ? ["variable", "fijo"] : [direction];
  const reglas = (leerReglas(raw) || []).filter(rule =>
    allowed.includes(rule.seccion) && categories.some(category => category.group === rule.seccion && category.name === rule.categoria));
  const rule = reglaPara(texto, direction === "ingreso" ? 1 : -1, reglas);
  return rule ? { group: rule.seccion, name: rule.categoria } : null;
}

/** Suggest only an existing, same-section category for an uncategorized
 * recorded expense. Bank evidence is preferred over a user-edited note.
 * This does not change the row or learn a rule from incidental history.
 */
export function reglaParaPendiente(txn, raw, categories) {
  if (!txn || txn.name || txn.transferGroupId != null || !["variable", "fijo"].includes(txn.section) ||
      typeof txn.amount !== "number" || !Number.isFinite(txn.amount) || txn.amount <= 0 ||
      !Number.isSafeInteger(Math.round(txn.amount * 100)) ||
      Math.abs(txn.amount * 100 - Math.round(txn.amount * 100)) > 1e-5 ||
      !Array.isArray(categories)) return null;
  const reglas = (leerReglas(raw) || []).filter(rule => rule.seccion === txn.section &&
    categories.some(category => category.group === rule.seccion && category.name === rule.categoria));
  const texto = txn.bank?.text || txn.notes || "";
  const rule = reglaPara(texto, -Math.round(txn.amount * 100), reglas);
  return rule ? { name: rule.categoria, clave: `${txn.section}:${textoRegla(texto)}` } : null;
}

/**
 * Al renombrar una categoría, sus reglas la siguen. `section` limita el cambio
 * a un tipo, como renameUses.
 * @param {Array<{ texto: string, seccion: string, categoria: string }> | null | undefined} reglas
 * @param {unknown} oldName
 * @param {unknown} newName
 * @param {string | null} [section]
 */
export function renameReglas(reglas, oldName, newName, section = null) {
  const list = Array.isArray(reglas) ? reglas : [];
  const from = String(oldName ?? "").trim();
  const to = String(newName ?? "").trim();
  if (!from || !to || from === to) return list.length ? list : null;
  const out = list.map((row) => (row.categoria === from && (!section || row.seccion === section) ? { ...row, categoria: to } : row));
  return out.length ? out : null;
}
