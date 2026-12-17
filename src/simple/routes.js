/**
 * Mapa del modo simple: 3 flujos con 3 pestañas cada uno.
 *
 * Cada flujo abre siempre en su primera pestaña, así nunca hay que escoger
 * para empezar. La rutina (/rutina) explica cuándo usar cada uno.
 */
export const FLOWS = [
  {
    id: "hoy",
    label: "Hoy",
    hint: "Lo que queda y lo que anotas",
    tabs: [
      { id: "resumen", label: "Resumen", path: "/hoy" },
      { id: "anotar", label: "Anotar", path: "/hoy/anotar" },
      { id: "cierre", label: "Cierre", path: "/hoy/cierre" },
    ],
  },
  {
    id: "organizar",
    label: "Organizar",
    hint: "Una vez por semana",
    tabs: [
      { id: "varios", label: "Varios gastos", path: "/organizar" },
      { id: "presupuesto", label: "Presupuesto", path: "/organizar/presupuesto" },
      { id: "pendientes", label: "Pendientes", path: "/organizar/pendientes" },
    ],
  },
  {
    id: "futuro",
    label: "Futuro",
    hint: "Lo que viene y lo que apartas",
    tabs: [
      { id: "proximos", label: "Próximos", path: "/futuro" },
      { id: "apartar", label: "Apartar", path: "/futuro/apartar" },
      { id: "ideas", label: "Ideas sin fecha", path: "/futuro/ideas" },
    ],
  },
];

/**
 * @param {string} route  ruta del hash, p. ej. "/organizar/pendientes"
 * @returns {{ flow: object|null, tab: object|null, page: string } | null}
 *   null si la ruta es del panel completo.
 */
export function simpleRoute(route) {
  const path = (route || "/").replace(/\/+$/, "") || "/";
  if (path === "/") return { flow: FLOWS[0], tab: FLOWS[0].tabs[0], page: "hoy/resumen" };
  if (path === "/rutina") return { flow: null, tab: null, page: "rutina" };
  for (const flow of FLOWS) {
    for (const tab of flow.tabs) {
      if (tab.path === path) return { flow, tab, page: `${flow.id}/${tab.id}` };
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
