/**
 * Buscar una versión nueva del panel publicado (GitHub Pages y Vercel).
 *
 * Vite le pone una huella a cada archivo que publica (`assets/index-AbC123.js`,
 * `assets/index-XyZ.css`), y esa huella cambia cada vez que cambia el código.
 * Así que basta con pedir la página publicada sin caché y comparar sus archivos
 * con los que tiene esta pestaña: si son otros, hay una carga nueva. No hace
 * falta ningún archivo de versión aparte, y funciona igual en las dos
 * direcciones donde se publica.
 *
 * El service worker precarga una versión entera. Antes de recargar se le pide
 * que active la que está en espera, para no mezclar archivos de dos versiones.
 *
 * Todo lo de aquí es puro o recibe sus dependencias, para poder probarlo sin
 * navegador (server/verify-app-update.js).
 */

import { amPm } from "./format.js";

/** Recuerda, entre la recarga y la página nueva, qué versión se esperaba. */
export const UPDATE_EXPECTED_KEY = "panel-financiero-update-expected";

/** Recuerda qué versiones ya se intentaron o se dejaron atrás, para no recargar en círculo. */
export const AUTO_UPDATE_TRIED_KEY = "panel-financiero-auto-update-tried";

const TRIED_MAX_AGE_MS = 30 * 60 * 1000;
const TRIED_MAX = 10;

function readAttempts(value, now, maxAgeMs) {
  return String(value || "").split("\n").filter(Boolean).map((line) => {
    const at = line.lastIndexOf("@");
    return at < 0 ? { huella: line, when: null } : { huella: line.slice(0, at), when: Number(line.slice(at + 1)) };
  }).filter(({ when }) => when === null || (Number.isFinite(when) && now - when <= maxAgeMs));
}

/**
 * Las huellas de los intentos recientes. En la PWA instalada la sesión puede
 * vivir días: sin caducidad, un intento que siguió en la versión vieja
 * bloqueaba la actualización automática para siempre.
 * Formato guardado: una línea "<huella>@<ms>" por versión, la última al final;
 * un valor viejo sin fecha cuenta como reciente y se suelta al reescribirse.
 * @returns {string[]}
 */
export function triedFingerprints(value, now = Date.now(), maxAgeMs = TRIED_MAX_AGE_MS) {
  return readAttempts(value, now, maxAgeMs).map(({ huella }) => huella);
}

/**
 * Suma huellas a lo guardado. Se anotan la versión que se busca y la que se
 * deja: mientras GitHub Pages publica, un servidor da la nueva y otro la
 * vieja, y con solo la última la app rebotaba entre las dos.
 * @param {string|null} value
 * @param {string[]} huellas
 */
export function rememberAttempts(value, huellas, now = Date.now()) {
  const nuevas = [...new Set(huellas.filter(Boolean))];
  const previas = readAttempts(value, now, TRIED_MAX_AGE_MS).filter(({ huella, when }) => when !== null && !nuevas.includes(huella));
  return [...previas, ...nuevas.map((huella) => ({ huella, when: now }))]
    .slice(-TRIED_MAX).map(({ huella, when }) => `${huella}@${when}`).join("\n");
}

/**
 * Qué hacer cuando la revisión automática encuentra otra versión publicada.
 * Recargar solo si no hay nada a medio escribir ni una subida en curso; con
 * un borrador abierto se ofrece el botón y la persona decide. Si ya se
 * recargó buscando esa misma versión, o se acaba de dejar atrás, no se
 * insiste: queda el botón de Ajustes.
 * @param {{ status?: string, draft?: boolean, syncing?: boolean, tried?: string[], published?: string[] }} [estado]
 * @returns {"reload"|"offer"|"wait"|"none"}
 */
export function autoUpdateDecision({ status, draft = false, syncing = false, tried = [], published = [] } = {}) {
  if (status !== "new" || !published?.length) return "none";
  if (tried.includes(fingerprint(published))) return "none";
  if (draft) return "offer";
  if (syncing) return "wait";
  return "reload";
}

