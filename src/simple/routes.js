/**
 * Mapa del modo simple (fase 1 del plan en docs/plan-rediseno.md).
 *
 * Las tablas ya no se escriben aquí: `FLOWS`, `FULL_VIEWS`, `TOOL_HINTS` y
 * `EN_MAS` se DERIVAN de `src/lienzos.js`, que es la fuente de verdad. Para
 * añadir, mover o renombrar una pestaña, edita ese archivo, no este.
 *
 * Seis flujos con pestañas (mapa de pestañas, 18 dic: Plan se parte en
 * Presupuesto y Deudas). Cada flujo abre siempre en su primera pestaña,
 * así nunca hay que escoger para empezar. Herramientas también: Panorama,
 * Simulador, Etapas, Categorías, Ajustes y Guía se abren DENTRO del marco,
 * no expulsan al panel completo (ese sigue en sus rutas viejas).
 *
 * `classic` (pestañas sin `legacy`) es la página del panel completo que más se
 * le parece: a ella lleva el pie «Panel completo →».
 *
 * Una pestaña con `legacy` abre una página del panel completo DENTRO de este
 * marco: `legacy` es la ruta vieja que esa página entiende ("/mes", "/deudas"…).
 * Lo que venga después de la ruta de la pestaña se le pasa igual
 * (/plan/mes/12 → /mes/12). Las rutas viejas siguen abriendo el panel completo
 * como siempre: no se borra ni se mueve nada.
 */
import { derivarFlows, derivarFullViews, derivarToolHints, EN_MAS } from "../lienzos.js";

export const FLOWS = derivarFlows();

/**
 * Vistas completas que viven DENTRO de una pestaña del modo simple, sin pestaña
 * propia (para no repetir nombres): se llega con el enlace «ver completo».
 */
export const FULL_VIEWS = derivarFullViews();

/**
 * Pista de cada pestaña de Herramientas, para la lista de «Más».
 * Vive aparte de FLOWS porque solo este flujo necesita explicar para qué sirve
 * cada pestaña: las de Plan o Metas se entienden por su nombre.
 */
export const TOOL_HINTS = derivarToolHints();

/** Flujos que viven dentro de «Más» en el teléfono (no caben en la barra de abajo). */
export const IN_MAS = EN_MAS;

/** Rutas de la versión anterior del modo simple que ahora tienen otro nombre. */
const RENAMED = [
  ["/organizar", "/plan"],
  ["/futuro", "/metas"],
  ["/herramientas/simulador", "/plan/simulador"],
  ["/herramientas/etapas", "/metas/etapas"],
];

function clean(route) {
  return (route || "/").replace(/\/+$/, "") || "/";
}

/** "/organizar/pendientes" → "/plan/pendientes"; null si no cambió de nombre. */
export function renamedPath(route) {
  const path = clean(route);
  if (path === "/herramientas") return "/patrimonio/panorama";
  for (const [from, to] of RENAMED) {
    if (path === from || path.startsWith(`${from}/`)) return to + path.slice(from.length);
  }
  return null;
}

function legacyMatch(path, base, legacy) {
  if (path === base) return legacy;
  if (path.startsWith(`${base}/`)) return legacy + path.slice(base.length);
  return null;
}

/**
 * @param {string} route  ruta del hash, p. ej. "/plan/pendientes"
 * @returns {{ flow: object|null, tab: object|null, page: string, legacy?: string, full?: object } | null}
 *   null si la ruta es del panel completo.
 */
export function simpleRoute(route) {
  const path = renamedPath(route) || clean(route);
  if (path === "/") return { flow: FLOWS[0], tab: FLOWS[0].tabs[0], page: "hoy/resumen" };
  // «#/anotar?monto=12…» (atajo del iPhone): se ve Hoy y SimpleApp abre el + lleno.
  if (/^\/anotar(?:[/?]|$)/.test(path)) return { flow: FLOWS[0], tab: FLOWS[0].tabs[0], page: "hoy/resumen", anotar: true };
  if (path === "/mas") return { flow: null, tab: null, page: "mas" };

  // Vistas completas primero: /plan/presupuesto/completo no debe caer en /plan/presupuesto.
  for (const view of FULL_VIEWS) {
    const legacy = legacyMatch(path, view.path, view.legacy);
    if (legacy) {
      const flow = FLOWS.find((item) => item.id === view.flow);
      const tab = flow.tabs.find((item) => item.id === view.tab);
      return { flow, tab, page: `${flow.id}/${tab.id}`, legacy, full: view };
    }
  }

  for (const flow of FLOWS) {
    for (const tab of flow.tabs) {
      if (tab.path === path) {
        return { flow, tab, page: `${flow.id}/${tab.id}`, ...(tab.legacy ? { legacy: tab.legacy } : {}) };
      }
    }
  }
  // Subrutas de pestañas que envuelven páginas viejas (/plan/mes/12 → /mes/12).
  for (const flow of FLOWS) {
    for (const tab of flow.tabs) {
      if (!tab.legacy) continue;
      const legacy = legacyMatch(path, tab.path, tab.legacy);
      if (legacy) return { flow, tab, page: `${flow.id}/${tab.id}`, legacy };
    }
  }
  return null;
}

export function isSimpleRoute(route) {
  return simpleRoute(route) != null;
}

export function hrefOf(path) {
  return `#${path}`;
}

/** Todas las rutas del modo simple, para pruebas. */
export function allSimplePaths() {
  return [
    ...FLOWS.flatMap((flow) => flow.tabs.map((tab) => tab.path)),
    ...FULL_VIEWS.map((view) => view.path),
    "/mas",
  ];
}
