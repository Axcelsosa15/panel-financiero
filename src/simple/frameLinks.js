/**
 * Enlaces de una pieza vieja que vive DENTRO del marco nuevo.
 *
 * El problema que resuelve: antes la traducción ocurría al PULSAR
 * (`keepInFrame`), y ese manejador se salta a propósito ⌘+clic, Ctrl+clic,
 * clic central y Shift+clic. En esos casos el navegador usaba el `href` tal
 * cual —una ruta vieja— y la pestaña nueva abría el PANEL CLÁSICO completo:
 * otra cabecera, otro menú. Nadie pidió salir del marco y se salía.
 *
 * Aquí la traducción ocurre al PINTAR: se reescribe el atributo `href`. Con eso
 * el destino correcto lo recibe TODO lo que hace el navegador por su cuenta —
 * abrir en pestaña nueva, clic central, «copiar dirección del enlace», y hasta
 * la barra de estado al pasar el ratón, que hasta ahora mentía.
 *
 * Qué NO se toca:
 *  - `data-salir-del-marco`: enlace que sale al panel clásico a propósito.
 *  - `target`: el enlace ya decide dónde abrirse.
 *  - rutas que no tienen pestaña equivalente (`toSimpleHref` las devuelve igual).
 */
import { toSimpleHref } from "./links.js";

/** Dónde se guarda la ruta vieja original, para poder auditar la reescritura. */
export const CLASSIC_ATTR = "data-ruta-clasica";

/**
 * Qué `href` debería tener este enlace dentro del marco.
 * @param {{getAttribute: (name: string) => string|null, dataset?: object, target?: string}} anchor
 * @returns {string|null} el href nuevo, o null si hay que dejarlo como está.
 */
export function frameHref(anchor) {
  if (!anchor) return null;
  if (anchor.target) return null;
  if (anchor.dataset && anchor.dataset.salirDelMarco != null) return null;
  const href = anchor.getAttribute("href");
  if (typeof href !== "string" || !href.startsWith("#/")) return null;
  const mapped = toSimpleHref(href);
  return mapped === href ? null : mapped;
}

/**
 * Reescribe los enlaces de `root` (y sus descendientes) a su pestaña del marco.
 * Idempotente: pasar dos veces no cambia nada la segunda.
 * @returns {number} cuántos enlaces se reescribieron.
 */
export function applyFrameLinks(root) {
  if (!root || typeof root.querySelectorAll !== "function") return 0;
  let changed = 0;
  for (const anchor of root.querySelectorAll("a[href^='#/']")) {
    const next = frameHref(anchor);
    if (next == null) continue;
    // La ruta vieja se conserva: así se puede ver qué se reescribió y a partir
    // de qué, sin tener que deducirlo del mapa. Se reescribe siempre (no solo
    // la primera vez) porque React puede cambiar el href —de /mes/1 a /mes/2—
    // y un valor viejo aquí engañaría más que no tener ninguno.
    anchor.setAttribute(CLASSIC_ATTR, anchor.getAttribute("href"));
    anchor.setAttribute("href", next);
    changed += 1;
  }
  return changed;
}
