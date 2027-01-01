/**
 * Guardarraíles del almacén del navegador (Pages / localStorage).
 *
 * Reglas que impone este módulo:
 *  1. Un payload ilegible NUNCA se sobrescribe en silencio: se pone en cuarentena
 *     bajo QUARANTINE_KEY y el error llega a la UI para que el hogar se pueda rescatar.
 *  2. Una escritura que falla (cuota llena, almacén bloqueado) da un mensaje accionable
 *     en español, no un DOMException crudo. El valor anterior sigue intacto.
 *  3. Antes de una operación destructiva (importar con «Reemplazar todo», empezar de
 *     cero) se guarda un respaldo recuperable bajo BACKUP_KEY.
 */
import { recordarNombres } from "./registroErrores.js";

export const STORAGE_KEY = "panel-financiero-model-v1";
export const QUARANTINE_KEY = `${STORAGE_KEY}.cuarentena`;
export const BACKUP_KEY = `${STORAGE_KEY}.respaldo`;

/** Esquema del modelo guardado. Subirlo obliga a migrateModel a tocar los datos viejos. */
export const MODEL_VERSION = 1;

/** Error de almacén con mensaje en español y una pista de qué pasó. */
export class StorageError extends Error {
  /** @param {string} message @param {{kind?:string,cause?:unknown}} [options] */
  constructor(message, { kind = "desconocido", cause } = {}) {
    super(message);
    this.name = "StorageError";
    this.kind = kind;
    if (cause) this.cause = cause;
  }
}

/** localStorage o null (modo privado, cookies bloqueadas, SSR, pruebas en Node). */
export function getStorage(storage) {
  if (storage) return storage;
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}

function isQuotaError(error) {
  if (!error) return false;
  const name = error.name || "";
  return (
    name === "QuotaExceededError" ||
    name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    error.code === 22 ||
    error.code === 1014
  );
}

/**
 * Escribe el modelo. No pierde el valor anterior si falla: setItem que lanza
 * deja intacto lo que ya estaba guardado.
 * @throws {StorageError}
 */
export function writeModel(model, { storage, recoverQuota = null, returnRaw = false } = {}) {
  const store = getStorage(storage);
  if (!store) {
    throw new StorageError(
      "Este navegador no deja guardar datos (modo privado o almacenamiento bloqueado). Descarga el JSON para no perder lo que escribas.",
      { kind: "sin-almacen" },
    );
  }
  let text;
  try {
    text = JSON.stringify(model);
  } catch (error) {
    throw new StorageError("No se pudo serializar el hogar para guardarlo.", { kind: "serializacion", cause: error });
  }
  const storageFailure = error => isQuotaError(error)
    ? new StorageError("El almacenamiento del navegador está lleno. Lo último no se guardó: descarga el JSON y conserva tus datos hasta poder liberar espacio.", { kind: "cuota", cause: error })
    : new StorageError("El navegador rechazó la escritura. Lo último no se guardó.", { kind: "escritura", cause: error });
  // Remember the previous value only for the opt-in, one-shot quota recovery.
  // If a concurrent writer is observed, never overwrite its newer household.
  let before, captured = false;
  if (typeof recoverQuota === "function") {
    try { before = store.getItem(STORAGE_KEY); captured = true; } catch { /* no safe retry */ }
  }
  try {
    store.setItem(STORAGE_KEY, text);
  } catch (error) {
    let recovered = false;
    if (isQuotaError(error) && captured) {
      try {
        recovered = store.getItem(STORAGE_KEY) === before && recoverQuota(store, before) === true
          && store.getItem(STORAGE_KEY) === before;
      } catch { /* original write failed: preserve its error */ }
    }
    if (!recovered) throw storageFailure(error);
    try { store.setItem(STORAGE_KEY, text); } catch (retryError) { throw storageFailure(retryError); }
  }
  recordarNombres(model);
  // Un navegador puede ignorar setItem sin lanzar, o una pestaña puede
  // cambiar el hogar antes de confirmar. No anunciar un éxito sin evidencia.
  const noConfirmado = "No se confirmó el guardado. Recarga el panel y revisa si aparece el cambio antes de repetirlo.";
  let actual;
  try {
    actual = store.getItem(STORAGE_KEY);
  } catch (error) {
    // La escritura pudo quedar en disco; no la rebobines ni invites a repetir.
    throw new StorageError(noConfirmado, { kind: "lectura", cause: error });
  }
  if (actual !== text) throw new StorageError(noConfirmado, { kind: "escritura" });
  // Internal caller can reuse the exact confirmed bytes for the undo fence.
  return returnRaw ? actual : model;
}

