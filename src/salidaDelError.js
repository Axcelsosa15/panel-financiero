/**
 * A dónde lleva el borde de errores cuando una pantalla falla (AUD-083 /
 * PF-AUDIT-043). «Ir a Hoy» desde Hoy volvía a pintar la misma pantalla rota,
 * y en la app instalada no hay barra de direcciones para salir. Si lo que
 * falló es Hoy, la salida es Ajustes, donde está «Tus datos › Descargar JSON».
 * @param {string} hash  window.location.hash al fallar
 * @returns {{ label: string, hash: string }}
 */
export function salidaDelError(hash) {
  const ruta = String(hash || "").replace(/^#/, "").split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  const esHoy = ruta === "/" || ruta === "/hoy" || ruta.startsWith("/hoy/") || ruta === "/anotar";
  return esHoy ? { label: "Ir a Ajustes", hash: "#/ajustes" } : { label: "Ir a Hoy", hash: "#/hoy" };
}
