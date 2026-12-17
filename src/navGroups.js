/**
 * Spanish nav / Categorías page map — product rooms:
 * Flujo · Patrimonio · Herramientas
 *
 * Link tuples: [href, label, railMark]
 * railMark = short unique glyph for the collapsed desktop rail.
 */
export const NAV_GROUPS = [
  {
    id: "flujo",
    title: "Flujo",
    blurb: "El día a día, el mes y lo que planeas gastar",
    links: [
      // Hoy lleva al modo simple (Hoy · Organizar · Futuro), con los mismos datos.
      ["/hoy", "Hoy", "Ho"],
      ["/panorama", "Panorama", "Rs"],
      ["/detalle", "Movimientos", "Dt"],
      ["/mes", "Mes", "Me"],
      ["/presupuesto", "Presupuesto", "Pb"],
      ["/proximos", "Próximos", "Px"],
      ["/mapa-financiero", "Mapa financiero", "Mf"],
      ["/anual", "Anual", "An"],
      ["/cheque", "Cheque", "Ch"],
    ],
    notes: ["Semana y Día se abren desde Mes."],
  },
  {
    id: "patrimonio",
    title: "Patrimonio",
    blurb: "Lo que tienes, lo que debes y tus ahorros",
    links: [
      ["/cuentas", "Cuentas", "Cu"],
      ["/deudas", "Pasivos", "Du"],
      ["/balance", "Balance", "Ba"],
      ["/equity", "Capital", "Eq"],
      ["/prop-firms", "Fondeo", "Pf"],
      ["/etapas", "Etapas", "Et"],
    ],
    notes: [],
  },
  {
    id: "herramientas",
    title: "Herramientas",
    blurb: "Guía, simulador, nombres y apariencia",
    links: [
      ["/ayuda", "Guía", "Ay"],
      ["/simulador", "Simulador", "Si"],
      ["/categorias", "Categorías", "Ca"],
      ["/ajustes", "Ajustes", "Aj"],
    ],
    notes: [],
  },
];

export const FLAT_LINKS = NAV_GROUPS.flatMap((group) => group.links);

export function linkIsActive(href, route) {
  if (href === "/panorama") return route === "/panorama";
  if (href === "/mes") return route === "/mes" || route.startsWith("/mes/");
  return route === href || route.startsWith(`${href}/`);
}

export function activeNavLabel(route) {
  if (/^\/mes\/\d+\/semana\//.test(route)) return "Semana";
  if (/^\/mes\/\d+\/dia\//.test(route)) return "Día";
  const match = FLAT_LINKS.find(([href]) => linkIsActive(href, route));
  return match?.[1] || "Panorama";
}
