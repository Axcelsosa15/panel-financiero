/**
 * Herramientas fijadas arriba en Herramientas › Todas.
 *
 * Viven en este aparato, como los widgets de Hoy y los colores: no se
 * sincronizan (mejora 13 de la lista, pendiente). Solo se guardan ids que
 * existen en el catálogo, sin repetir y con un tope.
 */
import { HERRAMIENTAS } from "./catalogo.js";

export const FIJADAS_KEY = "panel-financiero-herramientas-fijadas-v1";
export const MAX_FIJADAS = 6;

const IDS = new Set(HERRAMIENTAS.map((herramienta) => herramienta.id));

function almacen(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

/** Solo ids conocidos, sin repetir, hasta el tope. */
export function limpiarFijadas(lista) {
  if (!Array.isArray(lista)) return [];
  const vistas = new Set();
  const limpias = [];
  for (const id of lista) {
    if (typeof id !== "string" || !IDS.has(id) || vistas.has(id)) continue;
    vistas.add(id);
    limpias.push(id);
    if (limpias.length === MAX_FIJADAS) break;
  }
  return limpias;
}

export function leerFijadas({ storage } = {}) {
  const store = almacen(storage);
  if (!store) return [];
  try {
    return limpiarFijadas(JSON.parse(store.getItem(FIJADAS_KEY) || "[]"));
  } catch {
    return [];
  }
}

export function guardarFijadasConEstado(lista, { storage } = {}) {
  const limpias = limpiarFijadas(lista);
  const store = almacen(storage);
  if (!store) return { fijadas: limpias, guardado: false };
  const serial = JSON.stringify(limpias);
  try {
    store.setItem(FIJADAS_KEY, serial);
    // Una escritura que no queda en el almacén tampoco cuenta como guardada.
    return { fijadas: limpias, guardado: store.getItem(FIJADAS_KEY) === serial };
  } catch {
    return { fijadas: limpias, guardado: false };
  }
}

export function guardarFijadas(lista, options = {}) {
  return guardarFijadasConEstado(lista, options).fijadas;
}

/** Fija o suelta una herramienta. Si ya hay el máximo, la nueva no entra. */
export function alternarFijada(lista, id) {
  const actual = limpiarFijadas(lista);
  if (actual.includes(id)) return actual.filter((item) => item !== id);
  if (!IDS.has(id) || actual.length >= MAX_FIJADAS) return actual;
  return [...actual, id];
}
