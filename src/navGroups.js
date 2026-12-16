/**
 * Spanish nav / Categorías page map — product rooms:
 * Flujo (hub + mes + planeación) · Patrimonio (neto + deudas + activos) · Herramientas
 *
 * Link tuples: [href, label, railMark]
 * railMark = short unique glyph for the collapsed desktop rail.
 */
export const NAV_GROUPS = [
  {
    id: "flujo",
    title: "Flujo",
    blurb: "Hub, mes y planeación",
    links: [
      ["/", "Resumen", "Rs"],
      ["/detalle", "Detalle", "Dt"],
      ["/mes", "Mes", "Me"],
      ["/presupuesto", "Presupuesto", "Pb"],
      ["/proximos", "Próximos", "Px"],
      ["/anual", "Anual", "An"],
      ["/cheque", "Mi cheque", "Ch"],
    ],
    notes: ["Semana y Día se abren desde Mes."],
  },
  {
    id: "patrimonio",
    title: "Patrimonio",
    blurb: "Neto, deudas y activos",
    links: [
      ["/cuentas", "Cuentas", "Cu"],
      ["/deudas", "Deudas", "Du"],
      ["/balance", "Balance", "Ba"],
      ["/equity", "Equity", "Eq"],
      ["/prop-firms", "Prop firms", "Pf"],
    ],
    notes: [],
  },
  {
    id: "herramientas",
    title: "Herramientas",
    blurb: "Listas, simulación y ajustes",
    links: [
      ["/ayuda", "Cómo usar", "Ay"],
      ["/simulador", "Simulador", "Si"],
      ["/categorias", "Categorías", "Ca"],
      ["/ajustes", "Ajustes", "Aj"],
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
