/**
 * Conexiones dentro del modo simple.
 *
 * Las Conexiones del panel completo (src/dataLinks.js) apuntan a rutas viejas
 * ("#/deudas", "#/mes/12"). Aquí se traducen a la pestaña nueva que muestra
 * la misma página ("#/plan/pasivos", "#/plan/mes/12"), para no salir del
 * diseño nuevo. Las herramientas (Panorama, Simulador, Etapas, Ajustes…)
 * también tienen pestaña ("#/plan/simulador"), así que ya no hay
 * ningún salto al panel completo salvo el del pie, que es deliberado.
 */
import { buildDataLinks } from "../dataLinks.js";
import { FLOWS, FULL_VIEWS } from "./routes.js";
import { immersiveHref, immersiveRoute } from "../master/immersiveRoutes.js";

/** Ruta vieja → ruta del modo simple que la muestra; null si no tiene pestaña. */
export function toSimplePath(legacyPath) {
  const path = (legacyPath || "").replace(/\/+$/, "") || "/";
  const targets = [
    ...FULL_VIEWS.map((view) => ({ legacy: view.legacy, path: view.path })),
    // Una segunda entrada (alias) no se elige: se usa la ruta principal.
    ...FLOWS.flatMap((flow) => flow.tabs.filter((tab) => tab.legacy && !tab.alias).map((tab) => ({ legacy: tab.legacy, path: tab.path }))),
  ];
  for (const target of targets) {
    if (path === target.legacy) return target.path;
    if (path.startsWith(`${target.legacy}/`)) return target.path + path.slice(target.legacy.length);
  }
  return null;
}

/**
 * Enlace del panel clásico al diseño nuevo: la misma página si tiene pestaña
 * ("/proximos" → "#/metas/proximos"), y si no, el inicio del diseño nuevo.
 */
export function newDesignHref(route) {
  const path = (route || "/").split("#")[0];
  const immersed = immersiveRoute(path);
  const equivalent = immersed && "path" in immersed ? immersed.path : null;
  return `#${equivalent || toSimplePath(path) || "/hoy"}`;
}

/**
 * Enlace del diseño nuevo al panel clásico: la misma página allá
 * ("#/plan/mes/12" → "#/mes/12", "#/metas/apartar" → "#/proximos").
 * Sin equivalente (Más), Panorama.
 * @param {object|null} current  lo que devuelve simpleRoute()
 */
export function classicHref(current) {
  return `#${current?.legacy || current?.tab?.classic || "/panorama"}`;
}

/** Logo lateral del diario: el equivalente real en el diseño completo elegido,
 * o el destino seguro que ya ofrece el pie para el panel clásico.
 * No altera la preferencia de diseño ni crea una nueva entrada intermedia. */
export function fullPanelLogoHref(current, patrimonial = false) {
  if (!patrimonial) return classicHref(current);
  if (current?.legacy) return classicHref(current);
  // Algunas rutas inmersivas antiguas muestran Más como comodín (Flujo
  // y Reglas/Todas). El logo no debe presentarlas como una vista equivalente.
  if (current?.tab?.path && ["hoy", "plan", "deudas", "metas"].includes(current.flow?.id)) {
    const href = immersiveHref(`#${current.tab.path}`);
    if (immersiveRoute(href.slice(1))) return href;
  }
  if (current?.page === "mas") return immersiveHref("#/mas");
  return classicHref(current);
}

/** "#/deudas" → "#/plan/pasivos"; "#/equity#ahorros" → "#/patrimonio/capital#ahorros". Sin pestaña: igual. */
export function toSimpleHref(href) {
  if (typeof href !== "string" || !href.startsWith("#/")) return href;
  const raw = href.slice(1);
  const cut = raw.indexOf("#");
  const path = cut === -1 ? raw : raw.slice(0, cut);
  const anchor = cut === -1 ? "" : raw.slice(cut);
  const mapped = toSimplePath(path);
  return mapped ? `#${mapped}${anchor}` : href;
}

function monthPath(state) {
  const id = state?.activeMonth?.id;
  return id ? `/plan/mes/${id}` : "/plan/mes";
}

