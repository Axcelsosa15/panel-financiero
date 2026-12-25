/**
 * Herramientas › Reglas: «ordénalo una vez». Puro: lee el estado y devuelve lo
 * que la pantalla muestra; guardar es cosa de la pantalla (api.patchSettings y
 * api.patchTxn). Las reglas en sí viven en server/reglasSettings.js.
 */
import { leerReglas, reglaPara, textoRegla, MAX_REGLAS, TEXTO_MAX } from "../../server/reglasSettings.js";
import { expenseCategories } from "./simpleModel.js";

/** @typedef {{ texto: string, seccion: string, categoria: string }} Regla */

const ETIQUETA = { fijo: "Fijo", variable: "Variable", ahorro: "Ahorro", deuda: "Pasivo", ingreso: "Ingreso" };

/** @param {any} state */
export function reglasGuardadas(state) {
  return leerReglas(state?.settings?.reglas) || [];
}

/** Las categorías a las que puede mandar una regla, como en Importar del banco. */
/** @param {any} state */
export function destinosRegla(state) {
  /** @param {string} group */
  const grupo = (group) => (state?.categories || []).filter((/** @type {any} */ row) => row.group === group).map((/** @type {any} */ row) => ({ name: row.name, group }));
  const deudas = (state?.debts?.rows || []).map((/** @type {any} */ row) => ({ name: row.name, group: "deuda" }));
  const vistos = new Set();
  return [...expenseCategories(state || {}), ...grupo("ahorro"), ...deudas, ...grupo("ingreso")]
    .map((/** @type {{ name: string, group: string }} */ row) => ({ valor: `${row.group}:${row.name}`, seccion: row.group, categoria: row.name, texto: `${row.name} · ${ETIQUETA[/** @type {keyof typeof ETIQUETA} */ (row.group)] || row.group}` }))
    .filter((row) => !vistos.has(row.valor) && vistos.add(row.valor));
}

/** Etiqueta corta del tipo de una regla. */
/** @param {string} seccion */
export function etiquetaSeccion(seccion) {
  return ETIQUETA[/** @type {keyof typeof ETIQUETA} */ (seccion)] || seccion;
}

/**
 * Las palabras que se proponen para una regla nueva a partir de un texto del
 * banco: las tres primeras, sin cifras ni signos.
 * @param {string} texto
 */
export function textoSugerido(texto) {
  return textoRegla(texto).split(" ").slice(0, 3).join(" ").slice(0, TEXTO_MAX);
}

/**
 * La lista con una regla más, o un mensaje si no cabe o ya existe.
 * @param {Regla[]} reglas
 * @param {Regla} nueva
 * @returns {{ reglas: Regla[] } | { error: string }}
 */
export function agregarRegla(reglas, nueva) {
  const texto = String(nueva.texto || "").replace(/\s+/g, " ").trim();
  if (!texto) return { error: "Escribe las palabras que aparecen en el banco" };
  if (texto.length > TEXTO_MAX) return { error: `Usa ${TEXTO_MAX} caracteres o menos` };
  if (!textoRegla(texto)) return { error: "Escribe al menos una palabra con letras" };
  if (!nueva.categoria) return { error: "Elige a qué categoría va" };
  if (reglas.length >= MAX_REGLAS) return { error: `Caben hasta ${MAX_REGLAS} reglas` };
  const lado = (/** @type {Regla} */ r) => (r.seccion === "ingreso" ? "+" : "-");
  if (reglas.some((r) => lado(r) === lado(nueva) && textoRegla(r.texto) === textoRegla(texto))) return { error: `Ya hay una regla para «${texto}»` };
  return { reglas: [...reglas, { texto, seccion: nueva.seccion, categoria: nueva.categoria }] };
}

/**
 * Movimientos ya importados del banco a los que una regla les cambiaría la
 * categoría, dentro del mismo tipo. Sin transferencias, sin los de fecha futura
 * y sin los que ya están donde dice la regla. El más reciente primero.
 * @param {any} state
 * @returns {Array<{ txn: any, regla: Regla }>}
 */
export function porOrdenar(state) {
  const reglas = reglasGuardadas(state);
  if (!reglas.length) return [];
  const destinos = new Set(destinosRegla(state).map((d) => d.valor));
  const salida = [];
  for (const row of state?.ledger || []) {
    for (const txn of row.transactions || []) {
      if (!txn.bank?.text || txn.transferGroupId != null || txn.section === "transferencia") continue;
      if (txn.amount == null || txn.amount === "" || (txn.date && txn.date > state.today)) continue;
      const centavos = Math.round(Number(txn.amount) * 100) * (txn.section === "ingreso" ? 1 : -1);
      const regla = reglaPara(txn.bank.text, centavos, reglas);
      if (!regla || !destinos.has(`${regla.seccion}:${regla.categoria}`)) continue;
      // Solo cambia la categoría dentro del mismo tipo: el tipo de un movimiento
      // ya guardado se cambia en Movimientos, donde se ve todo lo que mueve.
      if (txn.section !== regla.seccion || txn.name === regla.categoria) continue;
      salida.push({ txn, regla });
    }
  }
  return salida.sort((a, b) => String(b.txn.date || "").localeCompare(String(a.txn.date || "")) || b.txn.id - a.txn.id);
}
