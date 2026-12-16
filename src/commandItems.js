/** Build Spanish command-palette items from nav + active month context. */
import { FLAT_LINKS } from "./navGroups.js";

/**
 * @param {object} options
 * @param {object|null} options.state
 * @param {() => void} [options.onOpenQuickAdd]
 * @param {() => void} [options.onToggleDensity]
 * @param {string} [options.density]
 */
export function buildCommandItems({
  state,
  onOpenQuickAdd,
  onToggleDensity,
  density = "comfortable",
} = {}) {
  const items = [];

  for (const [href, label] of FLAT_LINKS) {
    const keywords = [label, href];
    if (href === "/equity") keywords.push("inversiones", "ahorros", "patrimonio");
    if (href === "/deudas") keywords.push("pasivos", "apr", "torre");
    items.push({
      id: `nav:${href}`,
      group: "Ir a",
      label,
      hint: href === "/" ? "Resumen" : href.slice(1),
      keywords,
      run: () => {
        window.location.hash = `#${href}`;
      },
    });
  }

  const month = state?.activeMonth;
  const today = state?.today;
  if (month?.id && today) {
    items.push({
      id: "ledger:hoy",
      group: "Mes activo",
      label: `Hoy (${today})`,
      hint: month.label,
      keywords: ["hoy", "dia", "día", today, month.label],
      run: () => {
        window.location.hash = `#/mes/${month.id}/dia/${today}`;
      },
    });
    for (let week = 1; week <= 4; week += 1) {
      items.push({
        id: `ledger:semana-${week}`,
        group: "Mes activo",
        label: `Semana ${week}`,
        hint: month.label,
        keywords: ["semana", String(week), month.label],
        run: () => {
          window.location.hash = `#/mes/${month.id}/semana/${week}`;
        },
      });
    }
    items.push({
      id: "ledger:mes",
      group: "Mes activo",
      label: `Mes ${month.label}`,
      hint: "Ledger completo",
      keywords: ["mes", month.label],
      run: () => {
        window.location.hash = `#/mes/${month.id}`;
      },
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

  return items;
}

/** Case-insensitive filter; empty query keeps all. */
export function filterCommandItems(items, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return items;
  return items.filter((item) => {
    const hay = [item.label, item.hint, item.group, ...(item.keywords || [])]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });
}
