/**
 * Mapa del modo simple (fase 1 del plan en docs/plan-rediseno.md).
 *
 * Cuatro flujos con pestañas. Cada flujo abre siempre en su primera pestaña,
 * así nunca hay que escoger para empezar.
 *
 * Una pestaña con `legacy` abre una página del panel completo DENTRO de este
 * marco: `legacy` es la ruta vieja que esa página entiende ("/mes", "/deudas"…).
 * Lo que venga después de la ruta de la pestaña se le pasa igual
 * (/plan/mes/12 → /mes/12). Las rutas viejas siguen abriendo el panel completo
 * como siempre: no se borra ni se mueve nada.
 */
export const FLOWS = [
  {
    id: "hoy",
    label: "Hoy",
    hint: "Lo que queda, lo que anotas y tu rutina",
    tabs: [
      { id: "resumen", label: "Resumen", path: "/hoy" },
      { id: "anotar", label: "Anotar", path: "/hoy/anotar" },
      { id: "cierre", label: "Cierre", path: "/hoy/cierre" },
      { id: "rutina", label: "Rutina", path: "/rutina" },
    ],
  },
  {
    id: "plan",
    label: "Plan",
    hint: "Presupuesto, mes, deudas y cheque",
    tabs: [
      { id: "varios", label: "Varios gastos", path: "/plan" },
      { id: "pendientes", label: "Pendientes", path: "/plan/pendientes" },
      { id: "presupuesto", label: "Presupuesto", path: "/plan/presupuesto" },
      { id: "mes", label: "Mes", path: "/plan/mes", legacy: "/mes" },
      { id: "movimientos", label: "Movimientos", path: "/plan/movimientos", legacy: "/detalle" },
      { id: "pasivos", label: "Pasivos", path: "/plan/pasivos", legacy: "/deudas" },
      { id: "cheque", label: "Cheque", path: "/plan/cheque", legacy: "/cheque" },
    ],
  },
  {
    id: "metas",
    label: "Metas",
    hint: "Lo que viene y lo que apartas",
    tabs: [
      { id: "proximos", label: "Próximos", path: "/metas" },
      { id: "apartar", label: "Apartar", path: "/metas/apartar" },
      { id: "ideas", label: "Ideas sin fecha", path: "/metas/ideas" },
      { id: "anual", label: "Anual", path: "/metas/anual", legacy: "/anual" },
    ],
  },
  {
    id: "patrimonio",
    label: "Patrimonio",
    hint: "Cuentas, balance, capital y fondeo",
    tabs: [
      { id: "cuentas", label: "Cuentas", path: "/patrimonio", legacy: "/cuentas" },
      { id: "balance", label: "Balance", path: "/patrimonio/balance", legacy: "/balance" },
      { id: "capital", label: "Capital", path: "/patrimonio/capital", legacy: "/equity" },
      { id: "fondeo", label: "Fondeo", path: "/patrimonio/fondeo", legacy: "/prop-firms" },
    ],
  },
];

/**
 * Vistas completas que viven DENTRO de una pestaña del modo simple, sin pestaña
 * propia (para no repetir nombres): se llega con el enlace «ver completo».
 */
export const FULL_VIEWS = [
  { flow: "plan", tab: "presupuesto", path: "/plan/presupuesto/completo", legacy: "/presupuesto", label: "Presupuesto completo" },
  { flow: "metas", tab: "proximos", path: "/metas/proximos", legacy: "/proximos", label: "Próximos completo" },
];

/**
 * Herramientas: se abren en el panel completo, igual que siempre.
 * Desde ahí, la pestaña Hoy del menú trae de vuelta.
 */
export const TOOLS = [
  { href: "/panorama", label: "Panorama", hint: "Todo junto en una pantalla, con paneles que puedes mover" },
  { href: "/simulador", label: "Simulador", hint: "Prueba escenarios antes de decidir" },
  { href: "/etapas", label: "Etapas", hint: "Plan maestro: estabilidad, emergencia y crecimiento" },
  { href: "/categorias", label: "Categorías", hint: "Mapa de páginas y categorías" },
  { href: "/ajustes", label: "Ajustes", hint: "Conexiones, respaldo y preferencias" },
  { href: "/ayuda", label: "Guía", hint: "Cómo usar el panel" },
];

/** Rutas de la versión anterior del modo simple que ahora tienen otro nombre. */
const RENAMED = [
  ["/organizar", "/plan"],
  ["/futuro", "/metas"],
];

function clean(route) {
  return (route || "/").replace(/\/+$/, "") || "/";
}

/** "/organizar/pendientes" → "/plan/pendientes"; null si no cambió de nombre. */
export function renamedPath(route) {
  const path = clean(route);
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
