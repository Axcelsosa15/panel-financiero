/**
 * Spanish nav / Categorías page map — product rooms:
 * Flujo de caja · Patrimonio neto · Laboratorio
 *
 * Link tuples: [href, label, railMark]
 * railMark = short unique glyph for the collapsed desktop rail.
 */
export const NAV_GROUPS = [
  {
    id: "flujo",
    title: "Flujo de caja",
    blurb: "Hub, mes y planeación",
    links: [
      ["/", "Panorama", "Rs"],
      ["/detalle", "Movimientos", "Dt"],
      ["/mes", "Mensual", "Me"],
      ["/presupuesto", "Presupuesto", "Pb"],
      ["/proximos", "Por venir", "Px"],
      ["/anual", "Anual", "An"],
      ["/cheque", "Mi nómina", "Mn"],
    ],
    notes: ["Semana y Día se abren desde Mensual."],
  },
  {
    id: "patrimonio",
    title: "Patrimonio neto",
    blurb: "Neto, deudas y activos",
    links: [
      ["/cuentas", "Cuentas", "Cu"],
      ["/deudas", "Pasivos", "Du"],
      ["/balance", "Balance general", "Ba"],
      ["/equity", "Capital propio", "Eq"],
      ["/prop-firms", "Mesas de fondeo", "Pf"],
    ],
    notes: [],
  },
  {
    id: "herramientas",
    title: "Laboratorio",
    blurb: "Listas, simulación y ajustes",
    links: [
      ["/ayuda", "Guía", "Ay"],
      ["/simulador", "Simulador", "Si"],
      ["/categorias", "Categorías", "Ca"],
      ["/ajustes", "Configuración", "Aj"],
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
  return match?.[1] || "Panorama";
}
