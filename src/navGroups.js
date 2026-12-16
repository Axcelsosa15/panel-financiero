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
      ["/mes", "Mes", "Me"],
      ["/detalle", "Detalle", "Dt"],
      ["/presupuesto", "Presupuesto", "Pb"],
      ["/cheque", "Mi cheque", "Ch"],
      ["/proximos", "Próximos", "Px"],
      ["/anual", "Anual", "An"],
    ],
    notes: ["Semana y Día se abren desde Mes."],
  },
  {
    id: "patrimonio",
    title: "Patrimonio",
    blurb: "Neto, deudas y activos",
    links: [
      ["/balance", "Balance", "Ba"],
      ["/deudas", "Deudas", "Du"],
      ["/cuentas", "Cuentas", "Cu"],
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
      ["/categorias", "Categorías", "Ca"],
      ["/simulador", "Simulador", "Si"],
      ["/ajustes", "Ajustes", "Aj"],
      ["/ayuda", "Cómo usar", "Ay"],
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
