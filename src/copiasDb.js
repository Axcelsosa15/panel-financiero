/**
 * Copias del hogar en IndexedDB: el historial diario y el respaldo.
 *
 * localStorage da ~5 MB para todo. El hogar vivo y la base de la
 * sincronización se quedan ahí; las copias, que nadie lee al pintar, viven
 * aquí. Si IndexedDB no existe o falla, clientStore sigue con localStorage.
 *
 * Cada copia son dos fichas con la misma clave: el resumen (`indice`) y el
 * hogar como texto (`textos`), para listar sin cargar megas.
 */
import { retainDays } from "./backupHistory.js";
import { BACKUP_KEY, STORAGE_KEY, getStorage, writeBackupInfo } from "./storageSafety.js";

const DB_NAME = "panel-financiero-copias";
const LIMITE_MS = 10_000;
const VENCIDA = "IndexedDB no contestó a tiempo; no se escribió nada";
/** Marca de «falta borrar el historial»: si la app se cierra a medias, se termina al abrir. */
export const BORRAR_KEY = `${STORAGE_KEY}.historial-por-borrar`;
/** Un respaldo suelto tan nuevo puede ser de otra pestaña que aún no escribió su ficha. */
const RESPALDO_RECIENTE_MS = 10 * 60_000;
const DIA = "dia:";
const RESPALDO = "respaldo:";

/* ---------- la base ---------- */

function abrir() {
  return new Promise((resolve, reject) => {
    const pedido = globalThis.indexedDB.open(DB_NAME, 1);
    pedido.onupgradeneeded = () => {
      pedido.result.createObjectStore("indice", { keyPath: "clave" });
      pedido.result.createObjectStore("textos");
    };
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
    pedido.onblocked = () => reject(new Error("IndexedDB ocupada"));
  });
}

/**
 * Una conexión por operación: iOS corta las que quedan abiertas al pasar la app
 * al fondo. Resuelve cuando la transacción termina, no cuando se pide.
 */
async function transaccion(tiendas, modo, hacer, turno = null) {
  const db = await abrir();
  try {
    return await new Promise((resolve, reject) => {
      if (turno?.vencida) { reject(new Error(VENCIDA)); return; }
      const tx = db.transaction(tiendas, modo);
      // Si la operación vence a mitad, la escritura se cancela: no aterriza tarde.
      const cancelar = () => { try { tx.abort(); } catch { /* ya terminó */ } };
      turno?.alVencer.add(cancelar);
      let pedido = null;
      tx.oncomplete = () => { turno?.alVencer.delete(cancelar); resolve(pedido?.result); };
      tx.onerror = () => { turno?.alVencer.delete(cancelar); reject(tx.error); };
      tx.onabort = () => { turno?.alVencer.delete(cancelar); reject(tx.error || new Error("IndexedDB canceló la escritura")); };
      pedido = hacer(tx);
    });
  } finally {
    db.close();
  }
}

const real = {
  poner: (ficha, texto, turno) => transaccion(["indice", "textos"], "readwrite", (tx) => {
    tx.objectStore("indice").put(ficha);
    tx.objectStore("textos").put(texto, ficha.clave);
  }, turno),
  texto: (clave) => transaccion(["textos"], "readonly", (tx) => tx.objectStore("textos").get(clave)),
  fichas: () => transaccion(["indice"], "readonly", (tx) => tx.objectStore("indice").getAll()),
  quitar: (claves, turno) => transaccion(["indice", "textos"], "readwrite", (tx) => {
    for (const clave of claves) {
      tx.objectStore("indice").delete(clave);
      tx.objectStore("textos").delete(clave);
    }
  }, turno),
};

let almacen = null;
let cola = Promise.resolve();
let limiteMs = LIMITE_MS;

function actual() {
  if (almacen) return almacen;
  try {
    return globalThis.indexedDB ? real : null;
  } catch {
    return null;
  }
}

/** Solo para pruebas en Node, donde no hay IndexedDB. */
export function usarAlmacenDeCopias(otro, { limite = LIMITE_MS } = {}) {
  almacen = otro;
  cola = Promise.resolve();
  limiteMs = limite;
}

export function hayCopiasDb() {
  return Boolean(actual());
}

const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Las operaciones van en fila; si falta un borrado, ese va primero.
 *
 * PF-AUDIT-086: a los 10 s la operación se da por fallida, pero antes seguía
 * corriendo y podía escribir después (tras el borrado al salir de la cuenta, o
 * encima de una copia más nueva del mismo día). Ahora, al vencer, sus
 * escrituras pendientes se cancelan y las siguientes se niegan; y la fila no
 * se suelta hasta que esa operación termina de verdad (con un tope igual, para
 * que una IndexedDB colgada no bloquee para siempre).
 */
function enFila(hacer) {
  const turno = { vencida: false, alVencer: new Set() };
  let interna = Promise.resolve();
  const resultado = cola.then(() => {
    const base = actual();
    if (!base) throw new Error("Sin IndexedDB");
    const vigilar = (fn) => (...args) => {
      if (turno.vencida) return Promise.reject(new Error(VENCIDA));
      return fn(...args, turno);
    };
    const db = { ...base, poner: vigilar(base.poner), quitar: vigilar(base.quitar) };
    interna = (async () => {
      await terminarBorrado(db);
      return hacer(db);
    })();
    let reloj;
    const tope = new Promise((_, reject) => {
      reloj = setTimeout(() => {
        turno.vencida = true;
        for (const cancelar of turno.alVencer) cancelar();
        reject(new Error("IndexedDB no contestó"));
      }, limiteMs);
    });
    return Promise.race([interna, tope]).finally(() => clearTimeout(reloj));
  });
  cola = resultado.then(() => {}, () => Promise.race([interna.then(() => {}, () => {}), esperar(limiteMs)]));
  return resultado;
}

