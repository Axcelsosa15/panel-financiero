/** Build Spanish command-palette items from nav + active month context. */
import { immersiveHref,IMMERSIVE_PURCHASE } from "./master/immersiveRoutes.js";
import { buildDataIndex, buildSearchIndex, DATA_GROUPS, normaliza, PALABRAS, searchData, orderedDataGroups } from "./simple/buscador.js";
import { lienzo as lienzoPorId } from "./lienzos.js";
import { FLAT_LINKS } from "./navGroups.js";
import { buildDataLinks } from "./dataLinks.js";

/**
 * Navigate to a panel hash href (`#/path` or `#/path#anchor`).
 */
export function goHash(href) {
  const next = String(href || "#/");
  window.location.hash = next.startsWith("#") ? next : `#${next}`;
}

/**
 * @param {object} options
 * @param {object|null} options.state
 * @param {string} [options.route]
 * @param {() => void} [options.onOpenQuickAdd]
 * @param {() => void} [options.onToggleDensity]
 * @param {() => void} [options.onToggleShell]
 * @param {() => void} [options.onToggleSide]
 * @param {() => void} [options.onDownloadBackup]
 * @param {string} [options.density]
 * @param {boolean} [options.shellCollapsed]
 * @param {boolean} [options.sideCollapsed]
 */
export function buildCommandItems({
  state,
  route = "/",
  immersive = false,
  onOpenQuickAdd,
  onToggleDensity,
  onToggleShell,
  onToggleSide,
  onDownloadBackup,
  density = "comfortable",
  shellCollapsed = false,
  sideCollapsed = false,
} = {}) {
  const items = [];
  const destination=href=>immersive?immersiveHref(href):href;

  const screenIndex = buildSearchIndex();
  for (const [href, label] of FLAT_LINKS) {
    const screen = screenIndex.find((entry) => lienzoPorId(entry.id)?.nav?.href === href);
    const keywords = [label, href, ...(screen?.keys || [])];
    if (href === "/cheque") {
      keywords.push(
        "viernes",
        "semanal",
        "paycheck",
        "disponible",
        "liquidez",
        "emergencia",
        "auditoría",
        "cobertura",
        "nómina",
        "nomina",
        "sueldo",
        "salario",
        "ingreso",
      );
    }
    if (href === "/mapa-financiero") keywords.push("calendario", "mapa", "cuentas", "transferencias", "flujo", "agenda", "proyección", "pronóstico", "pronostico", "caja");
    if (href === "/etapas") keywords.push("plan maestro", "metas", "emergencia", "estabilidad", "crecimiento");
    if (href === "/equity") keywords.push("inversiones", "ahorros", "patrimonio");
    if (href === "/deudas") keywords.push("pasivos", "apr", "torre");
    if (href === "/ajustes") keywords.push("conexiones", "saltos", "settings");
    if (href === "/hoy") keywords.push("modo simple", "simple", "plan", "metas", "organizar", "futuro", "rutina", "gasto rápido", "inicio");
    items.push({
      id: `nav:${href}`,
      group: "Ir a",
      label,
      hint: href.slice(1),
      keywords,
      run: () => goHash(destination(`#${href}`)),
    });
  }

  // Pestañas que solo existen en el diseño nuevo (Anotar, Cierre, Pendientes,
  // Pagos fijos, Apartar…): antes Ctrl+K solo conocía las 19 del menú clásico.
  // Salen del mismo índice que el buscador del diseño nuevo (cambio B, 19 dic).
  const enMenu = new Set(FLAT_LINKS.map(([href]) => href));
  for (const entry of screenIndex) {
    const lienzo = lienzoPorId(entry.id);
    if (lienzo?.nav && enMenu.has(lienzo.nav.href)) continue;
    items.push({
      id: `lienzo:${entry.id}`,
      group: "Ir a",
      label: entry.label,
      hint: entry.where,
      keywords: [entry.label, entry.where, ...(PALABRAS[entry.id] || [])],
      run: () => goHash(destination(`#${entry.path}`)),
    });
  }

  if(immersive)items.push({id:"immersive:purchase",group:"Ir a",label:"Simular compra",hint:"Escenario del cheque",keywords:["compra","simular","gasto","precio","cheque"],run:()=>goHash("#"+IMMERSIVE_PURCHASE)});
  const month = state?.activeMonth;
  const today = state?.today;
  if (month?.id && today) {
    items.push({
      id: "ledger:hoy",
      group: "Mes activo",
      label: `Hoy (${today})`,
      hint: month.label,
      keywords: ["hoy", "dia", "día", today, month.label],
      run: () => goHash(`#/mes/${month.id}/dia/${today}`),
    });
    for (let week = 1; week <= 4; week += 1) {
      items.push({
        id: `ledger:semana-${week}`,
        group: "Mes activo",
        label: `Semana ${week}`,
        hint: month.label,
        keywords: ["semana", String(week), month.label],
        run: () => goHash(`#/mes/${month.id}/semana/${week}`),
      });
      items.push({
        id: `budget:semana-${week}`,
        group: "Presupuesto",
        label: `Plan semana ${week}`,
        hint: "Presupuesto",
        keywords: ["presupuesto", "plan", "semana", String(week)],
        run: () => goHash(`#/presupuesto/${week}`),
      });
    }
    items.push({
      id: "ledger:mes",
      group: "Mes activo",
      label: `Mes ${month.label}`,
      hint: "Ledger completo",
      keywords: ["mes", month.label],
      run: () => goHash(`#/mes/${month.id}`),
    });
  }

  for (const link of buildDataLinks(route, state)) {
    items.push({
      id: `jump:${link.id}`,
      group: "Conexiones",
      label: link.label,
      hint: link.hint || "Salto",
      keywords: [link.label, link.hint, "conexion", "conexión", "salto"].filter(Boolean),
      run: () => goHash(destination(link.href)),
    });
  }

  if (typeof onOpenQuickAdd === "function") {
    items.push({
      id: "action:quick-add",
      group: "Acciones",
      label: "Agregar ingreso o gasto (hoy)",
      hint: "Captura rápida",
      keywords: ["agregar", "gasto", "ingreso", "fab", "nuevo"],
      run: onOpenQuickAdd,
    });
  }

  if (typeof onToggleDensity === "function") {
    const nextLabel = density === "compact" ? "Cómoda" : "Compacta";
    items.push({
      id: "action:density",
      group: "Acciones",
      label: `Densidad: ${nextLabel}`,
      hint: density === "compact" ? "Ahora compacta" : "Ahora cómoda",
      keywords: ["densidad", "compacta", "comoda", "cómoda", "density"],
      run: onToggleDensity,
    });
  }

  if (typeof onToggleShell === "function") {
    items.push({
      id: "action:shell",
      group: "Acciones",
      label: shellCollapsed ? "Expandir panel superior" : "Colapsar panel superior",
      hint: shellCollapsed ? "Ahora colapsado" : "Ahora expandido",
      keywords: ["colapsar", "expandir", "header", "panel", "shell", "cabecera"],
      run: onToggleShell,
    });
  }

  if (typeof onToggleSide === "function") {
    items.push({
      id: "action:side",
      group: "Acciones",
      label: sideCollapsed ? "Expandir panel lateral" : "Colapsar panel lateral",
      hint: sideCollapsed ? "Ahora en riel" : "Ahora expandido",
      keywords: ["colapsar", "expandir", "lateral", "sidebar", "menú", "menu", "navegación", "navegacion", "riel"],
      run: onToggleSide,
    });
  }

  if (typeof onDownloadBackup === "function") {
    items.push({
      id: "action:backup",
      group: "Acciones",
      label: "Descargar respaldo (JSON)",
      hint: "Copia de tus datos",
      keywords: ["respaldo", "copia", "descargar", "backup", "json", "exportar"],
      run: onDownloadBackup,
    });
  }

  return items;
}