/** Confirm a small set of browser-storage changes before a session closes.
 * Do not report completion on a rejected or silently ignored write. On failure
 * restore previously observed values when they still match our attempted
 * changes; never overwrite an independently changed value. */
export function replaceStoredEntries(store, entries) {
  const attempted = [];
  try {
    for (const {key,before,after} of entries) {
      if (store.getItem(key) !== before) throw new Error("El almacenamiento cambió");
      if (before === after) continue;
      attempted.push({key,before,after});
      if (after === null) store.removeItem(key);
      else store.setItem(key,after);
      if (store.getItem(key) !== after) throw new Error("Escritura no confirmada");
    }
    for (const {key,after} of entries) if (store.getItem(key) !== after) throw new Error("Confirmación falló");
  } catch {
    for (const {key,before,after} of attempted.reverse()) {
      try {
        const current = store.getItem(key);
        if (current !== after || current === before) continue;
        if (before === null) store.removeItem(key);
        else store.setItem(key,before);
      } catch {
        // The browser may reject recovery writes too. The caller stays in
        // the current session and can retry or export the saved copy.
      }
    }
    throw new StorageError("No se confirmó que los datos de este aparato se apartaran. No se cerró la sesión: revisa el almacenamiento y vuelve a intentar.", {kind:"escritura"});
  }
}

/**
 * Lee el modelo crudo.
 * @returns {{ status: "vacio" } | { status: "ok", raw: object } | { status: "corrupto", error: StorageError }}
 */
export function readModel({ storage } = {}) {
  const store = getStorage(storage);
  if (!store) {
    return {
      status: "corrupto",
      error: new StorageError(
        "Este navegador no deja leer datos guardados (modo privado o almacenamiento bloqueado).",
        { kind: "sin-almacen" },
      ),
    };
  }
  let text = null;
  try {
    text = store.getItem(STORAGE_KEY);
  } catch (error) {
    return {
      status: "corrupto",
      error: new StorageError("No se pudo leer el almacenamiento del navegador.", { kind: "lectura", cause: error }),
    };
  }
  if (text == null || text === "") return { status: "vacio" };

  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { status: "corrupto", error: quarantine(store, text, "El hogar guardado no es JSON válido.", error) };
  }
  if (!isModelShape(parsed)) {
    return {
      status: "corrupto",
      error: quarantine(store, text, "El hogar guardado no tiene la forma esperada.", null),
    };
  }
  recordarNombres(parsed);
  return { status: "ok", raw: parsed };
}

/** Forma mínima que hace reconocible a un modelo guardado. */
export function isModelShape(value) {
  return Boolean(value && value.household && value.settings && Array.isArray(value.debts));
}

/**
 * Aparta el payload ilegible en vez de borrarlo, y devuelve el error a mostrar.
 * Si ni la cuarentena se puede escribir, el original se queda donde está.
 */
function quarantine(store, text, reason, cause) {
  let saved = false, preservedPrior = false;
  try {
    const previous=store.getItem(QUARANTINE_KEY);
    if(previous===text)saved=true;
    else if(previous==null){
      store.setItem(QUARANTINE_KEY,text);
      saved=store.getItem(QUARANTINE_KEY)===text;
    } else preservedPrior=true;
  } catch { /* Never claim a second copy when the write/readback failed. */ }
  const where = saved ? "El panel no lo sobrescribió y apartó una copia igual." : preservedPrior
    ? "El panel no lo sobrescribió ni reemplazó otra copia dañada previa."
    : "El panel no lo sobrescribió; no se confirmó otra copia, así que no lo borres.";
  return new StorageError(
    `${reason} ${where} Descarga la copia dañada antes de hacer nada más: es lo que hace falta para rescatar tus datos.`,
    { kind: "corrupto", cause: cause || undefined },
  );
}

/**
 * Lo guardado que no se puede leer, tal cual está, para descargarlo. Null si
 * lo de ahora se lee bien: entonces lo que toca es «Descargar JSON».
 */
