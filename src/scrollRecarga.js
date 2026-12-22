/**
 * La página vuelve al mismo punto después de recargarse (también cuando el panel
 * se actualiza solo). El navegador no puede hacerlo: al recargar, la página
 * empieza vacía y los datos llegan después.
 */
const CLAVE = "panel.scrollRecarga";

function leer() {
  try {
    const tipo = performance.getEntriesByType("navigation")[0]?.type;
    const dato = JSON.parse(sessionStorage.getItem(CLAVE) || "null");
    sessionStorage.removeItem(CLAVE);
    // Solo si fue una recarga de esta misma pantalla, no una visita nueva.
    return tipo === "reload" && dato?.y > 0 && dato.hash === window.location.hash ? dato : null;
  } catch {
    return null;
  }
}

let pendiente = typeof window === "undefined" ? null : leer();

export const recargaPendiente = () => pendiente != null;

/** El punto guardado, una sola vez; null si no hay o ya cambiaste de pantalla. */
export function tomarScrollRecarga() {
  const dato = pendiente;
  pendiente = null;
  return dato && dato.hash === window.location.hash ? dato.y : null;
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    try {
      sessionStorage.setItem(CLAVE, JSON.stringify({ hash: window.location.hash, y: Math.round(window.scrollY) }));
    } catch { /* Sin almacenamiento: recargar empieza arriba, como antes. */ }
  });
}
