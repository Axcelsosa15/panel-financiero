/**
 * Almacenamiento persistente del navegador (Storage API).
 *
 * El hogar vivo sigue en localStorage (ADR-001). Esto no mueve datos:
 * pide al navegador que no borre el origen cuando el disco se llena, y
 * lee si lo concedió y cuánto espacio hay. Si `navigator.storage` no
 * existe o rechaza, se informa y la app sigue igual.
 */

/** @param {{ persist?: Function, persisted?: Function, estimate?: Function } | null} [manager] */
export function getStorageManager(manager) {
  if (manager !== undefined) {
    return manager && typeof manager === "object" ? manager : null;
  }
  try {
    if (typeof navigator === "undefined") return null;
    const storage = navigator.storage;
    if (!storage || typeof storage !== "object") return null;
    return storage;
  } catch {
    return null;
  }
}

export function formatStorageBytes(bytes) {
  if (bytes == null || bytes === "") return null;
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return null;
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) {
    return `${(n / 1024).toLocaleString("es", { maximumFractionDigits: 1 })} KB`;
  }
  if (n < 1024 * 1024 * 1024) {
    return `${(n / (1024 * 1024)).toLocaleString("es", { maximumFractionDigits: 1 })} MB`;
  }
  return `${(n / (1024 * 1024 * 1024)).toLocaleString("es", { maximumFractionDigits: 1 })} GB`;
}

const unsupportedRequest = () => ({ supported: false, granted: false });

const emptyStatus = () => ({
  supported: false,
  canPersist: false,
  canEstimate: false,
  persisted: null,
  usage: null,
  quota: null,
});

/**
 * Pide almacenamiento persistente. Nunca lanza: un rechazo deja granted en false.
 * @param {{ manager?: { persist?: Function, persisted?: Function, estimate?: Function } | null }} [options]
 */
export async function requestPersistentStorage({ manager } = {}) {
  const storage = getStorageManager(manager);
  if (!storage || typeof storage.persist !== "function") return unsupportedRequest();
  try {
    const granted = Boolean(await storage.persist());
    return { supported: true, granted };
  } catch {
    return { supported: true, granted: false, rejected: true };
  }
}

/**
 * Lee persisted() y estimate(). Nunca lanza.
 * @param {{ manager?: { persist?: Function, persisted?: Function, estimate?: Function } | null }} [options]
 */
export async function readStorageStatus({ manager } = {}) {
  const storage = getStorageManager(manager);
  if (!storage) return emptyStatus();

  const canPersist = typeof storage.persist === "function";
  const canPersisted = typeof storage.persisted === "function";
  const canEstimate = typeof storage.estimate === "function";
  const status = {
    supported: canPersist || canPersisted || canEstimate,
    canPersist,
    canEstimate,
    persisted: null,
    usage: null,
    quota: null,
  };
  if (!status.supported) return emptyStatus();

  if (canPersisted) {
    try {
      status.persisted = Boolean(await storage.persisted());
    } catch {
      status.persisted = null;
    }
  }

  if (canEstimate) {
    try {
      const estimate = await storage.estimate();
      const usage = Number(estimate?.usage);
      const quota = Number(estimate?.quota);
      status.usage = Number.isFinite(usage) ? usage : null;
      status.quota = Number.isFinite(quota) ? quota : null;
    } catch {
      status.usage = null;
      status.quota = null;
    }
  }

  return status;
}

/**
 * Texto sobrio para «Tus datos».
 * @param {{ supported?: boolean, canEstimate?: boolean, persisted?: boolean | null, usage?: number | null, quota?: number | null } | null} status
 */
export function storageStatusCopy(status) {
  if (!status) {
    return {
      persist: "Consultando el almacenamiento de este navegador…",
      usage: null,
    };
  }
  if (!status.supported) {
    return {
      persist: "Este navegador no informa del almacenamiento persistente.",
      usage: null,
    };
  }

  let persist;
  if (status.persisted === true) {
    persist = "Almacenamiento persistente: concedido. Es menos probable que el navegador borre los datos de este sitio si el disco se llena.";
  } else if (status.persisted === false) {
    persist = "Almacenamiento persistente: no concedido. Si el disco se llena, el navegador puede borrar los datos de este sitio.";
  } else {
    persist = "No se pudo saber si el almacenamiento es persistente.";
  }

  const used = formatStorageBytes(status.usage);
  const quota = formatStorageBytes(status.quota);
  let usage = null;
  if (used && quota) usage = `Espacio usado: ${used} de ${quota}.`;
  else if (used) usage = `Espacio usado: ${used}.`;
  else if (quota) usage = `Cuota disponible: ${quota}.`;
  else if (status.canEstimate) usage = "No se pudo medir el espacio usado.";

  return { persist, usage };
}

/** Capacity of the live model is independent of the browser Storage API. */
export function panelCapacityCopy(capacity) {
  if(!capacity)return {local:"No se pudo medir el hogar local.",cloud:null,warning:null};
  const local=`Hogar local y sus copias: ≈${formatStorageBytes(capacity.bytes)} de ~${formatStorageBytes(capacity.estimatedLimit)} (estimación).`;
  const cloud=capacity.cloud?`Modelo para sincronizar: ≈${(capacity.cloud.estimatedJsonbBytes/1000000).toLocaleString("es",{maximumFractionDigits:2})} MB de 4 MB.`:null;
  const warnings=[];
  if(capacity.nearLimit)warnings.push("Espacio local justo; descarga un respaldo.");
  if(capacity.cloud?.definitelyOversized)warnings.push("El modelo supera el límite de la nube; lo local se conserva.");
  else if(capacity.cloud?.nearLimit)warnings.push("Cerca del límite de la nube; el servidor confirma si cabe.");
  return {local,cloud,warning:warnings.length?warnings.join(" "):null};
}