/** Saltos propios de las pestañas nuevas (las que no envuelven una página vieja). */
function nativeLinks(page, state) {
  const mes = { id: "mes", href: `#${monthPath(state)}`, label: "Mes", hint: state?.activeMonth?.label || "Mes" };
  const lists = {
    "hoy/resumen": [
      { id: "pendientes", href: "#/plan/pendientes", label: "Pendientes", hint: "Lo planeado sin pagar" },
      { id: "cheque", href: "#/plan/cheque", label: "Cheque", hint: "Para gastar hasta cobrar" },
      { id: "proximos", href: "#/metas", label: "Próximos", hint: "Lo que viene" },
      mes,
    ],
    "hoy/anotar": [
      { id: "movimientos", href: "#/plan/movimientos", label: "Movimientos", hint: "Todo lo anotado" },
      { id: "varios", href: "#/plan", label: "Varios gastos", hint: "Gastos planeados" },
      mes,
    ],
    "hoy/cierre": [
      { id: "rutina", href: "#/rutina", label: "Rutina", hint: "Tu día" },
      { id: "movimientos", href: "#/plan/movimientos", label: "Movimientos", hint: "Lo de hoy" },
      { id: "cheque", href: "#/plan/cheque", label: "Cheque", hint: "Para gastar hasta cobrar" },
    ],
    "hoy/rutina": [
      { id: "hoy", href: "#/hoy", label: "Resumen de hoy" },
      { id: "cierre", href: "#/hoy/cierre", label: "Cierre del día" },
    ],
    "hoy/patrones": [
      { id: "cierre", href: "#/hoy/cierre", label: "Cierre del día", hint: "De aquí salen los patrones" },
      { id: "retos", href: "#/hoy/retos", label: "Retos", hint: "Convierte un patrón en reto" },
      { id: "panorama", href: "#/patrimonio/panorama", label: "Panorama", hint: "Todo junto" },
      { id: "presupuesto", href: "#/plan/presupuesto", label: "Presupuesto" },
    ],
    "hoy/retos": [
      { id: "patrones", href: "#/hoy/patrones", label: "Patrones", hint: "Lo que se repite" },
      { id: "anotar", href: "#/hoy/anotar", label: "Anotar", hint: "Si decides comprar" },
      { id: "cierre", href: "#/hoy/cierre", label: "Cierre del día", hint: "Marca cómo fue el día" },
    ],
    "deudas/pagos-fijos": [
      { id: "pasivos", href: "#/plan/pasivos", label: "Pasivos", hint: "Mínimos y fechas" },
      { id: "presupuesto", href: "#/plan/presupuesto", label: "Presupuesto", hint: "Fijos del mes" },
      { id: "proximos", href: "#/metas", label: "Próximos", hint: "Lo que viene" },
      { id: "cheque", href: "#/plan/cheque", label: "Cheque", hint: "Hasta el cobro" },
    ],
    "plan/varios": [
      { id: "pendientes", href: "#/plan/pendientes", label: "Pendientes", hint: "Por pagar" },
      { id: "presupuesto", href: "#/plan/presupuesto", label: "Presupuesto" },
      { id: "cheque", href: "#/plan/cheque", label: "Cheque", hint: "Para gastar hasta cobrar" },
      mes,
    ],
    "plan/pendientes": [
      { id: "pasivos", href: "#/plan/pasivos", label: "Pasivos", hint: "Mínimos y fechas" },
      { id: "proximos", href: "#/metas", label: "Próximos", hint: "Lo que viene" },
      { id: "cheque", href: "#/plan/cheque", label: "Cheque", hint: "Hasta el cobro" },
      mes,
    ],
    "patrimonio/flujo": [
      mes,
      { id: "presupuesto", href: "#/plan/presupuesto", label: "Presupuesto", hint: "Límites del mes" },
      { id: "balance", href: "#/patrimonio/balance", label: "Balance", hint: "Lo que tienes y lo que debes" },
      { id: "apartar", href: "#/metas/apartar", label: "Apartar", hint: "Lo que guardas" },
    ],
    "metas/apartar": [
      { id: "capital", href: "#/patrimonio/capital#ahorros", label: "Ahorros (yield)", hint: "Capital" },
      { id: "cuentas", href: "#/patrimonio", label: "Cuentas", hint: "Saldo líquido" },
      { id: "presupuesto", href: "#/plan/presupuesto", label: "Presupuesto" },
    ],
    "herramientas/reglas": [
      { id: "varios", href: "#/plan", label: "Importar del banco", hint: "Donde se usan las reglas" },
      { id: "categorias", href: "#/herramientas/categorias", label: "Categorías", hint: "A dónde mandan" },
      { id: "movimientos", href: "#/plan/movimientos", label: "Movimientos", hint: "Cambiar el tipo de uno" },
    ],
    "herramientas/todas": [
      { id: "ajustes", href: "#/herramientas/ajustes", label: "Ajustes", hint: "Preferencias del panel" },
      { id: "guia", href: "#/herramientas/guia", label: "Guía", hint: "Cómo usar el panel" },
    ],
    "herramientas/categorias": [
      { id: "ajustes", href: "#/herramientas/ajustes", label: "Ajustes", hint: "Catálogo y preferencias" },
      { id: "presupuesto", href: "#/plan/presupuesto", label: "Presupuesto", hint: "Dónde se usan" },
      { id: "movimientos", href: "#/plan/movimientos", label: "Movimientos", hint: "Lo anotado por categoría" },
    ],
    // Full views inside Ajustes (e.g. internal notices) keep a way back
    // without adding another global navigation entry.
    "herramientas/ajustes": [
      { id: "ajustes", href: "#/herramientas/ajustes", label: "Ajustes", hint: "Preferencias del panel" },
      { id: "guia", href: "#/herramientas/guia", label: "Guía", hint: "Cómo usar el panel" },
    ],
    "herramientas/guia": [
      { id: "ajustes", href: "#/herramientas/ajustes", label: "Ajustes", hint: "Respaldo y conexiones" },
      { id: "etapas", href: "#/metas/etapas", label: "Etapas", hint: "Plan financiero" },
      { id: "panorama", href: "#/patrimonio/panorama", label: "Panorama", hint: "Todo junto" },
    ],
    "metas/resumen-metas": [
      { id: "etapas", href: "#/metas/etapas", label: "Etapas", hint: "Plan financiero" },
      { id: "capital", href: "#/patrimonio/capital", label: "Capital", hint: "Metas de inversión" },
      { id: "cheque", href: "#/plan/cheque", label: "Cheque", hint: "Fondo de emergencia" },
      { id: "pasivos", href: "#/plan/pasivos", label: "Pasivos", hint: "Lo que debes" },
    ],
    "metas/ideas": [
      { id: "apartar", href: "#/metas/apartar", label: "Apartar", hint: "Ponerle fecha y monto" },
      { id: "simulador", href: "#/simulador", label: "Simulador", hint: "Probar antes de decidir" },
      { id: "etapas", href: "#/etapas", label: "Etapas", hint: "Plan financiero" },
    ],
  };
  return lists[page] || null;
}