const ASSET_RE = /assets\/[^"'\s>?#]+\.(?:js|css)/g;

/**
 * Exact hashed assets declared by the original HTML, including static
 * modulepreload links. A lazy page may add links later; those are not a
 * change to the version that started this document.
 * @param {string} html
 * @returns {string[]}
 */
export function assetsFromHtml(html) {
  if (typeof html !== "string" || !html) return [];
  const found = new Set();
  const tagRe = /<(?:script|link)\b[^>]*>/gi;
  let tag;
  while ((tag = tagRe.exec(html))) {
    const attr = /\b(?:src|href)\s*=\s*["']([^"']+)["']/i.exec(tag[0]);
    if (!attr) continue;
    const match = attr[1].match(ASSET_RE);
    if (match) found.add(match[0]);
  }
  return [...found].sort();
}

/**
 * Lo mismo que assetsFromHtml, pero leyendo la página ya abierta.
 * @param {Document} doc
 * @returns {string[]}
 */
function readDocumentAssets(doc) {
  if (!doc?.querySelectorAll) return [];
  const found = new Set();
  for (const el of doc.querySelectorAll("script[src], link[href]")) {
    const value = el.getAttribute("src") || el.getAttribute("href") || "";
    const match = value.match(ASSET_RE);
    if (match) found.add(match[0]);
  }
  return [...found].sort();
}

// AutoUpdate is statically imported by main.jsx, before React mounts any
// lazy route. The parsed HTML is authoritative even after navigation.
const bootDocument = typeof document === "undefined" ? null : document;
const bootAssets = readDocumentAssets(bootDocument);
export function assetsFromDocument(doc) {
  return doc && doc === bootDocument ? [...bootAssets] : readDocumentAssets(doc);
}

/** Una sola cadena para guardar y comparar. */
export function fingerprint(assets) {
  return Array.isArray(assets) ? assets.join("|") : "";
}

/**
 * @param {string[]} current lo que tiene esta pestaña
 * @param {string[]} published lo que sirve ahora la dirección publicada
 * @returns {"same"|"new"|"unknown"} unknown = no hay huellas que comparar
 *   (modo desarrollo, o la respuesta no era la página del panel)
 */
export function compareAssets(current, published) {
  if (!current?.length || !published?.length) return "unknown";
  return fingerprint(current) === fingerprint(published) ? "same" : "new";
}

/** Mensaje que la página manda al service worker en espera para que tome el control. */
export const SW_SKIP_WAITING = "PANEL_SKIP_WAITING";
const SW_WORKER_SHELL = "PANEL_WORKER_SHELL";

/**
 * Pide la página publicada saltándose la caché y la compara con esta pestaña.
 *
 * `cache: "reload"` va a la red y además deja la respuesta nueva en la caché
 * del navegador para esa misma dirección; así la recarga que sigue no puede
 * volver a servir la página vieja (GitHub Pages la guarda 10 minutos).
 * El service worker no responde a esa petición: si no hay red, la búsqueda
 * tiene que enterarse.
 *
 * @param {{ fetchImpl: typeof fetch, url: string, current: string[] }} deps
 * @returns {Promise<{ status: "same"|"new"|"unknown"|"offline"|"error", published: string[] }>}
 */
export async function checkForUpdate({ fetchImpl, url, current }) {
  let response;
  try {
    response = await fetchImpl(url, { cache: "reload", credentials: "same-origin" });
  } catch {
    return { status: "offline", published: [] };
  }
  if (!response?.ok) return { status: "error", published: [] };
  let html = "";
  try {
    html = await response.text();
  } catch {
    return { status: "error", published: [] };
  }
  const published = assetsFromHtml(html);
  return { status: compareAssets(current, published), published };
}

/**
 * La dirección de la página tal como la abrió el navegador, sin el #ruta (el
 * panel navega con #, y lo de después de # nunca llega al servidor).
 * @param {{ origin: string, pathname: string, search: string }} loc
 */
export function documentUrl(loc) {
  if (!loc) return "";
  return `${loc.origin || ""}${loc.pathname || "/"}${loc.search || ""}`;
}

/**
 * Qué decir después de una recarga que buscaba una versión nueva.
 * @param {string|null} expected huella que se esperaba (sessionStorage)
 * @param {string[]} current huellas de la página recién cargada
 * @returns {"updated"|"still-old"|null}
 */
export function afterReloadResult(expected, current) {
  if (!expected) return null;
  if (!current?.length) return null;
  return fingerprint(current) === expected ? "updated" : "still-old";
}

/**
 * Fecha de la versión, en palabras, para la tarjeta de Ajustes.
 * @param {string|undefined} iso momento en que se construyó la versión
 * @param {string} [locale]
 */
/**
 * ¿Hay un service worker nuevo instalado y esperando a tomar el control?
 * @param {ServiceWorkerContainer} [serviceWorker]
 */
export async function hasWaitingWorker(serviceWorker = globalThis.navigator?.serviceWorker) {
  if (!serviceWorker?.getRegistration) return false;
  try {
    const registration = await serviceWorker.getRegistration();
    return Boolean(registration?.waiting || registration?.installing);
  } catch {
    return false;
  }
}

/**
 * Activa el service worker nuevo y espera a que tome el control, para que la
 * recarga siguiente sirva solo archivos de esa versión.
 *
 * Si no hay uno en espera, no hace nada: la recarga sigue como siempre.
 * `buscar: false` activa solo el que ya estaba en camino, sin pedir otro.
 * `expectedAssets` comprueba la página precargada antes de una activación
 * silenciosa: una publicación posterior puede haber cambiado durante update().
 * @returns {Promise<{ activated: boolean }>}
 */
export async function activateUpdatedWorker({
  serviceWorker = globalThis.navigator?.serviceWorker,
  timeoutMs = 12000,
  buscar = true,
  expectedAssets = null,
  signal = null,
} = {}) {
  if (signal?.aborted || !serviceWorker?.getRegistration) return { activated: false };
  let registration;
  try {
    registration = await serviceWorker.getRegistration();
  } catch {
    return { activated: false };
  }
  if (!registration || signal?.aborted) return { activated: false };
  if (buscar && typeof registration.update === "function") {
    try {
      await registration.update();
    } catch {
      // Sin red se activa lo que ya estuviera esperando, si lo hay.
    }
  }

  let worker = await waitingWorker(registration, timeoutMs, signal);
  // A slow precache may still be installing after the first bounded wait.
  // Only a same-page check can wait once more on that pending installation;
  // the regular reload path and network lookup budget remain unchanged.
  if (!worker && expectedAssets !== null && !signal?.aborted && (registration.installing || registration.waiting)) {
    worker = await waitingWorker(registration, timeoutMs, signal);
  }
  if (signal?.aborted || !worker || typeof worker.postMessage !== "function") return { activated: false };
  // Ya tomó el control (primera instalación): no hay que esperar otro cambio.
  if (worker.state === "activated") return { activated: Boolean(serviceWorker.controller) };
  // No recargar una página que ya ejecuta la versión publicada. Activar su
  // nueva copia sin internet solo cuando el worker recién descargado prueba
  // que tiene exactamente esa página (puede haber aparecido otra publicación).
  if (expectedAssets !== null) {
    const matches = await workerHasShell(worker, expectedAssets, Math.min(timeoutMs, 2000), signal);
    if (!matches || signal?.aborted) return { activated: false };
    if (worker.state === "activated") return { activated: serviceWorker.controller === worker };
    if (worker.state !== "installed") return { activated: false };
  }

  const changed = controllerChanged(serviceWorker, timeoutMs, signal);
  try {
    worker.postMessage({ type: SW_SKIP_WAITING });
  } catch {
    return { activated: false };
  }
  return { activated: await changed };
}

// The reply is the PUBLIC index.html already committed to that waiting
// worker's own versioned precache, not a new network request. An old worker
// without the protocol, a failed read, or a different shell is not proof.
function workerHasShell(worker, expectedAssets, timeoutMs, signal) {
  if (signal?.aborted || !expectedAssets?.length || typeof MessageChannel !== "function") return Promise.resolve(false);
  return new Promise(resolve => {
    const channel = new MessageChannel();
    let done = false;
    const finish = value => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      channel.port1.close();
      channel.port2.close();
      resolve(value);
    };
    const onAbort = () => finish(false);
    const timer = setTimeout(onAbort, timeoutMs);
    signal?.addEventListener("abort", onAbort, { once: true });
    channel.port1.onmessage = event => finish(compareAssets(expectedAssets, assetsFromHtml(event.data)) === "same");
    channel.port1.onmessageerror = () => finish(false);
    try { worker.postMessage({ type: SW_WORKER_SHELL }, [channel.port2]); }
    catch { finish(false); }
  });
}

