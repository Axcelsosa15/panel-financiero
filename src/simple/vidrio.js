/**
 * Vidrio flotante: capa visual opcional sobre el modo diario. Es independiente
 * de la versión del diseño (Actual, V3…): solo marca <html data-vidrio="on"> y
 * vidrio.css hace el resto. Preferencia de este dispositivo; nunca toca el hogar.
 */
export const VIDRIO_KEY = "panel-financiero-vidrio";

export function vidrioActivo(storage = globalThis.localStorage) {
  try { return storage.getItem(VIDRIO_KEY) === "on"; } catch { return false; }
}

export function aplicarVidrio(activo, root = globalThis.document?.documentElement) {
  if (!root) return;
  if (activo) root.dataset.vidrio = "on";
  else delete root.dataset.vidrio;
}

export function guardarVidrio(activo, storage = globalThis.localStorage, root = globalThis.document?.documentElement) {
  aplicarVidrio(activo, root);
  try { storage.setItem(VIDRIO_KEY, activo ? "on" : "off"); } catch { /* Sin almacenamiento: dura solo esta visita. */ }
}
