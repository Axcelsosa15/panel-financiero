/** Spanish nav / Categorías page map — Flujo · Patrimonio · Herramientas */
export const NAV_GROUPS = [
  {
    id: "flujo",
    title: "Flujo",
    blurb: "Movimientos del mes y presupuesto",
    links: [
      ["/", "Resumen"],
      ["/detalle", "Detalle"],
      ["/mes", "Mes"],
      ["/presupuesto", "Presupuesto"],
      ["/proximos", "Próximos pagos"],
      ["/anual", "Resumen anual"],
    ],
    notes: ["Semana y Día se abren desde Mes (no van en el menú principal)."],
  },
  {
    id: "patrimonio",
    title: "Patrimonio",
    blurb: "Lo que tienes y debes",
    links: [
      ["/balance", "Balance"],
      ["/cuentas", "Cuentas"],
      ["/inversiones", "Inversiones"],
      ["/prop-firms", "Prop firms"],
      ["/deudas", "Deudas"],
    ],
    notes: [],
  },
  {
    id: "herramientas",
    title: "Herramientas",
    blurb: "Listas, simulador y ayuda",
    links: [
      ["/simulador", "Simulador"],
      ["/categorias", "Categorías"],
      ["/ayuda", "Cómo usar"],
    ],
    notes: [],
  },
];

export const FLAT_LINKS = NAV_GROUPS.flatMap((group) => group.links);

export function linkIsActive(href, route) {
  if (href === "/") return route === "/" || route === "";
  if (href === "/mes") return route === "/mes" || route.startsWith("/mes/");
  return route === href || route.startsWith(`${href}/`);
}

export function activeNavLabel(route) {
  if (/^\/mes\/\d+\/semana\//.test(route)) return "Semana";
  if (/^\/mes\/\d+\/dia\//.test(route)) return "Día";
  const match = FLAT_LINKS.find(([href]) => linkIsActive(href, route));
  return match?.[1] || "Resumen";
}