function local(clave) {
  try {
    return getStorage()?.getItem(clave) ?? null;
  } catch {
    return null;
  }
}

/* ---------- historial diario ---------- */

const dias = (fichas) => fichas.filter((ficha) => ficha.clave.startsWith(DIA));

async function terminarBorrado(db) {
  // If the cleanup marker can't be read, do not assume it is absent.
  // No read or new daily write should proceed without a confirmed cleanup.
  const store = getStorage();
  if (!store) throw new Error("No se pudo comprobar el historial");
  if (!store.getItem(BORRAR_KEY)) return;
  await db.quitar(dias(await db.fichas()).map((ficha) => ficha.clave));
  if (dias(await db.fichas()).length) throw new Error("No se confirmó el borrado del historial");
  store.removeItem(BORRAR_KEY);
  if (store.getItem(BORRAR_KEY) !== null) throw new Error("No se confirmó el fin del borrado");
}

/** Pone (o actualiza) la copia de un día y suelta las que ya no tocan. */
export function guardarCopiaDelDia({ day, savedAt, txnCount, texto, now = new Date() }) {
  return enFila(async (db) => {
    const clave = DIA + day;
    const previas = dias(await db.fichas());
    // Al traer copias viejas de localStorage, una más nueva del mismo día manda.
    if (previas.some((ficha) => ficha.clave === clave && String(ficha.savedAt) > String(savedAt))) return;
    await db.poner({ clave, day, savedAt, txnCount }, texto);
    const quedan = retainDays([...previas.map((ficha) => ficha.day), day], { now });
    const sobran = previas.filter((ficha) => !quedan.has(ficha.day)).map((ficha) => ficha.clave);
    if (sobran.length) await db.quitar(sobran);
  });
}

export function listarCopiasDelDia() {
  return enFila(async (db) => dias(await db.fichas())
    .map(({ day, savedAt, txnCount }) => ({ id: day, day, savedAt, txnCount })));
}

export function leerCopiaDelDia(day) {
  return enFila((db) => db.texto(DIA + day)).then((texto) => (texto ? JSON.parse(texto) : null));
}

/** Al cerrar sesión: nadie más debe ver estas copias. */
export function borrarCopiasDelDia() {
  if (!hayCopiasDb()) return;
  try {
    getStorage()?.setItem(BORRAR_KEY, "1");
  } catch {
    // Sin sitio para la marca: se borra ahora de todas formas.
  }
  enFila(async (db) => db.quitar(dias(await db.fichas()).map((ficha) => ficha.clave))).catch(() => {});
}

/* ---------- respaldo ---------- */

/**
 * Guarda un respaldo y deja su ficha en localStorage.
 * @param {string} texto
 * @param {{label?: string, savedAt?: string, siSigue?: string|null, vigente?: () => boolean}} [options]
 * @returns {Promise<boolean>} false si no se pudo; el respaldo anterior sigue
 */
export function guardarRespaldo(texto, { label = "", savedAt = new Date().toISOString(), siSigue, vigente = () => true } = {}) {
  return enFila(async (db) => {
    if (!vigente()) return false;
    // Si mientras tanto alguien puso otro respaldo, ese manda.
    const previo = siSigue === undefined ? local(BACKUP_KEY) : siSigue;
    const clave = `${RESPALDO}${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    await db.poner({ clave, savedAt, label, creado: Date.now() }, texto);
    if (vigente() && local(BACKUP_KEY) === previo) {
      if (writeBackupInfo({ savedAt, label, db: clave })) return true;
      // Si no sabemos si la ficha llegó a escribirse, no borremos su
      // texto: podría ser la única copia que esa ficha referencia.
      try {
        const raw = getStorage().getItem(BACKUP_KEY);
        if (JSON.parse(raw || "null")?.db === clave) return false;
      } catch {
        return false; // limpiarRespaldos revisará más adelante las referencias.
      }
    }
    await db.quitar([clave]);
    return false;
  }).catch(() => false);
}

export function leerRespaldo(clave) {
  return enFila((db) => db.texto(clave)).then((texto) => (texto ? JSON.parse(texto) : null));
}

/** Respaldos que alguien usa: el del aparato y los de quien salió de su cuenta. */
function respaldosEnUso() {
  const uso = new Set();
  const store = getStorage();
  for (let i = 0; i < (store?.length ?? 0); i += 1) {
    const clave = store.key(i);
    if (clave !== BACKUP_KEY && !clave?.startsWith(`${STORAGE_KEY}.pendiente.`)) continue;
    const guardado = JSON.parse(store.getItem(clave) || "null");
    const db = guardado?.db || guardado?.backup?.db;
    if (db) uso.add(db);
  }
  return uso;
}

/** Borra los respaldos que ya no usa nadie. */
export function limpiarRespaldos({ edadMs = RESPALDO_RECIENTE_MS } = {}) {
  if (!hayCopiasDb()) return Promise.resolve();
  return enFila(async (db) => {
    const fichas = (await db.fichas()).filter((ficha) => ficha.clave.startsWith(RESPALDO));
    if (!fichas.length) return;
    const uso = respaldosEnUso(); // si algo no se puede leer, lanza y no se borra nada
    const sueltos = fichas.filter((ficha) => !uso.has(ficha.clave) && Date.now() - ficha.creado >= edadMs);
    if (sueltos.length) await db.quitar(sueltos.map((ficha) => ficha.clave));
  }).catch(() => {});
}