export function readDamagedText({ storage } = {}) {
  const store = getStorage(storage);
  if (!store) return null;
  try {
    const text = store.getItem(STORAGE_KEY);
    if (!text) return null;
    try {
      if (isModelShape(JSON.parse(text))) return null;
    } catch {
      // No es JSON: es justo lo que hay que rescatar.
    }
    return text;
  } catch {
    return null;
  }
}

/** A distinct earlier quarantine can be the only recoverable version of
 * older data. Read raw bytes without writing or interpreting either copy.
 * @param {{storage?: Storage}} [options]
 */
export function readPriorDamagedText({ storage } = {}) {
  const store=getStorage(storage);
  if(!store)return null;
  let prior;
  try {prior=store.getItem(QUARANTINE_KEY);} catch {return null;}
  if(typeof prior!=="string"||prior==="")return null;
  try {return prior===store.getItem(STORAGE_KEY)?null:prior;} catch {return prior;}
}

/**
 * Reemplaza una copia solo si se puede confirmar. Una lectura inicial fallida
 * tampoco autoriza a pisar una copia que no alcanzamos a leer.
 * Si setItem tuvo éxito pero la lectura de confirmación falló, conservamos
 * el valor anterior (incluida una ficha de IndexedDB), sin cambiar el hogar.
 */
function replaceBackupText(store, text) {
  let previous;
  try {
    previous = store.getItem(BACKUP_KEY);
    store.setItem(BACKUP_KEY, text);
  } catch {
    return false; // setItem que lanza no modifica el valor anterior.
  }
  try {
    return store.getItem(BACKUP_KEY) === text;
  } catch {
    if (previous !== null) {
      // Puede haber llegado otra copia desde otra pestaña; no la pisamos
      // si alcanzamos a leerla. Sin lectura, intentamos recuperar la anterior.
      let current = text;
      try { current = store.getItem(BACKUP_KEY); } catch { /* lectura incierta */ }
      if (current === text) {
        try { store.setItem(BACKUP_KEY, previous); } catch { /* almacén inaccesible */ }
      }
    }
    // Si no había copia, dejamos la recién escrita por si es recuperable.
    return false;
  }
}

/** Copia recuperable antes de una operación destructiva. */
export function writeBackup(model, { storage, label = "" } = {}) {
  const store = getStorage(storage);
  if (!store) return null;
  const entry = { savedAt: new Date().toISOString(), label, model };
  try {
    const text = JSON.stringify(entry);
    return replaceBackupText(store, text) ? entry : null;
  } catch {
    // Devuelve null; quien llama decide si bloquea (requireSnapshot sí bloquea:
    // sin respaldo no se reemplaza el hogar).
    return null;
  }
}

/**
 * Fecha y motivo del respaldo, esté entero aquí o en IndexedDB (entonces aquí
 * solo queda su ficha y `db` dice cuál es).
 * @returns {{ savedAt: string, label: string, db: string|null } | null}
 */
export function readBackupInfo({ storage } = {}) {
  try {
    const entry = JSON.parse(getStorage(storage)?.getItem(BACKUP_KEY) || "null");
    if (!entry || !(typeof entry.db === "string" || isModelShape(entry.model))) return null;
    return { savedAt: entry.savedAt || "", label: entry.label || "", db: entry.db || null };
  } catch {
    return null;
  }
}

/** Deja la ficha de un respaldo que está en IndexedDB. */
export function writeBackupInfo({ savedAt = "", label = "", db }, { storage } = {}) {
  try {
    const store = getStorage(storage);
    const text = JSON.stringify({ savedAt, label, db });
    return replaceBackupText(store, text);
  } catch {
    return false;
  }
}

/** @returns {{ savedAt: string, label: string, model: object } | null} */
export function readBackup({ storage } = {}) {
  const store = getStorage(storage);
  if (!store) return null;
  let text = null;
  try {
    text = store.getItem(BACKUP_KEY);
  } catch {
    return null;
  }
  if (!text) return null;
  try {
    const entry = JSON.parse(text);
    if (!isModelShape(entry?.model)) return null;
    return { savedAt: entry.savedAt || "", label: entry.label || "", model: entry.model };
  } catch {
    return null;
  }
}

export function clearBackup({ storage } = {}) {
  const store = getStorage(storage);
  if (!store) return;
  try {
    store.removeItem(BACKUP_KEY);
  } catch {
    // Nada que hacer: el respaldo es un extra, no un dato vivo.
  }
}