/** Filtro sin mayúsculas ni acentos («limites» encuentra «Límites»); vacío deja todo. */
export function filterCommandItems(items, query) {
  const q = normaliza(query);
  if (!q) return items;
  return items.filter((item) => {
    const hay = normaliza([item.label, item.hint, item.group, ...(item.keywords || [])]
      .filter(Boolean)
      .join(" "));
    return q.split(" ").every((word) => hay.includes(word));
  });
}

const DATA_GROUP_LABEL = Object.fromEntries(DATA_GROUPS.map((group) => [group.kind, group.label]));

/** Un dato del índice, listo para la paleta: al ejecutarlo abre el registro. */
export function dataCommandItem(entry,immersive=false) {
  const href=immersive?immersiveHref(`#${entry.classic}`):`#${entry.classic}`;
  const hint = [entry.amountText, entry.dateText, entry.where].filter(Boolean).join(" · ");
  return {
    id: `dato:${entry.kind}:${entry.recordId}`,
    group: DATA_GROUP_LABEL[entry.kind] || "Datos",
    label: entry.label,
    hint,
    href,
    run: () => goHash(href),
  };
}

/**
 * Pantallas y acciones de siempre, y con texto también los datos del hogar.
 * Las pantallas van primero para que Enter siga abriendo la página que coincide.
 * Vacío deja la lista de siempre: no vuelca todos los movimientos.
 */
export function commandMatches(items, state, query, index = null) {
  const pages = filterCommandItems(items, query);
  if (!normaliza(query)) return { pages, groups: [] };
  const data = searchData(index ?? buildDataIndex(state), query, Number.POSITIVE_INFINITY);
  const groups = orderedDataGroups(data, query).map(group => ({
    ...group, entries: data.filter(entry => entry.kind === group.kind),
  })).filter(group => group.entries.length);
  return { pages, groups };
}

/** Keep the search match set intact; pagination is a presentation choice. */
export function visibleCommandResults(matches, { kind = "", limit = 6, immersive = false } = {}) {
  const pages = kind ? [] : matches.pages;
  const groups = kind ? matches.groups.filter(group => group.kind === kind) : matches.groups;
  return {
    items: [...pages, ...groups.flatMap(group => group.entries.slice(0, limit).map(entry => dataCommandItem(entry, immersive)))],
    total: pages.length + groups.reduce((sum, group) => sum + group.entries.length, 0),
  };
}

// Compatibility: callers that just need the initial suggestions keep the same
// result limit and ordering. The actual palette offers filtering/pagination.
export function commandResults(items, state, query, index = null, immersive = false) {
  return visibleCommandResults(commandMatches(items, state, query, index), { immersive }).items;
}
