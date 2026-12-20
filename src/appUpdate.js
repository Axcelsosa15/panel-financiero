/**
 * Buscar una versión nueva del panel publicado (GitHub Pages y Vercel).
 *
 * El panel no tiene service worker: lo único que puede quedar viejo es la
 * página que el navegador ya abrió. Vite le pone una huella a cada archivo que
 * publica (`assets/index-AbC123.js`, `assets/index-XyZ.css`), y esa huella
 * cambia cada vez que cambia el código. Así que basta con pedir la página
 * publicada sin caché y comparar sus archivos con los que tiene esta pestaña:
 * si son otros, hay una carga nueva. No hace falta ningún archivo de versión
 * aparte, y funciona igual en las dos direcciones donde se publica.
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
 * Los archivos con huella que carga un HTML (script, hojas de estilo y
 * modulepreload), sin la base, ordenados y sin repetir.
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
export function assetsFromDocument(doc) {
  if (!doc?.querySelectorAll) return [];
  const found = new Set();
  for (const el of doc.querySelectorAll("script[src], link[href]")) {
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
  return fingerprint(current) === fingerprint(published) ? "same" : "new";
}

/**
 * Pide la página publicada saltándose la caché y la compara con esta pestaña.
 *
 * `cache: "reload"` va a la red y además deja la respuesta nueva en la caché
 * del navegador para esa misma dirección; así la recarga que sigue no puede
 * volver a servir la página vieja (GitHub Pages la guarda 10 minutos).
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
