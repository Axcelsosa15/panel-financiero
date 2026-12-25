/**
 * Spanish nav / Categorías page map — los mismos seis flujos del diseño nuevo:
 * Hoy · Presupuesto · Deudas · Metas · Patrimonio · Herramientas
 *
 * Link tuples: [href, label, railMark]
 * railMark = short unique glyph for the collapsed desktop rail.
 *
 * La tabla ya no se escribe aquí: se DERIVA de `src/lienzos.js`, que es la
 * única fuente de verdad desde el paso 2 de la Opción A (ADR-001). Para añadir
 * un enlace al menú o cambiar su glifo, edita el lienzo correspondiente allí,
 * no este archivo. `server/verify-lienzos.js` compara lo que sale de aquí
 * contra `server/golden-nav.js`, que son las tablas congeladas de antes de la
 * inversión, así que un error en el registro se ve en la prueba.
 */
import {immersiveRoute} from "./master/immersiveRoutes.js";
import { derivarNavGroups, porRutaClasica } from "./lienzos.js";

export const NAV_GROUPS = derivarNavGroups();

export const FLAT_LINKS = NAV_GROUPS.flatMap((group) => group.links);

export function linkIsActive(href, route) {
  const immersed=immersiveRoute(route);if(immersed)return href===immersed.parent;
  if (href === "/panorama") return route === "/panorama";
  if (href === "/cuentas" && route === "/mapa-bancario") return true;
  if (href === "/ajustes" && route === "/avisos") return true;
  if (href === "/mes") return route === "/mes" || route.startsWith("/mes/");
  return route === href || route.startsWith(`${href}/`);
}

export function activeNavLabel(route) {
  const immersed=immersiveRoute(route);if(immersed)return immersed.label;
  if (/^\/mes\/\d+\/semana\//.test(route)) return "Semana";
  if (/^\/mes\/\d+\/dia\//.test(route)) return "Día";
  if (route === "/mapa-bancario" || route === "/avisos") return porRutaClasica(route).label;
  const match = FLAT_LINKS.find(([href]) => linkIsActive(href, route));
  return match?.[1] || "Panorama";
}
