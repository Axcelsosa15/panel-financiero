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

/** Recuerda qué versión ya se intentó cargar sola, para no recargar en círculo. */
export const AUTO_UPDATE_TRIED_KEY = "panel-financiero-auto-update-tried";

/**
 * La huella intentada, si el intento fue hace poco. En la PWA instalada la
 * sesión puede vivir días: sin caducidad, un intento que siguió en la
 * versión vieja bloqueaba la actualización automática para siempre.
 * Formato guardado: "<huella>@<ms>"; valores viejos sin fecha cuentan como
 * intento reciente una sola vez y luego caducan al reescribirse.
 */
export function triedFingerprint(value, now = Date.now(), maxAgeMs = 30 * 60 * 1000) {
  if (!value) return null;
  const at = value.lastIndexOf("@");
  if (at < 0) return value;
  const when = Number(value.slice(at + 1));
  if (!Number.isFinite(when) || now - when > maxAgeMs) return null;
  return value.slice(0, at);
}

/**
 * Qué hacer cuando la revisión automática encuentra otra versión publicada.
 * Recargar solo si no hay nada a medio escribir ni una subida en curso; con
 * un borrador abierto se ofrece el botón y la persona decide. Si ya se
 * recargó buscando esa misma versión y el navegador siguió con la anterior,
 * no se insiste: queda el botón de Ajustes.
 * @returns {"reload"|"offer"|"wait"|"none"}
 */
export function autoUpdateDecision({ status, draft = false, syncing = false, tried = null, published = [] } = {}) {
  if (status !== "new" || !published?.length) return "none";
  if (tried && tried === fingerprint(published)) return "none";
  if (draft) return "offer";
  if (syncing) return "wait";
  return "reload";
}

const ASSET_RE = /assets\/[^"'\s>?#]+\.(?:js|css)/g;

/**
 * La huella de una versión: el script de entrada y las hojas de estilo que
 * declara el HTML, sin la base, ordenados y sin repetir. Los modulepreload
 * NO cuentan: al navegar, Vite agrega preloads de los trozos diferidos
 * (páginas bajo demanda) al documento abierto, y contarlos haría creer que
 * hay una versión nueva en cada visita. No hace falta contarlos para
 * detectar cambios: si un trozo compartido cambia, cambia su nombre con
 * huella y con él el contenido —y la huella— del script de entrada que lo
 * referencia.
 * @param {string} html
 * @returns {string[]}
 */
export function assetsFromHtml(html) {
  if (typeof html !== "string" || !html) return [];
  const found = new Set();
  const tagRe = /<(?:script|link)\b[^>]*>/gi;
  let tag;
  while ((tag = tagRe.exec(html))) {
    const isLink = /^<link/i.test(tag[0]);
    if (isLink && !/\brel\s*=\s*["']stylesheet["']/i.test(tag[0])) continue;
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
export function assetsFromDocument(doc) {
  if (!doc?.querySelectorAll) return [];
  const found = new Set();
  for (const el of doc.querySelectorAll("script[src], link[rel=\"stylesheet\"][href]")) {
    const value = el.getAttribute("src") || el.getAttribute("href") || "";
    const match = value.match(ASSET_RE);
    if (match) found.add(match[0]);
  }
  return [...found].sort();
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
  // El script de entrada tiene que ser el mismo: si cambia cualquier trozo
  // (también uno diferido), cambia el nombre al que el de entrada apunta y
  // con él su propia huella. Y todo el CSS que el HTML publicado declara
  // tiene que estar en esta pestaña. Lo que esta pestaña tenga DE MÁS no
  // cuenta: al navegar, las páginas diferidas agregan sus propias hojas de
  // estilo al documento, y eso no es una versión nueva.
  const js = (list) => list.filter((asset) => asset.endsWith(".js"));
  const css = (list) => list.filter((asset) => asset.endsWith(".css"));
  if (fingerprint(js(current)) !== fingerprint(js(published))) return "new";
  return css(published).every((asset) => css(current).includes(asset)) ? "same" : "new";
}

/** Mensaje que la página manda al service worker en espera para que tome el control. */
export const SW_SKIP_WAITING = "PANEL_SKIP_WAITING";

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
  // Misma comparación que compareAssets: la pestaña recargada puede traer
  // hojas de páginas diferidas de más, y eso no es seguir en la anterior.
  return compareAssets(current, expected.split("|")) === "same" ? "updated" : "still-old";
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
 * @returns {Promise<{ activated: boolean }>}
 */
export async function activateUpdatedWorker({
  serviceWorker = globalThis.navigator?.serviceWorker,
  timeoutMs = 12000,
} = {}) {
  if (!serviceWorker?.getRegistration) return { activated: false };
  let registration;
  try {
    registration = await serviceWorker.getRegistration();
  } catch {
    return { activated: false };
  }
  if (!registration) return { activated: false };
  if (typeof registration.update === "function") {
    try {
      await registration.update();
    } catch {
      // Sin red se activa lo que ya estuviera esperando, si lo hay.
    }
  }

  const worker = await waitingWorker(registration, timeoutMs);
  if (!worker || typeof worker.postMessage !== "function") return { activated: false };
  // Ya tomó el control (primera instalación): no hay que esperar otro cambio.
  if (worker.state === "activated") return { activated: Boolean(serviceWorker.controller) };

  const changed = controllerChanged(serviceWorker, timeoutMs);
  try {
    worker.postMessage({ type: SW_SKIP_WAITING });
  } catch {
    return { activated: false };
  }
  return { activated: await changed };
}

async function waitingWorker(registration, timeoutMs) {
  if (registration.waiting) return registration.waiting;
  const installing = registration.installing;
  if (!installing) return null;
  if (installing.state === "installed") return registration.waiting || installing;
  if (installing.state === "redundant") return null;
  if (typeof installing.addEventListener !== "function") return null;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      installing.removeEventListener("statechange", onState);
      resolve(registration.waiting || null);
    }, timeoutMs);
    function onState() {
      if (installing.state === "installed") {
        clearTimeout(timer);
        installing.removeEventListener("statechange", onState);
        resolve(registration.waiting || installing);
      } else if (installing.state === "redundant") {
        clearTimeout(timer);
        installing.removeEventListener("statechange", onState);
        resolve(null);
      }
    }
    installing.addEventListener("statechange", onState);
  });
}

function controllerChanged(serviceWorker, timeoutMs) {
  if (typeof serviceWorker.addEventListener !== "function") return Promise.resolve(false);
  return new Promise((resolve) => {
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      serviceWorker.removeEventListener?.("controllerchange", onChange);
      resolve(value);
    };
    const onChange = () => finish(true);
    const timer = setTimeout(() => finish(false), timeoutMs);
    serviceWorker.addEventListener("controllerchange", onChange);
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