/** Página vieja que da contexto a una pestaña nueva con equivalente en el panel completo. */
const CONTEXT = {
  "plan/presupuesto": "/presupuesto",
  "metas/proximos": "/proximos",
};

/**
 * Conexiones de la pestaña actual, ya con rutas del modo simple.
 * @param {{ page: string, legacy?: string } | null} current  resultado de simpleRoute()
 * @param {string} hashPath  ruta actual del modo simple (para no enlazarse a sí misma)
 */
export function simpleConexiones(current, state, hashPath = "") {
  if (!current || !current.page || current.page === "mas") return [];
  const context = current.legacy || CONTEXT[current.page];
  // Categorías y Guía no tienen enlaces en dataLinks.js: ahí mandan los de la
  // pestaña, para que ninguna pantalla del marco quede sin salida lateral.
  const fromContext = context ? buildDataLinks(context, state) : [];
  const raw = fromContext.length ? fromContext : nativeLinks(current.page, state) || [];
  const here = (hashPath || "").replace(/\/+$/, "");
  const seen = new Set();
  const out = [];
  for (const link of raw) {
    const href = toSimpleHref(link.href);
    const path = href.slice(1).split("#")[0];
    if (path === here || seen.has(href)) continue;
    seen.add(href);
    out.push({ ...link, href });
  }
  return out;
}
