/**
 * Deshacer la última acción destructiva, igual en los dos runtimes.
 *
 * Por qué por ACCIÓN y no por llamada: «Quitar 12 movimientos» es un solo gesto
 * del usuario pero son 12 bajas seguidas. Un deshacer por llamada devolvería un
 * movimiento y parecería que funcionó, perdiendo los otros once en silencio.
 * Por eso todo lo que ocurre dentro de un mismo save() comparte un identificador
 * de grupo: se guarda UNA foto, antes de la primera baja del grupo, y deshacer
 * restaura esa foto entera.
 *
 * Alcance deliberado: solo bajas, y la importación del banco, que mete muchos
 * movimientos de golpe. Editar un campo no entra, porque el valor
 * anterior sigue a la vista y se vuelve a teclear; una fila borrada no.
 * Cualquier guardado de otra acción (anotar, editar) quita el deshacer, porque
 * la foto ya no incluye ese cambio.
 *
 * La foto es de profundidad 1. En el navegador sobrevive a recargar la pestaña
 * (clientStore.js la guarda en sessionStorage) y se pierde al cerrarla; en Node
 * vive en memoria y se pierde al reiniciar el proceso. Para lo irreversible de
 * verdad —importar, empezar de cero— está el respaldo de storageSafety.js y
 * data/backups, que sí sobrevive.
 */

/** Etiquetas por tipo de baja: [singular, plural]. */
const LABELS = {
  txn: ["el movimiento", "%d movimientos"],
  transfer: ["la transferencia", "%d transferencias"],
  debt: ["el pasivo", "%d pasivos"],
  category: ["la categoría", "%d categorías"],
  budget: ["la línea de presupuesto", "%d líneas de presupuesto"],
  month: ["el mes", "%d meses"],
  account: ["la cuenta", "%d cuentas"],
  accountKind: ["el cambio de tipo", "%d cambios de tipo"],
  propEval: ["la evaluación", "%d evaluaciones"],
  investment: ["la inversión", "%d inversiones"],
  investmentAccount: ["la cuenta de inversión", "%d cuentas de inversión"],
  investmentGoal: ["la meta", "%d metas"],
  saving: ["el ahorro", "%d ahorros"],
  payment: ["el pago suelto", "%d pagos sueltos"],
  plan: ["el gasto planeado", "%d gastos planeados"],
  journal: ["el cierre del día", "%d cierres"],
  recurring: ["el recurrente", "%d recurrentes"],
  bankImport: ["la importación del banco", "%d importaciones del banco"],
};

/** Lo que se puede deshacer sin ser una baja: el aviso no dice «Se quitó». */
const ALTAS = new Set(["bankImport","accountKind"]);

/** Tipos de baja que este historial sabe nombrar. */
export const UNDO_KINDS = Object.freeze(Object.keys(LABELS));

/**
 * Texto para la barra de deshacer, a partir de cuántas bajas de cada tipo
 * hubo en la acción.
 * @param {Record<string, number>} counts
 * @returns {string} p. ej. "12 movimientos", "la cuenta", "5 cambios"
 */
export function describeUndo(counts) {
  const kinds = Object.keys(counts || {}).filter((kind) => counts[kind] > 0);
  if (kinds.length === 0) return "";
  const total = kinds.reduce((sum, kind) => sum + counts[kind], 0);
  if (kinds.length > 1) return `${total} cambios`;
  const [kind] = kinds;
  const pair = LABELS[kind];
  if (!pair) return total === 1 ? "el cambio" : `${total} cambios`;
  return total === 1 ? pair[0] : pair[1].replace("%d", String(total));
}

/**
 * Historial de deshacer de profundidad 1, agrupado por acción.
 *
 * @param {() => object} snapshot  devuelve el modelo actual (ya clonado o serializable)
 */
export function createUndoHistory(snapshot) {
  /** Grupo que se está ejecutando ahora, puesto por save() antes de la acción. */
  let currentGroup = null;
  /** Grupo del que ya se tomó foto, para no fotografiar dos veces la misma acción. */
  let snapshotGroup = null;
  /** { group, model, counts, savedAt } o null */
  let entry = null;

  return {
    /** Abre una acción del usuario. Todo lo que pase con este id es un solo deshacer. */
    begin(group) {
      currentGroup = group || null;
    },

    /**
     * Registra una baja. Toma la foto si es la primera del grupo.
     *
     * Llamar ANTES de mutar: la foto tiene que ser del estado previo. Como eso
     * obliga a registrar antes de saber si la baja va a salir bien, devuelve una
     * función que deshace el registro; quien muta la llama si la operación
     * falla, para no ofrecer «Deshacer» de algo que no llegó a pasar.
     *
     * @param {string} kind
     * @param {number} [n] cuántas bajas cuenta (un lote cuenta las suyas)
     * @returns {() => void} revierte este registro
     */
    record(kind, n = 1) {
      const group = currentGroup || `suelta-${Date.now()}-${Math.random()}`;
      const previousEntry = entry;
      const previousGroup = snapshotGroup;
      const previousCount = entry && snapshotGroup === group ? entry.counts[kind] : undefined;
      if (snapshotGroup !== group || !entry) {
        entry = { group, model: snapshot(), counts: {}, savedAt: new Date().toISOString() };
        snapshotGroup = group;
      }
      entry.counts[kind] = (entry.counts[kind] || 0) + n;
      return () => {
        if (entry === previousEntry && entry) {
          if (previousCount === undefined) delete entry.counts[kind];
          else entry.counts[kind] = previousCount;
        } else {
          entry = previousEntry;
        }
        snapshotGroup = previousGroup;
      };
    },

    /** Lo que la UI pinta en la barra, o null si no hay nada que deshacer. */
    info() {
      if (!entry) return null;
      const label = describeUndo(entry.counts);
      if (!label) return null;
      // `count` va aparte para que el texto concuerde: «Se quitó el movimiento»
      // frente a «Se quitaron 8 movimientos».
      const count = Object.values(entry.counts).reduce((sum, n) => sum + n, 0);
      const alta = Object.keys(entry.counts).every((kind) => ALTAS.has(kind));
      return { label, count, savedAt: entry.savedAt, ...(alta ? { alta } : {}) };
    },

    /** El modelo a restaurar, o null. No borra la entrada: eso lo hace clear(). */
    take() {
      return entry ? entry.model : null;
    },

    /**
     * Avisa que se guardó algo que no es una baja. Si viene de otra acción del
     * usuario, la foto ya no sirve: restaurarla borraría en silencio lo que se
     * anotó después (quitar A, anotar C, deshacer => C desaparecía). Dentro de
     * la misma acción que tomó la foto, la foto sigue valiendo.
     */
    noteWrite() {
      if (!entry) return;
      if (currentGroup && currentGroup === snapshotGroup) return;
      entry = null;
      snapshotGroup = null;
    },

    clear() {
      entry = null;
      snapshotGroup = null;
    },

    /** La entrada completa, para guardarla fuera de la memoria, o null. */
    dump() {
      return entry;
    },

    /** Recupera una entrada guardada con dump(). Lo que no tenga su forma se ignora. */
    restore(saved) {
      if (!saved?.group || !saved.model || !describeUndo(saved.counts)) return false;
      entry = saved;
      snapshotGroup = saved.group;
      return true;
    },
  };
}
