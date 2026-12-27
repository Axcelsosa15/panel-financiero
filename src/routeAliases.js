/**
 * Alias con nombre de las rutas clásicas cuyo nombre no dice lo que abren
 * (TD22): el menú las llama Movimientos, Pasivos, Capital, Fondeo y Guía,
 * pero la ruta decía otra cosa.
 *
 * El alias redirige a la ruta canónica de siempre, como ya hacía
 * `/inversiones` → `/equity`: ninguna ruta vieja se quita ni cambia de
 * destino, y `pageFor`/el menú no necesitan saber que el alias existe.
 */
export const CLASSIC_ALIASES = {
  "/movimientos": "/detalle",
  "/pasivos": "/deudas",
  "/capital": "/equity",
  "/fondeo": "/prop-firms",
  "/guia": "/ayuda",
};

/**
 * Ruta canónica de un path: si empieza por un alias —con o sin sufijo
 * (`/pasivos/lo-que-sea` → `/deudas/lo-que-sea`)— devuelve la canónica;
 * si no, el path intacto. Solo toca el path: las anclas van aparte
 * (`parseHashRoute` en `hashRoute.js`).
 */
export function canonicalClassicRoute(path) {
  const full = String(path || "/");
  for (const [alias, canonical] of Object.entries(CLASSIC_ALIASES)) {
    if (full === alias) return canonical;
    if (full.startsWith(`${alias}/`)) return canonical + full.slice(alias.length);
  }
  return full;
}
