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

export const STORAGE_KEY = "panel-financiero-model-v1";
export const QUARANTINE_KEY = `${STORAGE_KEY}.cuarentena`;
export const BACKUP_KEY = `${STORAGE_KEY}.respaldo`;

/** Esquema del modelo guardado. Subirlo obliga a migrateModel a tocar los datos viejos. */
export const MODEL_VERSION = 1;

/** Error de almacén con mensaje en español y una pista de qué pasó. */
export class StorageError extends Error {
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
export function writeModel(model, { storage } = {}) {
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
  try {
    store.setItem(STORAGE_KEY, text);
  } catch (error) {
    if (isQuotaError(error)) {
      throw new StorageError(
        "El almacenamiento del navegador está lleno. Lo último no se guardó: descarga el JSON y borra movimientos viejos o datos de otros sitios.",
        { kind: "cuota", cause: error },
      );
    }
    throw new StorageError("El navegador rechazó la escritura. Lo último no se guardó.", { kind: "escritura", cause: error });
  }
  return model;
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
  let saved = false;
  try {
    store.setItem(QUARANTINE_KEY, text);
    saved = true;
  } catch {
    saved = false;
  }
  const where = saved
    ? `Se guardó una copia sin tocar en «${QUARANTINE_KEY}» (consola del navegador → Application → Local Storage).`
    : `No se pudo apartar una copia, pero el dato original sigue en «${STORAGE_KEY}»: no lo borres si quieres rescatarlo.`;
  return new StorageError(
    `${reason} El panel no lo sobrescribió. ${where}`,
    { kind: "corrupto", cause: cause || undefined },
  );
}

/** Copia recuperable antes de una operación destructiva. */
export function writeBackup(model, { storage, label = "" } = {}) {
  const store = getStorage(storage);
  if (!store) return null;
  const entry = { savedAt: new Date().toISOString(), label, model };
  try {
    store.setItem(BACKUP_KEY, JSON.stringify(entry));
    return entry;
  } catch {
    // Devuelve null; quien llama decide si bloquea (requireSnapshot sí bloquea:
    // sin respaldo no se reemplaza el hogar).
    return null;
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