async function waitingWorker(registration, timeoutMs, signal) {
  if (signal?.aborted) return null;
  if (registration.waiting) return registration.waiting;
  const installing = registration.installing;
  if (!installing) return null;
  if (installing.state === "installed") return registration.waiting || installing;
  if (installing.state === "redundant") return null;
  if (typeof installing.addEventListener !== "function") return null;
  return new Promise((resolve) => {
    let done = false;
    const finish = worker => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      installing.removeEventListener("statechange", onState);
      signal?.removeEventListener("abort", onAbort);
      resolve(worker);
    };
    const onAbort = () => finish(null);
    const timer = setTimeout(() => finish(registration.waiting || null), timeoutMs);
    function onState() {
      if (installing.state === "installed") finish(registration.waiting || installing);
      else if (installing.state === "redundant") finish(null);
    }
    installing.addEventListener("statechange", onState);
    signal?.addEventListener("abort", onAbort, { once: true });
    // The worker may have become installed before the listener was attached.
    onState();
    if (signal?.aborted) onAbort();
  });
}

function controllerChanged(serviceWorker, timeoutMs, signal) {
  if (signal?.aborted || typeof serviceWorker.addEventListener !== "function") return Promise.resolve(false);
  return new Promise((resolve) => {
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      serviceWorker.removeEventListener?.("controllerchange", onChange);
      signal?.removeEventListener("abort", onAbort);
      resolve(value);
    };
    const onChange = () => finish(true);
    const onAbort = () => finish(false);
    const timer = setTimeout(onAbort, timeoutMs);
    serviceWorker.addEventListener("controllerchange", onChange);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function buildLabel(iso, locale = "es") {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return amPm(date.toLocaleString(locale, {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      hour12: true,
      minute: "2-digit",
    }));
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
}
